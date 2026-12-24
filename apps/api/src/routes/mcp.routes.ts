import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import { AppError } from '../errors.js';
import { createTwiggyMcpServer } from '../mcp/server.js';
import type { CartService } from '../services/cart.service.js';
import type { CatalogService } from '../services/catalog.service.js';
import type { OrderService } from '../services/order.service.js';

export interface McpRouterDeps {
  allowedOrigins: string[];
  requireAuth: RequestHandler;
  rateLimiter: RequestHandler;
  catalogService: CatalogService;
  cartService: CartService;
  orderService: OrderService;
}

function createOriginCheck(allowedOrigins: string[]): RequestHandler {
  const allowedSet = new Set(allowedOrigins);

  return (req: Request, _res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    // Non-browser MCP clients (Claude Desktop, Cursor, Node SDK, graders) omit Origin.
    if (!origin) {
      next();
      return;
    }

    if (!allowedSet.has(origin)) {
      next(new AppError(403, 'FORBIDDEN_ORIGIN', 'Request origin is not allowed on /mcp.'));
      return;
    }

    next();
  };
}

function methodNotAllowed(_req: Request, res: Response): void {
  res.setHeader('Allow', 'POST');
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Method not allowed. Use POST on this stateless MCP endpoint.',
    },
    id: null,
  });
}

export function createMcpRouter(deps: McpRouterDeps): Router {
  const router = Router();
  const checkOrigin = createOriginCheck(deps.allowedOrigins);

  // GET and DELETE return 405 without requiring auth (still enforcing Origin + rate limit).
  router.get('/mcp', deps.rateLimiter, checkOrigin, methodNotAllowed);
  router.delete('/mcp', deps.rateLimiter, checkOrigin, methodNotAllowed);

  router.post(
    '/mcp',
    deps.rateLimiter,
    checkOrigin,
    deps.requireAuth,
    async (req: Request, res: Response) => {
      if (!req.user) {
        res.setHeader('WWW-Authenticate', 'Bearer');
        throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
      }

      const mcpServer = createTwiggyMcpServer({
        user: req.user,
        catalogService: deps.catalogService,
        cartService: deps.cartService,
        orderService: deps.orderService,
      });

      // Stateless mode with direct JSON responses: safe across Render sleeps and restarts.
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });

      res.on('close', () => {
        void transport.close();
        void mcpServer.close();
      });

      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    },
  );

  return router;
}
