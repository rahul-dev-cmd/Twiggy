import { Router, type Request, type RequestHandler, type Response } from 'express';
import { AppError } from '../errors.js';
import type { CatalogService } from '../services/catalog.service.js';

function getPathParam(value: string | string[] | undefined, name: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError(400, 'INVALID_PARAM', `Invalid "${name}" parameter.`);
  }
  return value.trim();
}

export function createCatalogRouter(
  catalogService: CatalogService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.get('/api/restaurants', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const result = await catalogService.searchRestaurants(req.user, req.query);
    res.status(200).json(result);
  });

  router.get('/api/restaurants/:id/menu', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const restaurantId = getPathParam(req.params.id, 'id');
    const result = await catalogService.getRestaurantMenu(req.user, restaurantId);
    res.status(200).json(result);
  });

  return router;
}
