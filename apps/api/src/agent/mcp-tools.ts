import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { jsonSchema, tool, type JSONSchema7, type ToolSet } from 'ai';
import { computeCartHash } from '../services/guardrails.js';
import { evaluatePlaceOrderGate } from './confirmation-gate.js';
import type { AgentEvent, ConfirmAction, PendingPreviewState, ToolTraceEntry } from './types.js';

export interface McpClientLike {
  listTools(): Promise<{
    tools: Array<{
      name: string;
      description?: string;
      inputSchema: unknown;
    }>;
  }>;
  callTool(params: { name: string; arguments?: Record<string, unknown> }): Promise<{
    isError?: boolean;
    content?: unknown;
    structuredContent?: unknown;
  }>;
  close(): Promise<void>;
}

export async function connectTwiggyMcpClient(params: {
  mcpUrl: string;
  bearerToken: string;
}): Promise<McpClientLike> {
  const client = new Client({ name: 'twiggy-genie-agent', version: '0.1.0' });
  const transport = new StreamableHTTPClientTransport(new URL(params.mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${params.bearerToken}`,
      },
    },
  });
  await client.connect(transport);
  return {
    listTools: () => client.listTools(),
    callTool: async (callParams) => {
      const result = await client.callTool(callParams);
      return {
        isError: Boolean(result.isError),
        content: result.content,
        structuredContent: result.structuredContent,
      };
    },
    close: () => client.close(),
  };
}

export interface AgentConversationStateRef {
  lastCartMutationAt: Date | null;
  pending: PendingPreviewState | null;
  previewBudgetInTurn: number | null;
  createdPreviewThisTurn: boolean;
  secondConfirmRequestedThisTurn: boolean;
}

export interface BuildMcpToolsParams {
  mcpClient: McpClientLike;
  state: AgentConversationStateRef;
  userMessage: string;
  confirmAction: ConfirmAction | undefined;
  turnStartedAt: Date;
  now: () => Date;
  toolTrace: ToolTraceEntry[];
  emit: (event: AgentEvent) => void;
}

function normalizeMcpResultOutput(result: {
  isError?: boolean;
  content?: unknown;
  structuredContent?: unknown;
}): unknown {
  if (result.structuredContent !== undefined) {
    return result.structuredContent;
  }
  const content = Array.isArray(result.content)
    ? (result.content as Array<{ type?: string; text?: string }>)
    : [];
  const text = content.find((c) => c.type === 'text')?.text;
  if (!text) {
    return {};
  }
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

const REMOVED_OPTIONAL_CONSTRAINTS = new Set(['minLength', 'minimum', 'exclusiveMinimum']);

function stripMinConstraints(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(stripMinConstraints);
  }
  if (typeof node !== 'object' || node === null) {
    return node;
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (REMOVED_OPTIONAL_CONSTRAINTS.has(key)) {
      continue;
    }
    out[key] = stripMinConstraints(value);
  }
  return out;
}

function makeNullableSchema(prop: Record<string, unknown>): Record<string, unknown> {
  const cleaned = stripMinConstraints(prop) as Record<string, unknown>;
  const { description, default: defaultValue, ...rest } = cleaned;

  if (rest.type === 'null') {
    return cleaned;
  }
  if (Array.isArray(rest.type) && rest.type.includes('null')) {
    return cleaned;
  }
  if (Array.isArray(rest.anyOf) && rest.anyOf.some((s) => asRecord(s).type === 'null')) {
    return cleaned;
  }

  return {
    ...(description !== undefined ? { description } : {}),
    ...(defaultValue !== undefined ? { default: defaultValue } : {}),
    anyOf: [rest, { type: 'null' }],
  };
}

/**
 * Relaxes optional properties in an MCP tool input JSON Schema before passing it to the LLM:
 * every optional property accepts null and removes minLength/minimum/exclusiveMinimum constraints,
 * while required properties keep their original schema. Output schemas are never touched.
 */
export function relaxOptionalToolInputSchema(rawSchema: unknown): JSONSchema7 {
  const cloned = structuredClone(asRecord(rawSchema));
  const required = new Set(
    Array.isArray(cloned.required)
      ? cloned.required.filter((x): x is string => typeof x === 'string')
      : [],
  );
  const props = cloned.properties;
  if (typeof props === 'object' && props !== null && !Array.isArray(props)) {
    const nextProps: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props as Record<string, unknown>)) {
      nextProps[key] = required.has(key) ? value : makeNullableSchema(asRecord(value));
    }
    cloned.properties = nextProps;
  }
  return cloned as JSONSchema7;
}

/** Strips null, undefined, and empty/whitespace-only string values before calling /mcp. */
export function stripEmptyAndNullArgs(input: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === null || value === undefined) {
      continue;
    }
    if (typeof value === 'string' && value.trim() === '') {
      continue;
    }
    cleaned[key] = value;
  }
  return cleaned;
}

function clearPending(state: AgentConversationStateRef): void {
  state.pending = null;
  state.previewBudgetInTurn = null;
}

function parsePreviewState(
  output: unknown,
  createdAt: Date,
): {
  pending: PendingPreviewState;
  budget: number | null;
} | null {
  const data = asRecord(output);
  const confirmationId = data.confirmationId;
  const expiresAtRaw = data.expiresAt;
  const totalAmount = data.totalAmount;
  const restaurant = asRecord(data.restaurant);
  const itemsRaw = Array.isArray(data.items) ? data.items : [];

  if (
    typeof confirmationId !== 'string' ||
    typeof expiresAtRaw !== 'string' ||
    typeof totalAmount !== 'number' ||
    typeof restaurant.id !== 'string'
  ) {
    return null;
  }

  const cartHash = computeCartHash({
    restaurantId: restaurant.id,
    items: itemsRaw.map((raw) => {
      const item = asRecord(raw);
      return {
        dishId: String(item.dishId ?? ''),
        quantity: Number(item.quantity ?? 0),
        unitPrice: Number(item.unitPrice ?? 0),
      };
    }),
    totalAmount,
  });

  return {
    pending: {
      confirmationId,
      cartHash,
      totalAmount,
      requiresHighValue: Boolean(data.requiresHighValueConfirm),
      requiresOverBudget: Boolean(data.requiresOverBudgetConfirm),
      highValueDisclosed: false,
      overBudgetDisclosed: false,
      firstYesAt: null,
      expiresAt: new Date(expiresAtRaw),
      createdAt,
    },
    budget: typeof data.budget === 'number' ? data.budget : null,
  };
}

/**
 * Discovers the 8 MCP tools dynamically and wraps cart, preview, and place_order calls
 * with server-side state tracking and the deterministic confirmation gate.
 */
export async function buildAgentToolsFromMcp(params: BuildMcpToolsParams): Promise<ToolSet> {
  const { mcpClient, state, userMessage, confirmAction, turnStartedAt, now, toolTrace, emit } =
    params;
  const { tools: mcpTools } = await mcpClient.listTools();
  const toolSet: ToolSet = {};

  for (const mcpTool of mcpTools) {
    const schemaObj = relaxOptionalToolInputSchema(mcpTool.inputSchema);

    toolSet[mcpTool.name] = tool({
      description: mcpTool.description ?? '',
      inputSchema: jsonSchema<Record<string, unknown>>(schemaObj),
      execute: async (rawArgs) => {
        const started = now().getTime();
        const inputArgs = asRecord(rawArgs);
        const cleanedArgs = stripEmptyAndNullArgs(inputArgs);
        emit({ type: 'tool-call', toolName: mcpTool.name, input: inputArgs });

        if (mcpTool.name === 'place_order') {
          // ALWAYS strip model-supplied confirmation flags before checking the gate.
          const {
            confirmHighValue: _ignoredHigh,
            confirmOverBudget: _ignoredBudget,
            ...sanitizedArgs
          } = cleanedArgs;
          const confirmationId =
            typeof sanitizedArgs.confirmationId === 'string'
              ? sanitizedArgs.confirmationId
              : undefined;

          const gate = evaluatePlaceOrderGate({
            pending: state.pending,
            lastCartMutationAt: state.lastCartMutationAt,
            modelConfirmationId: confirmationId,
            userMessage,
            confirmAction,
            turnStartedAt,
            now: now(),
          });

          if (!gate.allowed) {
            if (gate.recordFirstYes && state.pending) {
              state.pending.firstYesAt = now();
              state.secondConfirmRequestedThisTurn = true;
            }
            const output = {
              isError: true,
              error: {
                code: gate.code,
                message: gate.message,
                hint: gate.hint,
              },
            };
            const durationMs = now().getTime() - started;
            toolTrace.push({
              toolName: mcpTool.name,
              input: sanitizedArgs,
              output,
              isError: true,
              durationMs,
              blockedByGate: true,
            });
            emit({
              type: 'tool-result',
              toolName: mcpTool.name,
              output,
              isError: true,
              blockedByGate: true,
            });
            return output;
          }

          const forwardedArgs = {
            confirmationId: confirmationId!,
            confirmHighValue: gate.confirmHighValue,
            confirmOverBudget: gate.confirmOverBudget,
          };
          const result = await mcpClient.callTool({
            name: 'place_order',
            arguments: forwardedArgs,
          });
          const output = normalizeMcpResultOutput(result);
          const isError = Boolean(result.isError);
          if (!isError) {
            clearPending(state);
            emit({ type: 'order-placed', order: output });
          }
          const durationMs = now().getTime() - started;
          toolTrace.push({
            toolName: mcpTool.name,
            input: forwardedArgs,
            output,
            isError,
            durationMs,
          });
          emit({ type: 'tool-result', toolName: mcpTool.name, output, isError });
          return isError ? { isError: true, error: output } : output;
        }

        const result = await mcpClient.callTool({
          name: mcpTool.name,
          arguments: cleanedArgs,
        });
        const output = normalizeMcpResultOutput(result);
        const isError = Boolean(result.isError);

        if (!isError) {
          if (mcpTool.name === 'add_to_cart') {
            // Every cart mutation (add, set, and remove via quantity=0) invalidates prior previews.
            state.lastCartMutationAt = now();
            clearPending(state);
            emit({ type: 'cart-updated', cart: output });
          } else if (mcpTool.name === 'view_cart') {
            emit({ type: 'cart-updated', cart: output });
          } else if (mcpTool.name === 'preview_order') {
            const parsed = parsePreviewState(output, now());
            if (parsed) {
              state.pending = parsed.pending;
              state.previewBudgetInTurn = parsed.budget;
              state.createdPreviewThisTurn = true;
            }
            emit({ type: 'preview-ready', preview: output });
          }
        }

        const durationMs = now().getTime() - started;
        toolTrace.push({
          toolName: mcpTool.name,
          input: inputArgs,
          output,
          isError,
          durationMs,
        });
        emit({ type: 'tool-result', toolName: mcpTool.name, output, isError });
        return isError ? { isError: true, error: output } : output;
      },
    });
  }

  return toolSet;
}
