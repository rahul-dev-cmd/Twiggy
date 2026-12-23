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
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).optional(),
  AUTH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  EVAL_TOKEN_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  EVAL_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(300),
});

export type AppEnv = Omit<z.infer<typeof EnvSchema>, 'TRUST_PROXY'> & {
  corsOrigins: string[];
  trustProxy: number;
};

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.parse(raw);
  const corsOrigins = parsed.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  // Default to 1 hop in production (Render sits behind one reverse proxy).
  const trustProxy = parsed.TRUST_PROXY ?? (parsed.NODE_ENV === 'production' ? 1 : 0);
  return {
    NODE_ENV: parsed.NODE_ENV,
    PORT: parsed.PORT,
    DATABASE_URL: parsed.DATABASE_URL,
    CORS_ORIGIN: parsed.CORS_ORIGIN,
    AUTH_TOKEN_TTL_DAYS: parsed.AUTH_TOKEN_TTL_DAYS,
    EVAL_TOKEN_TTL_HOURS: parsed.EVAL_TOKEN_TTL_HOURS,
    EVAL_RATE_LIMIT_MAX: parsed.EVAL_RATE_LIMIT_MAX,
    corsOrigins,
    trustProxy,
  };
}
