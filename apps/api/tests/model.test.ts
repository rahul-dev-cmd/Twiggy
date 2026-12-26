import { describe, expect, it } from 'vitest';
import { extractOpenRouterCostUsd, resolveAgentModelFromEnv } from '../src/agent/model.js';
import { loadEnv } from '../src/config/env.js';

function getProviderName(model: unknown): string {
  return typeof model === 'object' && model !== null && 'provider' in model
    ? String((model as { provider: unknown }).provider)
    : '';
}

describe('agent model provider selection', () => {
  it('defaults AGENT_PROVIDER to openrouter and selects OpenRouter from env', () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      OPENROUTER_API_KEY: 'test-or-key',
      AGENT_MODEL: 'openai/gpt-4o-mini',
    });
    expect(env.AGENT_PROVIDER).toBe('openrouter');

    const model = resolveAgentModelFromEnv(env);
    expect(model).not.toBeNull();
    expect(getProviderName(model)).toMatch(/^openrouter/i);
  });

  it('selects Groq when AGENT_PROVIDER=groq and ignores OPENROUTER_API_KEY', () => {
    const missingGroqKeyEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PROVIDER: 'groq',
      OPENROUTER_API_KEY: 'test-or-key',
      GROQ_API_KEY: '',
      AGENT_MODEL: 'llama-3.3-70b-versatile',
    });
    expect(resolveAgentModelFromEnv(missingGroqKeyEnv)).toBeNull();

    const groqEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PROVIDER: 'groq',
      GROQ_API_KEY: 'test-groq-key',
      AGENT_MODEL: 'llama-3.3-70b-versatile',
    });
    const model = resolveAgentModelFromEnv(groqEnv);
    expect(model).not.toBeNull();
    expect(getProviderName(model)).toMatch(/^groq/i);
  });

  it('rejects unsupported AGENT_PROVIDER values and returns null when AGENT_MODEL is empty', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://localhost/test',
        AGENT_PROVIDER: 'invalid-provider',
      }),
    ).toThrow();

    const noModelEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PROVIDER: 'groq',
      GROQ_API_KEY: 'test-groq-key',
      AGENT_MODEL: '',
    });
    expect(resolveAgentModelFromEnv(noModelEnv)).toBeNull();
  });

  it('extracts numeric cost for OpenRouter and returns null for Groq or missing metadata', () => {
    expect(extractOpenRouterCostUsd({ openrouter: { usage: { cost: 0.0025 } } })).toBe(0.0025);
    expect(extractOpenRouterCostUsd({ groq: { usage: { tokens: 123 } } })).toBeNull();
    expect(extractOpenRouterCostUsd(undefined)).toBeNull();
  });
});
