import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import type { HealthResponse } from '@twiggy/shared';
import { AppError } from './errors.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiters, type RateLimitConfig } from './middleware/rate-limit.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createMeRouter } from './routes/me.routes.js';
import type { AuthService } from './services/auth.service.js';
import type { ProfileService } from './services/profile.service.js';

export interface AppDeps {
  corsOrigins: string[];
  trustProxy?: number;
  checkDb: () => Promise<boolean>;
  authService: AuthService;
  profileService: ProfileService;
  rateLimits?: RateLimitConfig;
}

function isMalformedJsonError(err: unknown): boolean {
  return (
    err instanceof SyntaxError &&
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status: unknown }).status === 400
  );
}

export function createApp(deps: AppDeps): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', deps.trustProxy ?? 0);
  app.use(helmet());
  app.use(
    cors({
      origin: deps.corsOrigins.length > 0 ? deps.corsOrigins : false,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', async (_req: Request, res: Response<HealthResponse>) => {
    const dbUp = await deps.checkDb();
    const payload: HealthResponse = {
      status: dbUp ? 'ok' : 'error',
      db: dbUp ? 'up' : 'down',
      timestamp: new Date().toISOString(),
    };
    res.status(dbUp ? 200 : 503).json(payload);
  });

  const requireAuth = createAuthMiddleware(deps.authService);
  const limiters = createRateLimiters(deps.rateLimits);

  app.use(createAuthRouter(deps.authService, requireAuth, limiters));
  app.use(createMeRouter(deps.profileService, requireAuth));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (isMalformedJsonError(err)) {
      res.status(400).json({ error: 'Invalid JSON body', code: 'INVALID_JSON' });
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        code: 'VALIDATION_ERROR',
        issues: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    if (err instanceof AppError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }

    // Log only sanitized metadata so passwords, tokens, and Authorization headers never leak.
    const errorType = err instanceof Error ? err.name : 'UnknownError';
    console.error(`Unhandled API error (${req.method} ${req.path}): ${errorType}`);
    res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
  });

  return app;
}
