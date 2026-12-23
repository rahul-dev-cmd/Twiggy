import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../errors.js';
import type { AuthService } from '../services/auth.service.js';

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }

  const parts = authorizationHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer') {
    return null;
  }

  const token = parts[1];
  if (!token || token.length > 512) {
    return null;
  }

  return token;
}

/**
 * Reusable bearer-token middleware for both REST routes and the /mcp endpoint.
 * Never logs Authorization headers or raw tokens.
 */
export function createAuthMiddleware(authService: AuthService): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawToken = extractBearerToken(req.headers.authorization);
    if (!rawToken) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      next(new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token'));
      return;
    }

    try {
      const ctx = await authService.authenticateToken(rawToken);
      req.user = ctx.user;
      req.tokenHash = ctx.tokenHash;
      next();
    } catch (err: unknown) {
      if (err instanceof AppError && err.statusCode === 401) {
        res.setHeader('WWW-Authenticate', 'Bearer');
      }
      next(err);
    }
  };
}
