import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { hashToken } from '../services/token.js';

export const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export interface RateLimitConfig {
  windowMs?: number;
  loginMax?: number;
  signupMax?: number;
  evalTokenMax?: number;
  mcpMax?: number;
  chatMax?: number;
}

export interface ApiRateLimiters {
  loginLimiter: RequestHandler;
  signupLimiter: RequestHandler;
  evalTokenLimiter: RequestHandler;
  mcpLimiter: RequestHandler;
  chatLimiter: RequestHandler;
}

function buildLimiter(
  windowMs: number,
  max: number,
  message: string,
  keyGenerator?: (req: Request) => string,
): RequestHandler {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    message: {
      error: message,
      code: 'RATE_LIMITED',
    },
  });
}

/**
 * Keys /mcp rate limiting by the SHA-256 hash of the bearer token when present so
 * internal agent requests from 127.0.0.1 do not share one IP bucket across users.
 * Falls back to normalized client IP when no bearer token is sent.
 */
function mcpRateLimitKey(req: Request): string {
  const header = req.headers.authorization;
  if (header) {
    const parts = header.trim().split(/\s+/);
    if (parts.length === 2 && parts[0]?.toLowerCase() === 'bearer' && parts[1]) {
      return `tok:${hashToken(parts[1])}`;
    }
  }
  return `ip:${ipKeyGenerator(req.ip ?? '127.0.0.1')}`;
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
      mcpRateLimitKey,
    ),
    chatLimiter: buildLimiter(
      windowMs,
      config.chatMax ?? 60,
      'Too many chat requests. Please try again later.',
      mcpRateLimitKey,
    ),
  };
}
