import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';

export const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export interface RateLimitConfig {
  windowMs?: number;
  loginMax?: number;
  signupMax?: number;
  evalTokenMax?: number;
  mcpMax?: number;
}

export interface ApiRateLimiters {
  loginLimiter: RequestHandler;
  signupLimiter: RequestHandler;
  evalTokenLimiter: RequestHandler;
  mcpLimiter: RequestHandler;
}

function buildLimiter(windowMs: number, max: number, message: string): RequestHandler {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: message,
      code: 'RATE_LIMITED',
    },
  });
}

export function createRateLimiters(config: RateLimitConfig = {}): ApiRateLimiters {
  const windowMs = config.windowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS;
  return {
    loginLimiter: buildLimiter(
      windowMs,
      config.loginMax ?? 15,
      'Too many login attempts. Please try again later.',
    ),
    signupLimiter: buildLimiter(
      windowMs,
      config.signupMax ?? 10,
      'Too many signup attempts. Please try again later.',
    ),
    evalTokenLimiter: buildLimiter(
      windowMs,
      config.evalTokenMax ?? 300,
      'Too many eval token requests. Please try again later.',
    ),
    mcpLimiter: buildLimiter(
      windowMs,
      config.mcpMax ?? 600,
      'Too many MCP requests. Please try again later.',
    ),
  };
}
