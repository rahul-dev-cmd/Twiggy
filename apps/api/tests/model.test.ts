import { describe, expect, it } from 'vitest';
import {
  extractOpenRouterCostUsd,
  resolveAgentModelFromEnv,
  resolveBackupAgentModelFromEnv,
  resolveTurnCostUsd,
} from '../src/agent/model.js';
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

  it('selects Google Gemini when AGENT_PROVIDER=google and ignores other provider keys', () => {
    const missingGoogleKeyEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PROVIDER: 'google',
      OPENROUTER_API_KEY: 'test-or-key',
      GROQ_API_KEY: 'test-groq-key',
      GOOGLE_GENERATIVE_AI_API_KEY: '',
      AGENT_MODEL: 'gemini-2.5-flash',
    });
    expect(resolveAgentModelFromEnv(missingGoogleKeyEnv)).toBeNull();

    const googleEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PROVIDER: 'google',
      GOOGLE_GENERATIVE_AI_API_KEY: 'test-google-key',
      AGENT_MODEL: 'gemini-2.5-flash',
    });
    const model = resolveAgentModelFromEnv(googleEnv);
    expect(model).not.toBeNull();
    expect(getProviderName(model)).toMatch(/^google/i);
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

  it('prefers provider cost and falls back to estimated cost from per-MTOK env pricing', () => {
    const pricing = { inputPerMTok: 0.5, outputPerMTok: 1.5 };

    expect(resolveTurnCostUsd(0.0042, 1000, 500, pricing)).toEqual({
      costUsd: 0.0042,
      costEstimated: false,
    });

    // (2000 / 1e6) * 0.5 + (1000 / 1e6) * 1.5 = 0.001 + 0.0015 = 0.0025
    expect(resolveTurnCostUsd(null, 2000, 1000, pricing)).toEqual({
      costUsd: 0.0025,
      costEstimated: true,
    });

    expect(
      resolveTurnCostUsd(null, 2000, 1000, { inputPerMTok: 0.5, outputPerMTok: null }),
    ).toEqual({ costUsd: null, costEstimated: false });
    expect(resolveTurnCostUsd(null, null, 1000, pricing)).toEqual({
      costUsd: null,
      costEstimated: false,
    });
  });

  it('parses AGENT_PRICE_INPUT_PER_MTOK and AGENT_PRICE_OUTPUT_PER_MTOK from env', () => {
    const emptyEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PRICE_INPUT_PER_MTOK: '',
      AGENT_PRICE_OUTPUT_PER_MTOK: '',
    });
    expect(emptyEnv.agentPriceInputPerMTok).toBeNull();
    expect(emptyEnv.agentPriceOutputPerMTok).toBeNull();

    const pricedEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PRICE_INPUT_PER_MTOK: '0.15',
      AGENT_PRICE_OUTPUT_PER_MTOK: '0.6',
    });
    expect(pricedEnv.agentPriceInputPerMTok).toBe(0.15);
    expect(pricedEnv.agentPriceOutputPerMTok).toBe(0.6);

    expect(() =>
      loadEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://localhost/test',
        AGENT_PRICE_INPUT_PER_MTOK: '-1',
      }),
    ).toThrow();
  });

  it('resolves optional backup provider/model only when distinct and keyed', () => {
    const unsetEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PROVIDER: 'google',
      AGENT_MODEL: 'gemini-3.5-flash-lite',
      GOOGLE_GENERATIVE_AI_API_KEY: 'test-google-key',
      GROQ_API_KEY: 'test-groq-key',
      AGENT_BACKUP_PROVIDER: '',
      AGENT_BACKUP_MODEL: '',
    });
    expect(resolveBackupAgentModelFromEnv(unsetEnv)).toBeNull();

    const sameEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PROVIDER: 'google',
      AGENT_MODEL: 'gemini-3.5-flash-lite',
      GOOGLE_GENERATIVE_AI_API_KEY: 'test-google-key',
      AGENT_BACKUP_PROVIDER: 'google',
      AGENT_BACKUP_MODEL: 'gemini-3.5-flash-lite',
    });
    expect(resolveBackupAgentModelFromEnv(sameEnv)).toBeNull();

    const backupEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      AGENT_PROVIDER: 'google',
      AGENT_MODEL: 'gemini-3.5-flash-lite',
      GOOGLE_GENERATIVE_AI_API_KEY: 'test-google-key',
      GROQ_API_KEY: 'test-groq-key',
      AGENT_BACKUP_PROVIDER: 'groq',
      AGENT_BACKUP_MODEL: 'llama-3.3-70b-versatile',
    });
    const backup = resolveBackupAgentModelFromEnv(backupEnv);
    expect(backup).not.toBeNull();
    expect(getProviderName(backup)).toMatch(/^groq/i);
  });
});
