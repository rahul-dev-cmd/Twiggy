import type { LanguageModel } from 'ai';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import type { HealthResponse } from '@twiggy/shared';
import type { McpClientLike } from './agent/mcp-tools.js';
import type { AgentTokenPricing } from './agent/model.js';
import { AppError } from './errors.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiters, type RateLimitConfig } from './middleware/rate-limit.js';
import type { ConversationStore } from './repositories/conversation.store.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createCartRouter } from './routes/cart.routes.js';
import { createCatalogRouter } from './routes/catalog.routes.js';
import { createChatRouter } from './routes/chat.routes.js';
import { createMcpRouter } from './routes/mcp.routes.js';
import { createMeRouter } from './routes/me.routes.js';
import { createOrderRouter } from './routes/order.routes.js';
import type { AuthService } from './services/auth.service.js';
import type { CartService } from './services/cart.service.js';
import type { CatalogService } from './services/catalog.service.js';
import type { OrderService } from './services/order.service.js';
import type { ProfileService } from './services/profile.service.js';

export interface AppDeps {
  corsOrigins: string[];
  mcpAllowedOrigins?: string[];
  trustProxy?: number;
  checkDb: () => Promise<boolean>;
  authService: AuthService;
  profileService: ProfileService;
  catalogService: CatalogService;
  cartService: CartService;
  orderService: OrderService;
  conversationStore: ConversationStore;
  resolveAgentModel?: () => LanguageModel | null;
  resolveBackupAgentModel?: () => LanguageModel | null;
  mcpInternalUrl?: string;
  agentMaxSteps?: number;
  agentTimeoutMs?: number;
  agentPricing?: AgentTokenPricing;
  agentNow?: () => Date;
  mcpClientFactory?: (params: { mcpUrl: string; bearerToken: string }) => Promise<McpClientLike>;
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
  const mcpAllowedOrigins = deps.mcpAllowedOrigins ?? deps.corsOrigins;
  const corsAllowlist = [...new Set([...deps.corsOrigins, ...mcpAllowedOrigins])];

  app.disable('x-powered-by');
  app.set('trust proxy', deps.trustProxy ?? 0);
  app.use(helmet());
  app.use(
    cors({
      origin: corsAllowlist.length > 0 ? corsAllowlist : false,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'MCP-Protocol-Version'],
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
  app.use(createCatalogRouter(deps.catalogService, requireAuth));
  app.use(createCartRouter(deps.cartService, requireAuth));
  app.use(createOrderRouter(deps.orderService, requireAuth));
  app.use(
    createMcpRouter({
      allowedOrigins: mcpAllowedOrigins,
      requireAuth,
      rateLimiter: limiters.mcpLimiter,
      catalogService: deps.catalogService,
      cartService: deps.cartService,
      orderService: deps.orderService,
    }),
  );
  app.use(
    createChatRouter({
      requireAuth,
      rateLimiter: limiters.chatLimiter,
      conversationStore: deps.conversationStore,
      resolveModel: deps.resolveAgentModel ?? (() => null),
      resolveBackupModel: deps.resolveBackupAgentModel ?? (() => null),
      mcpUrl: deps.mcpInternalUrl ?? 'http://127.0.0.1:4000/mcp',
      maxSteps: deps.agentMaxSteps ?? 10,
      timeoutMs: deps.agentTimeoutMs ?? 45_000,
      pricing: deps.agentPricing,
      now: deps.agentNow,
      mcpClientFactory: deps.mcpClientFactory,
    }),
  );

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
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      });
      return;
    }

    // Log only sanitized metadata so passwords, tokens, and Authorization headers never leak.
    const errorType = err instanceof Error ? err.name : 'UnknownError';
    console.error(`Unhandled API error (${req.method} ${req.path}): ${errorType}`);
    res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
  });

  return app;
}
