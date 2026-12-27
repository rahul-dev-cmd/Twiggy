import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import type { LanguageModel } from 'ai';

export type AgentProvider = 'openrouter' | 'groq' | 'google';

export interface AgentModelConfig {
  provider: AgentProvider;
  apiKey: string;
  modelId: string;
}

export interface AgentModelEnv {
  AGENT_PROVIDER: AgentProvider;
  AGENT_MODEL: string;
  agentBackupProvider?: AgentProvider | null;
  AGENT_BACKUP_MODEL?: string;
  OPENROUTER_API_KEY: string;
  GROQ_API_KEY: string;
  GOOGLE_GENERATIVE_AI_API_KEY: string;
}

export interface AgentTokenPricing {
  inputPerMTok: number | null;
  outputPerMTok: number | null;
}

export interface ResolvedCost {
  costUsd: number | null;
  costEstimated: boolean;
}

/**
 * Single provider adapter for the Genie agent.
 * Swap or add providers here without touching agent orchestration, tools, or confirmation logic.
 */
export function createAgentModel(config: AgentModelConfig): LanguageModel {
  if (config.provider === 'groq') {
    const groq = createGroq({ apiKey: config.apiKey });
    return groq(config.modelId);
  }
  if (config.provider === 'google') {
    const google = createGoogleGenerativeAI({ apiKey: config.apiKey });
    return google(config.modelId);
  }

  const openrouter = createOpenRouter({ apiKey: config.apiKey });
  return openrouter.chat(config.modelId, {
    usage: { include: true },
  });
}

function getProviderApiKey(provider: AgentProvider, env: AgentModelEnv): string {
  return provider === 'groq'
    ? env.GROQ_API_KEY.trim()
    : provider === 'google'
      ? env.GOOGLE_GENERATIVE_AI_API_KEY.trim()
      : env.OPENROUTER_API_KEY.trim();
}

/** Resolves the configured provider model from validated env vars, or null if incomplete. */
export function resolveAgentModelFromEnv(env: AgentModelEnv): LanguageModel | null {
  const modelId = env.AGENT_MODEL.trim();
  if (!modelId) {
    return null;
  }

  const apiKey = getProviderApiKey(env.AGENT_PROVIDER, env);
  if (!apiKey) {
    return null;
  }

  return createAgentModel({
    provider: env.AGENT_PROVIDER,
    apiKey,
    modelId,
  });
}

/**
 * Resolves an optional backup provider model (AGENT_BACKUP_PROVIDER + AGENT_BACKUP_MODEL)
 * used once if the primary model fails after retrying. Returns null when unset, incomplete,
 * or identical to the primary provider/model.
 */
export function resolveBackupAgentModelFromEnv(env: AgentModelEnv): LanguageModel | null {
  const provider = env.agentBackupProvider ?? null;
  const modelId = (env.AGENT_BACKUP_MODEL ?? '').trim();
  if (!provider || !modelId) {
    return null;
  }
  if (provider === env.AGENT_PROVIDER && modelId === env.AGENT_MODEL.trim()) {
    return null;
  }
  const apiKey = getProviderApiKey(provider, env);
  if (!apiKey) {
    return null;
  }
  return createAgentModel({ provider, apiKey, modelId });
}

/** Safely extracts OpenRouter USD cost from provider metadata (returns null for Groq, Google, or when absent). */
export function extractOpenRouterCostUsd(providerMetadata: unknown): number | null {
  if (typeof providerMetadata !== 'object' || providerMetadata === null) {
    return null;
  }
  const openrouter = (providerMetadata as Record<string, unknown>).openrouter;
  if (typeof openrouter !== 'object' || openrouter === null) {
    return null;
  }
  const usage = (openrouter as Record<string, unknown>).usage;
  if (typeof usage !== 'object' || usage === null) {
    return null;
  }
  const cost = (usage as Record<string, unknown>).cost;
  return typeof cost === 'number' && Number.isFinite(cost) ? cost : null;
}

/**
 * Uses the provider-reported cost when available (costEstimated: false).
 * Otherwise estimates USD cost from token counts and env per-MTOK prices (costEstimated: true).
 */
export function resolveTurnCostUsd(
  providerCostUsd: number | null,
  inputTokens: number | null,
  outputTokens: number | null,
  pricing: AgentTokenPricing | undefined,
): ResolvedCost {
  if (providerCostUsd !== null && Number.isFinite(providerCostUsd)) {
    return { costUsd: providerCostUsd, costEstimated: false };
  }

  if (
    pricing &&
    pricing.inputPerMTok !== null &&
    pricing.outputPerMTok !== null &&
    inputTokens !== null &&
    outputTokens !== null
  ) {
    const estimated =
      (inputTokens / 1_000_000) * pricing.inputPerMTok +
      (outputTokens / 1_000_000) * pricing.outputPerMTok;
    return { costUsd: Number(estimated.toFixed(8)), costEstimated: true };
  }

  return { costUsd: null, costEstimated: false };
}
