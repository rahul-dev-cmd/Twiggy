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
const MUTATING_TOOLS = new Set(['add_to_cart', 'preview_order', 'place_order', 'cancel_order']);

export const EMPTY_REPLY_FALLBACK =
  "I couldn't finish that request. Could you rephrase or narrow it down?";
export const FRIENDLY_PROVIDER_ERROR_MESSAGE =
  'Genie hit a temporary snag reaching the AI service. Nothing was ordered — please try again in a moment.';

export interface RunAgentTurnParams {
  conversationStore: ConversationStore;
  mcpUrl: string;
  model: LanguageModel;
  backupModel?: LanguageModel | null;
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

export interface RetryBudget {
  used: boolean;
}

class InStreamProviderError extends Error {
  readonly rawError: unknown;

  constructor(rawError: unknown) {
    super('In-stream provider error');
    this.name = 'InStreamProviderError';
    this.rawError = rawError;
  }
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

function getErrorStatusCode(err: unknown): number {
  return typeof err === 'object' &&
    err !== null &&
    'statusCode' in err &&
    typeof (err as { statusCode: unknown }).statusCode === 'number'
    ? (err as { statusCode: number }).statusCode
    : 0;
}

function getErrorName(err: unknown): string {
  return err instanceof Error ? err.name : '';
}

function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : '';
}

export function isRateLimitError(err: unknown): boolean {
  const statusCode = getErrorStatusCode(err);
  const rawMessage = getErrorMessage(err);
  return (
    statusCode === 429 ||
    /rate.?limit|tokens per minute|\btpm\b|rate_limit_exceeded|quota/i.test(rawMessage)
  );
}

export function isToolCallFormatError(err: unknown): boolean {
  const name = getErrorName(err);
  if (
    name === 'NoSuchToolError' ||
    name === 'InvalidToolInputError' ||
    name === 'AI_NoSuchToolError' ||
    name === 'AI_InvalidToolInputError'
  ) {
    return true;
  }
  const rawMessage = getErrorMessage(err);
  return /tool call even though tool choice was none|tool_use_failed|invalid_tool_call|no.?such.?tool|invalid.?tool.?input|malformed tool|failed to parse tool|tool.?call.*(invalid|schema|format|parse|fail)/i.test(
    rawMessage,
  );
}

export function isTransientProviderError(err: unknown): boolean {
  const statusCode = getErrorStatusCode(err);
  const rawMessage = getErrorMessage(err);
  return (
    statusCode === 500 ||
    statusCode === 502 ||
    statusCode === 503 ||
    statusCode === 504 ||
    /econnreset|etimedout|econnrefused|cannot connect|high demand|overloaded|bad gateway|service unavailable/i.test(
      rawMessage,
    )
  );
}

export function isRecoverableProviderError(err: unknown): boolean {
  return isRateLimitError(err) || isToolCallFormatError(err) || isTransientProviderError(err);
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

function canRetryImmediately(err: unknown, retryState: RetryBudget): number | false {
  if (retryState.used || !isRecoverableProviderError(err)) {
    return false;
  }
  if (isRateLimitError(err)) {
    const retryAfterMs = extractRetryAfterMs(err);
    if (retryAfterMs !== null && retryAfterMs > MAX_RATE_LIMIT_RETRY_AFTER_MS) {
      return false;
    }
    return retryAfterMs ?? 0;
  }
  return 0;
}

/**
 * Wraps a V4 LanguageModel so recoverable doStream failures (502/503/504, tool-call format
 * errors, and 429 rate limits with retry-after <= 30s) retry at most once per turn.
 */
export function wrapModelWithRateLimitRetry(
  model: LanguageModel,
  sleep: (ms: number, signal?: AbortSignal) => Promise<void> = defaultAbortableSleep,
  retryState: RetryBudget = { used: false },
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
            const waitMs = canRetryImmediately(err, retryState);
            if (waitMs !== false) {
              retryState.used = true;
              if (waitMs > 0) {
                await sleep(waitMs, options.abortSignal);
              }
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

function classifyProviderErrorForClient(err: unknown): {
  code: 'AGENT_RATE_LIMITED' | 'AGENT_PROVIDER_ERROR';
  statusCode: number;
  reason: string;
} {
  const statusCode = getErrorStatusCode(err);
  if (isRateLimitError(err)) {
    return { code: 'AGENT_RATE_LIMITED', statusCode: 429, reason: 'rate_limit' };
  }
  if (isToolCallFormatError(err)) {
    return { code: 'AGENT_PROVIDER_ERROR', statusCode: 502, reason: 'tool_call_format' };
  }
  if (
    statusCode === 503 ||
    /high demand|overloaded|service unavailable/i.test(getErrorMessage(err))
  ) {
    return { code: 'AGENT_PROVIDER_ERROR', statusCode: 503, reason: 'service_unavailable' };
  }
  return { code: 'AGENT_PROVIDER_ERROR', statusCode: 502, reason: 'provider_error' };
}

function hasSuccessfulMutation(toolTrace: ToolTraceEntry[]): boolean {
  return toolTrace.some((entry) => !entry.isError && MUTATING_TOOLS.has(entry.toolName));
}

function buildPostMutationContinuationNote(
  toolTrace: ToolTraceEntry[],
  stateRef: AgentConversationStateRef,
): string {
  const summaryLines = toolTrace
    .filter((entry) => !entry.isError)
    .map((entry) => `- ${entry.toolName} succeeded`)
    .slice(-10);
  const previewLine = stateRef.pending
    ? `Active preview total: ₹${stateRef.pending.totalAmount} (awaiting user confirmation before ordering).`
    : 'No active preview is ready yet; no order has been placed unless place_order succeeded above.';
  return [
    'Previous tool steps completed before a temporary provider error:',
    ...summaryLines,
    previewLine,
    'Write a short, plain, friendly reply summarizing what was done and the next step (for example, ask the user if they want a preview or changes). Do not invent dishes or prices, and do not claim an order was placed unless place_order succeeded.',
  ].join('\n');
}

function toModelMessages(history: StoredChatMessage[], userMessage: string): ModelMessage[] {
  const messages: ModelMessage[] = history.map((msg) => ({
    role: msg.role,
    content: msg.content,
  }));
  messages.push({ role: 'user', content: userMessage });
  return messages;
}

function clearedPendingFields() {
  return {
    pendingConfirmationId: null,
    pendingCartHash: null,
    pendingTotalAmount: null,
    pendingRequiresHighValue: false,
    pendingRequiresOverBudget: false,
    pendingHighValueDisclosed: false,
    pendingOverBudgetDisclosed: false,
    pendingFirstYesAt: null,
    pendingExpiresAt: null,
    pendingCreatedAt: null,
  };
}

/**
 * Runs one Genie agent turn independently of Express (reused by POST /api/chat and M6 evals).
 * Connects strictly to our own /mcp endpoint using the user's bearer token.
 */
export async function runAgentTurn(params: RunAgentTurnParams): Promise<RunAgentTurnResult> {
  const now = params.now ?? (() => new Date());
  const sleep = params.sleep ?? defaultAbortableSleep;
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

  const initialLastCartMutationMs = conversation.lastCartMutationAt?.getTime() ?? null;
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

  const retryBudget: RetryBudget = { used: false };
  let emittedAnyText = false;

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

    const baseMessages = toModelMessages(conversation.messages, params.message);

    const runStreamAttempt = async (options: {
      model: LanguageModel;
      allowTools: boolean;
      extraSystemNote: string | null;
      wrapWithRetry: boolean;
    }) => {
      const system = [
        buildSystemPrompt(params.user, {
          pending: stateRef.pending,
          lastCartMutationAt: stateRef.lastCartMutationAt,
          now: turnStartedAt,
        }),
        ...(options.extraSystemNote ? ['', options.extraSystemNote] : []),
      ].join('\n');

      const activeModel = options.wrapWithRetry
        ? wrapModelWithRateLimitRetry(options.model, sleep, retryBudget)
        : options.model;

      // On forced text-only attempts, omit `tools` completely so the model cannot emit a tool call.
      const streamResult = streamText({
        model: activeModel,
        system,
        messages: baseMessages,
        ...(options.allowTools
          ? {
              tools,
              stopWhen: stepCountIs(params.maxSteps),
              // Remove all active tools on the final step instead of toolChoice: 'none'
              // (which still leaves function declarations in @ai-sdk/google requests).
              prepareStep: ({ stepNumber }) =>
                stepNumber >= params.maxSteps - 1 ? { activeTools: [] } : undefined,
            }
          : {
              stopWhen: stepCountIs(1),
            }),
        maxRetries: 0,
        abortSignal: params.abortSignal,
        // Suppress AI SDK's default console.error dump so raw provider errors never print secrets.
        onError: () => {},
      });

      let reply = '';
      let needSeparator = emittedAnyText;
      for await (const part of streamResult.fullStream) {
        if (
          typeof part === 'object' &&
          part !== null &&
          (part as { type?: unknown }).type === 'error'
        ) {
          throw new InStreamProviderError((part as { error?: unknown }).error);
        }
        const delta = extractTextDelta(part);
        if (delta && delta.length > 0) {
          const text = needSeparator ? `\n\n${delta}` : delta;
          needSeparator = false;
          emittedAnyText = true;
          reply += text;
          emit({ type: 'text-delta', text });
        }
      }

      const [totalUsage, providerMetadata] = await Promise.all([
        streamResult.totalUsage,
        streamResult.providerMetadata,
      ]);

      return { reply, totalUsage, providerMetadata };
    };

    let completed: Awaited<ReturnType<typeof runStreamAttempt>>;
    try {
      completed = await runStreamAttempt({
        model: params.model,
        allowTools: true,
        extraSystemNote: null,
        wrapWithRetry: true,
      });
    } catch (firstErr: unknown) {
      const rawErr = firstErr instanceof InStreamProviderError ? firstErr.rawError : firstErr;
      if (params.abortSignal?.aborted || !isRecoverableProviderError(rawErr)) {
        throw firstErr;
      }

      const mutatedBeforeError = hasSuccessfulMutation(toolTrace);
      const extraSystemNote = mutatedBeforeError
        ? buildPostMutationContinuationNote(toolTrace, stateRef)
        : null;
      const waitMs = canRetryImmediately(rawErr, retryBudget);

      let recovered: Awaited<ReturnType<typeof runStreamAttempt>> | null = null;
      let lastRawErr: unknown = rawErr;

      // Retry primary once if step-level retry wasn't already consumed.
      if (waitMs !== false) {
        retryBudget.used = true;
        try {
          if (waitMs > 0) {
            await sleep(waitMs, params.abortSignal);
          }
          recovered = await runStreamAttempt({
            model: params.model,
            allowTools: !mutatedBeforeError,
            extraSystemNote,
            wrapWithRetry: false,
          });
        } catch (retryErr: unknown) {
          lastRawErr = retryErr instanceof InStreamProviderError ? retryErr.rawError : retryErr;
        }
      }

      // Fall back once to the backup provider if configured and primary still failed.
      if (!recovered && params.backupModel && !params.abortSignal?.aborted) {
        const backupMutated = hasSuccessfulMutation(toolTrace);
        const backupNote = backupMutated
          ? buildPostMutationContinuationNote(toolTrace, stateRef)
          : null;
        try {
          recovered = await runStreamAttempt({
            model: params.backupModel,
            allowTools: !backupMutated,
            extraSystemNote: backupNote,
            wrapWithRetry: false,
          });
        } catch (backupErr: unknown) {
          lastRawErr = backupErr instanceof InStreamProviderError ? backupErr.rawError : backupErr;
        }
      }

      if (!recovered) {
        const classified = classifyProviderErrorForClient(lastRawErr);
        console.error(
          `Agent provider error: ${classified.code} (${classified.statusCode}) [${classified.reason}]`,
        );

        // Keep confirmation gate consistent with any cart/preview mutation completed before failure.
        const cartMutatedThisTurn =
          (stateRef.lastCartMutationAt?.getTime() ?? null) !== initialLastCartMutationMs;
        if (
          cartMutatedThisTurn ||
          stateRef.createdPreviewThisTurn ||
          stateRef.secondConfirmRequestedThisTurn
        ) {
          await params.conversationStore.save(conversation.id, params.user.id, {
            messages: conversation.messages,
            lastCartMutationAt: stateRef.lastCartMutationAt,
            ...clearedPendingFields(),
          });
        }

        throw new AppError(classified.statusCode, classified.code, FRIENDLY_PROVIDER_ERROR_MESSAGE);
      }

      completed = recovered;
    }

    let reply = completed.reply;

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

    const inputTokens =
      typeof completed.totalUsage?.inputTokens === 'number'
        ? completed.totalUsage.inputTokens
        : null;
    const outputTokens =
      typeof completed.totalUsage?.outputTokens === 'number'
        ? completed.totalUsage.outputTokens
        : null;
    const totalTokens =
      typeof completed.totalUsage?.totalTokens === 'number'
        ? completed.totalUsage.totalTokens
        : null;
    const { costUsd, costEstimated } = resolveTurnCostUsd(
      extractOpenRouterCostUsd(completed.providerMetadata),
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
