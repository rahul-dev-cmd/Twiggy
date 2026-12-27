import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../../.env') });

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  MCP_ALLOWED_ORIGINS: z.string().optional().default(''),
  MCP_INTERNAL_URL: z.string().url().optional(),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).optional(),
  AUTH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  EVAL_TOKEN_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  EVAL_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(300),
  MCP_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(50_000).default(600),
  CHAT_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(5_000).default(60),
  CONFIRMATION_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(5),
  ORDER_STAGE_PLACED_SEC: z.coerce.number().int().min(1).max(3600).default(30),
  ORDER_STAGE_ACCEPTED_SEC: z.coerce.number().int().min(1).max(3600).default(60),
  ORDER_STAGE_PREPARING_SEC: z.coerce.number().int().min(1).max(3600).default(120),
  ORDER_STAGE_OUT_FOR_DELIVERY_SEC: z.coerce.number().int().min(1).max(3600).default(120),
  AGENT_PROVIDER: z.enum(['openrouter', 'groq', 'google']).default('openrouter'),
  AGENT_BACKUP_PROVIDER: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.enum(['openrouter', 'groq', 'google']).optional(),
  ),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  GROQ_API_KEY: z.string().optional().default(''),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional().default(''),
  AGENT_MODEL: z.string().optional().default(''),
  AGENT_BACKUP_MODEL: z.string().optional().default(''),
  AGENT_PRICE_INPUT_PER_MTOK: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.coerce.number().finite().min(0).max(10_000).optional(),
  ),
  AGENT_PRICE_OUTPUT_PER_MTOK: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.coerce.number().finite().min(0).max(10_000).optional(),
  ),
  AGENT_MAX_STEPS: z.coerce.number().int().min(1).max(20).default(10),
  AGENT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(45_000),
});

export type AppEnv = Omit<
  z.infer<typeof EnvSchema>,
  | 'TRUST_PROXY'
  | 'MCP_ALLOWED_ORIGINS'
  | 'MCP_INTERNAL_URL'
  | 'AGENT_BACKUP_PROVIDER'
  | 'AGENT_PRICE_INPUT_PER_MTOK'
  | 'AGENT_PRICE_OUTPUT_PER_MTOK'
> & {
  corsOrigins: string[];
  mcpAllowedOrigins: string[];
  mcpInternalUrl: string;
  trustProxy: number;
  agentBackupProvider: 'openrouter' | 'groq' | 'google' | null;
  agentPriceInputPerMTok: number | null;
  agentPriceOutputPerMTok: number | null;
};

function parseOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.parse(raw);
  const corsOrigins = parseOrigins(parsed.CORS_ORIGIN);
  const mcpAllowedOrigins = [
    ...new Set([...corsOrigins, ...parseOrigins(parsed.MCP_ALLOWED_ORIGINS)]),
  ];
  // Default to 1 hop in production (Render sits behind one reverse proxy).
  const trustProxy = parsed.TRUST_PROXY ?? (parsed.NODE_ENV === 'production' ? 1 : 0);
  const mcpInternalUrl = parsed.MCP_INTERNAL_URL ?? `http://127.0.0.1:${parsed.PORT}/mcp`;
  return {
    NODE_ENV: parsed.NODE_ENV,
    PORT: parsed.PORT,
    DATABASE_URL: parsed.DATABASE_URL,
    CORS_ORIGIN: parsed.CORS_ORIGIN,
    AUTH_TOKEN_TTL_DAYS: parsed.AUTH_TOKEN_TTL_DAYS,
    EVAL_TOKEN_TTL_HOURS: parsed.EVAL_TOKEN_TTL_HOURS,
    EVAL_RATE_LIMIT_MAX: parsed.EVAL_RATE_LIMIT_MAX,
    MCP_RATE_LIMIT_MAX: parsed.MCP_RATE_LIMIT_MAX,
    CHAT_RATE_LIMIT_MAX: parsed.CHAT_RATE_LIMIT_MAX,
    CONFIRMATION_TTL_MINUTES: parsed.CONFIRMATION_TTL_MINUTES,
    ORDER_STAGE_PLACED_SEC: parsed.ORDER_STAGE_PLACED_SEC,
    ORDER_STAGE_ACCEPTED_SEC: parsed.ORDER_STAGE_ACCEPTED_SEC,
    ORDER_STAGE_PREPARING_SEC: parsed.ORDER_STAGE_PREPARING_SEC,
    ORDER_STAGE_OUT_FOR_DELIVERY_SEC: parsed.ORDER_STAGE_OUT_FOR_DELIVERY_SEC,
    AGENT_PROVIDER: parsed.AGENT_PROVIDER,
    agentBackupProvider: parsed.AGENT_BACKUP_PROVIDER ?? null,
    OPENROUTER_API_KEY: parsed.OPENROUTER_API_KEY,
    GROQ_API_KEY: parsed.GROQ_API_KEY,
    GOOGLE_GENERATIVE_AI_API_KEY: parsed.GOOGLE_GENERATIVE_AI_API_KEY,
    AGENT_MODEL: parsed.AGENT_MODEL,
    AGENT_BACKUP_MODEL: parsed.AGENT_BACKUP_MODEL,
    agentPriceInputPerMTok: parsed.AGENT_PRICE_INPUT_PER_MTOK ?? null,
    agentPriceOutputPerMTok: parsed.AGENT_PRICE_OUTPUT_PER_MTOK ?? null,
    AGENT_MAX_STEPS: parsed.AGENT_MAX_STEPS,
    AGENT_TIMEOUT_MS: parsed.AGENT_TIMEOUT_MS,
    corsOrigins,
    mcpAllowedOrigins,
    mcpInternalUrl,
    trustProxy,
  };
}
