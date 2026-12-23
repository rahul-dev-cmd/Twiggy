import { Router, type Request, type RequestHandler, type Response } from 'express';
import { AppError } from '../errors.js';
import type { ApiRateLimiters } from '../middleware/rate-limit.js';
import type { AuthService } from '../services/auth.service.js';

export function createAuthRouter(
  authService: AuthService,
  requireAuth: RequestHandler,
  limiters: ApiRateLimiters,
): Router {
  const router = Router();

  router.post('/api/auth/signup', limiters.signupLimiter, async (req: Request, res: Response) => {
    const result = await authService.signup(req.body);
    res.status(201).json(result);
  });

  router.post('/api/auth/login', limiters.loginLimiter, async (req: Request, res: Response) => {
    const result = await authService.login(req.body);
    res.status(200).json(result);
  });

  router.post('/api/auth/logout', requireAuth, async (req: Request, res: Response) => {
    if (!req.tokenHash) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    await authService.logout(req.tokenHash);
    res.status(204).send();
  });

  // Contract in BRIEF.md: returns 200 with { "token": "..." }.
  router.post('/api/eval/token', limiters.evalTokenLimiter, async (req: Request, res: Response) => {
    const result = await authService.createEvalUserAndToken(req.body);
    res.status(200).json(result);
  });

  return router;
}
