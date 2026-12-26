import { createGroq } from '@ai-sdk/groq';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import type { LanguageModel } from 'ai';

export type AgentProvider = 'openrouter' | 'groq';

export interface AgentModelConfig {
  provider: AgentProvider;
  apiKey: string;
  modelId: string;
}

export interface AgentModelEnv {
  AGENT_PROVIDER: AgentProvider;
  AGENT_MODEL: string;
  OPENROUTER_API_KEY: string;
  GROQ_API_KEY: string;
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

  const openrouter = createOpenRouter({ apiKey: config.apiKey });
  return openrouter.chat(config.modelId, {
    usage: { include: true },
  });
}

/** Resolves the configured provider model from validated env vars, or null if incomplete. */
export function resolveAgentModelFromEnv(env: AgentModelEnv): LanguageModel | null {
  const modelId = env.AGENT_MODEL.trim();
  if (!modelId) {
    return null;
  }

  const apiKey =
    env.AGENT_PROVIDER === 'groq' ? env.GROQ_API_KEY.trim() : env.OPENROUTER_API_KEY.trim();
  if (!apiKey) {
    return null;
  }

  return createAgentModel({
    provider: env.AGENT_PROVIDER,
    apiKey,
    modelId,
  });
}

/** Safely extracts OpenRouter USD cost from provider metadata (returns null for Groq or when absent). */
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
