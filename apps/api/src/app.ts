import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { HealthResponse } from '@twiggy/shared';

export interface AppDeps {
  corsOrigins: string[];
  checkDb: () => Promise<boolean>;
}

export function createApp(deps: AppDeps): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    cors({
      origin: deps.corsOrigins.length > 0 ? deps.corsOrigins : false,
      credentials: true,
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

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
