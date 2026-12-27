import { stepCountIs, streamText, type LanguageModel, type ModelMessage } from 'ai';
import type { PublicUser } from '@twiggy/shared';
import { AppError } from '../errors.js';
import type {
  ConversationRecord,
  ConversationStore,
  StoredChatMessage,
} from '../repositories/conversation.store.js';
import { buildExtraConfirmationDisclosure } from './confirmation-gate.js';
import {
  buildAgentToolsFromMcp,
  connectTwiggyMcpClient,
  type AgentConversationStateRef,
  type McpClientLike,
} from './mcp-tools.js';
import { extractOpenRouterCostUsd, resolveTurnCostUsd, type AgentTokenPricing } from './model.js';
import { buildSystemPrompt } from './system-prompt.js';
import type {
  AgentEvent,
  ConfirmAction,
  PendingPreviewDto,
  PendingPreviewState,
  RunAgentTurnResult,
  ToolTraceEntry,
} from './types.js';

const MAX_STORED_MESSAGES = 40;
const MAX_RATE_LIMIT_RETRY_AFTER_MS = 30_000;
export const EMPTY_REPLY_FALLBACK =
  "I couldn't finish that request. Could you rephrase or narrow it down?";

export interface RunAgentTurnParams {
  conversationStore: ConversationStore;
  mcpUrl: string;
  model: LanguageModel;
  user: PublicUser;
  bearerToken: string;
  conversationId?: string;
  message: string;
  confirmAction?: ConfirmAction;
  maxSteps: number;
  abortSignal?: AbortSignal;
  pricing?: AgentTokenPricing;
  now?: () => Date;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  onEvent?: (event: AgentEvent) => void;
  mcpClientFactory?: (params: { mcpUrl: string; bearerToken: string }) => Promise<McpClientLike>;
}

function toPendingState(record: ConversationRecord): PendingPreviewState | null {
  if (
    !record.pendingConfirmationId ||
    !record.pendingCartHash ||
    record.pendingTotalAmount === null ||
    !record.pendingExpiresAt ||
    !record.pendingCreatedAt
  ) {
    return null;
  }
  return {
    confirmationId: record.pendingConfirmationId,
    cartHash: record.pendingCartHash,
    totalAmount: record.pendingTotalAmount,
    requiresHighValue: record.pendingRequiresHighValue,
    requiresOverBudget: record.pendingRequiresOverBudget,
    highValueDisclosed: record.pendingHighValueDisclosed,
    overBudgetDisclosed: record.pendingOverBudgetDisclosed,
    firstYesAt: record.pendingFirstYesAt,
    expiresAt: record.pendingExpiresAt,
    createdAt: record.pendingCreatedAt,
  };
}

function toPendingDto(pending: PendingPreviewState | null): PendingPreviewDto | null {
  if (!pending) {
    return null;
  }
  return {
    confirmationId: pending.confirmationId,
    totalAmount: pending.totalAmount,
    requiresHighValue: pending.requiresHighValue,
    requiresOverBudget: pending.requiresOverBudget,
    awaitingSecondYes:
      (pending.requiresHighValue || pending.requiresOverBudget) && pending.firstYesAt !== null,
    expiresAt: pending.expiresAt.toISOString(),
  };
}

function extractTextDelta(part: unknown): string | null {
  if (typeof part !== 'object' || part === null) {
    return null;
  }
  const rec = part as Record<string, unknown>;
  if (rec.type !== 'text-delta') {
    return null;
  }
  if (typeof rec.text === 'string') {
    return rec.text;
  }
  if (typeof rec.textDelta === 'string') {
    return rec.textDelta;
  }
  if (typeof rec.delta === 'string') {
    return rec.delta;
  }
  return null;
}

export function isRateLimitError(err: unknown): boolean {
  const statusCode =
    typeof err === 'object' &&
    err !== null &&
    'statusCode' in err &&
    typeof (err as { statusCode: unknown }).statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : 0;
  const rawMessage = err instanceof Error ? err.message : '';
  return (
    statusCode === 429 ||
    /rate.?limit|tokens per minute|\btpm\b|rate_limit_exceeded/i.test(rawMessage)
  );
}

function parseHeaderSecondsToMs(value: string): number | null {
  const trimmed = value.trim().toLowerCase();
  const numeric = trimmed.endsWith('ms')
    ? Number(trimmed.slice(0, -2))
    : trimmed.endsWith('s')
      ? Number(trimmed.slice(0, -1)) * 1000
      : Number(trimmed) * 1000;
  return Number.isFinite(numeric) && numeric > 0 ? Math.ceil(numeric) : null;
}

/** Reads Retry-After (or Groq x-ratelimit-reset-tokens) in ms when present. */
export function extractRetryAfterMs(err: unknown): number | null {
  if (typeof err !== 'object' || err === null || !('responseHeaders' in err)) {
    return null;
  }
  const headers = (err as { responseHeaders?: unknown }).responseHeaders;
  if (typeof headers !== 'object' || headers === null) {
    return null;
  }
  for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
    const lower = key.toLowerCase();
    if (
      (lower === 'retry-after' || lower === 'x-ratelimit-reset-tokens') &&
      typeof value === 'string'
    ) {
      const ms = parseHeaderSecondsToMs(value);
      if (ms !== null) {
        return ms;
      }
    }
  }
  return null;
}

function defaultAbortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new Error('Aborted'));
  }
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Wraps a V4 LanguageModel so rate-limit failures with retry-after <= 30s wait and retry
 * once per step (without re-running earlier tool calls).
 */
export function wrapModelWithRateLimitRetry(
  model: LanguageModel,
  sleep: (ms: number, signal?: AbortSignal) => Promise<void> = defaultAbortableSleep,
): LanguageModel {
  if (typeof model !== 'object' || model === null || !('doStream' in model)) {
    return model;
  }
  const originalDoStream = (
    model as unknown as {
      doStream: (options: { abortSignal?: AbortSignal }) => Promise<unknown>;
    }
  ).doStream.bind(model);
  return new Proxy(model, {
    get(target, prop, receiver) {
      if (prop === 'doStream') {
        return async (options: { abortSignal?: AbortSignal }) => {
          try {
            return await originalDoStream(options);
          } catch (err: unknown) {
            const retryAfterMs = extractRetryAfterMs(err);
            if (
              isRateLimitError(err) &&
              retryAfterMs !== null &&
              retryAfterMs <= MAX_RATE_LIMIT_RETRY_AFTER_MS
            ) {
              await sleep(retryAfterMs, options.abortSignal);
              return await originalDoStream(options);
            }
            throw err;
          }
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

function sanitizeProviderError(err: unknown): {
  code: string;
  statusCode: number;
  message: string;
} {
  const statusCode =
    typeof err === 'object' &&
    err !== null &&
    'statusCode' in err &&
    typeof (err as { statusCode: unknown }).statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : 502;
  const rawMessage = err instanceof Error ? err.message : 'Model provider returned an error.';
  // Strip any API keys, bearer tokens, or auth headers before surfacing or logging.
  const cleaned = rawMessage
    .replace(/(gsk_|sk-|Bearer\s+)[A-Za-z0-9._-]+/gi, '[REDACTED]')
    .slice(0, 400);

  if (statusCode === 429 || /rate.?limit|tokens per minute|\btpm\b/i.test(cleaned)) {
    return {
      code: 'AGENT_RATE_LIMITED',
      statusCode: 429,
      message: `Model provider rate limit reached: ${cleaned}`,
    };
  }
  return {
    code: 'AGENT_PROVIDER_ERROR',
    statusCode: 502,
    message: `Model provider error (${statusCode}): ${cleaned}`,
  };
}

function toModelMessages(history: StoredChatMessage[], userMessage: string): ModelMessage[] {
  const messages: ModelMessage[] = history.map((msg) => ({
    role: msg.role,
    content: msg.content,
  }));
  messages.push({ role: 'user', content: userMessage });
  return messages;
}

/**
 * Runs one Genie agent turn independently of Express (reused by POST /api/chat and M6 evals).
 * Connects strictly to our own /mcp endpoint using the user's bearer token.
 */
export async function runAgentTurn(params: RunAgentTurnParams): Promise<RunAgentTurnResult> {
  const now = params.now ?? (() => new Date());
  const turnStartedAt = now();
  const emit = params.onEvent ?? (() => {});
  const toolTrace: ToolTraceEntry[] = [];

  let conversation: ConversationRecord;
  if (params.conversationId) {
    const existing = await params.conversationStore.findByIdForUser(
      params.conversationId,
      params.user.id,
    );
    if (!existing) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation was not found.');
    }
    conversation = existing;
  } else {
    conversation = await params.conversationStore.create(params.user.id);
  }

  const stateRef: AgentConversationStateRef = {
    lastCartMutationAt: conversation.lastCartMutationAt,
    pending: toPendingState(conversation),
    previewBudgetInTurn: null,
    createdPreviewThisTurn: false,
    secondConfirmRequestedThisTurn: false,
  };

  const connectMcp = params.mcpClientFactory ?? connectTwiggyMcpClient;
  const mcpClient = await connectMcp({
    mcpUrl: params.mcpUrl,
    bearerToken: params.bearerToken,
  });

  try {
    const tools = await buildAgentToolsFromMcp({
      mcpClient,
      state: stateRef,
      userMessage: params.message,
      confirmAction: params.confirmAction,
      turnStartedAt,
      now,
      toolTrace,
      emit,
    });

    const messages = toModelMessages(conversation.messages, params.message);

    const streamResult = streamText({
      model: wrapModelWithRateLimitRetry(params.model, params.sleep),
      system: buildSystemPrompt(params.user, {
        pending: stateRef.pending,
        lastCartMutationAt: stateRef.lastCartMutationAt,
        now: turnStartedAt,
      }),
      messages,
      tools,
      maxRetries: 0,
      stopWhen: stepCountIs(params.maxSteps),
      // Reserve the final allowed step for text only so the model must write an answer.
      prepareStep: ({ stepNumber }) =>
        stepNumber >= params.maxSteps - 1 ? { toolChoice: 'none' } : undefined,
      abortSignal: params.abortSignal,
      // Suppress AI SDK's default console.error dump so raw provider errors never print secrets.
      onError: () => {},
    });

    let reply = '';
    for await (const part of streamResult.fullStream) {
      if (
        typeof part === 'object' &&
        part !== null &&
        (part as { type?: unknown }).type === 'error'
      ) {
        const providerErr = sanitizeProviderError((part as { error?: unknown }).error);
        console.error(
          `Agent stream provider error: ${providerErr.code} (${providerErr.statusCode})`,
        );
        throw new AppError(providerErr.statusCode, providerErr.code, providerErr.message);
      }
      const delta = extractTextDelta(part);
      if (delta && delta.length > 0) {
        reply += delta;
        emit({ type: 'text-delta', text: delta });
      }
    }

    // Guarantee clear server-generated disclosure when a preview exceeds ₹2,000 or budget.
    if (stateRef.createdPreviewThisTurn && stateRef.pending) {
      const disclosure = buildExtraConfirmationDisclosure(
        stateRef.pending.totalAmount,
        stateRef.previewBudgetInTurn ?? params.user.defaultBudget,
        stateRef.pending.requiresHighValue,
        stateRef.pending.requiresOverBudget,
      );
      if (disclosure) {
        const replyDigits = reply.replace(/,/g, '');
        const needsHighMention = stateRef.pending.requiresHighValue && !/2,?000/.test(reply);
        const needsBudgetMention = stateRef.pending.requiresOverBudget && !/budget/i.test(reply);
        const needsTotalMention = !replyDigits.includes(String(stateRef.pending.totalAmount));
        if (needsHighMention || needsBudgetMention || needsTotalMention) {
          const suffix = reply.length > 0 ? `\n\n${disclosure}` : disclosure;
          reply += suffix;
          emit({ type: 'text-delta', text: suffix });
        }
        stateRef.pending.highValueDisclosed = stateRef.pending.requiresHighValue;
        stateRef.pending.overBudgetDisclosed = stateRef.pending.requiresOverBudget;
      }
    }

    // Guarantee the user is clearly asked for their second confirmation after first yes.
    if (stateRef.secondConfirmRequestedThisTurn && stateRef.pending) {
      const reminder = `Please reply "yes" once more to confirm placing this ₹${stateRef.pending.totalAmount} order.`;
      if (!/second|once more|again/i.test(reply)) {
        const suffix = reply.length > 0 ? `\n\n${reminder}` : reminder;
        reply += suffix;
        emit({ type: 'text-delta', text: suffix });
      }
    }

    if (reply.trim().length === 0) {
      reply = EMPTY_REPLY_FALLBACK;
      emit({ type: 'text-delta', text: EMPTY_REPLY_FALLBACK });
    }

    const totalUsage = await streamResult.totalUsage;
    const providerMetadata = await streamResult.providerMetadata;

    const inputTokens = typeof totalUsage?.inputTokens === 'number' ? totalUsage.inputTokens : null;
    const outputTokens =
      typeof totalUsage?.outputTokens === 'number' ? totalUsage.outputTokens : null;
    const totalTokens = typeof totalUsage?.totalTokens === 'number' ? totalUsage.totalTokens : null;
    const { costUsd, costEstimated } = resolveTurnCostUsd(
      extractOpenRouterCostUsd(providerMetadata),
      inputTokens,
      outputTokens,
      params.pricing,
    );
    const latencyMs = now().getTime() - turnStartedAt.getTime();

    const updatedMessages: StoredChatMessage[] = [
      ...conversation.messages,
      { role: 'user' as const, content: params.message },
      { role: 'assistant' as const, content: reply },
    ].slice(-MAX_STORED_MESSAGES);

    await params.conversationStore.save(conversation.id, params.user.id, {
      messages: updatedMessages,
      lastCartMutationAt: stateRef.lastCartMutationAt,
      pendingConfirmationId: stateRef.pending?.confirmationId ?? null,
      pendingCartHash: stateRef.pending?.cartHash ?? null,
      pendingTotalAmount: stateRef.pending?.totalAmount ?? null,
      pendingRequiresHighValue: stateRef.pending?.requiresHighValue ?? false,
      pendingRequiresOverBudget: stateRef.pending?.requiresOverBudget ?? false,
      pendingHighValueDisclosed: stateRef.pending?.highValueDisclosed ?? false,
      pendingOverBudgetDisclosed: stateRef.pending?.overBudgetDisclosed ?? false,
      pendingFirstYesAt: stateRef.pending?.firstYesAt ?? null,
      pendingExpiresAt: stateRef.pending?.expiresAt ?? null,
      pendingCreatedAt: stateRef.pending?.createdAt ?? null,
    });

    return {
      conversationId: conversation.id,
      reply,
      toolTrace,
      pendingPreview: toPendingDto(stateRef.pending),
      usage: {
        inputTokens,
        outputTokens,
        totalTokens,
        costUsd,
        costEstimated,
        latencyMs,
      },
    };
  } finally {
    await mcpClient.close();
  }
}
