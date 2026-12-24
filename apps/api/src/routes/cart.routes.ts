import { Router, type Request, type RequestHandler, type Response } from 'express';
import { AppError } from '../errors.js';
import type { CartService } from '../services/cart.service.js';

function getDishIdParam(value: string | string[] | undefined): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError(400, 'INVALID_PARAM', 'Invalid "dishId" parameter.');
  }
  return value.trim();
}

export function createCartRouter(cartService: CartService, requireAuth: RequestHandler): Router {
  const router = Router();

  router.get('/api/cart', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const cart = await cartService.getCart(req.user);
    res.status(200).json(cart);
  });

  router.post('/api/cart/items', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const cart = await cartService.addItem(req.user, req.body);
    res.status(200).json(cart);
  });

  router.patch('/api/cart/items/:dishId', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const cart = await cartService.updateItemQuantity(
      req.user,
      getDishIdParam(req.params.dishId),
      req.body,
    );
    res.status(200).json(cart);
  });

  router.delete('/api/cart/items/:dishId', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const cart = await cartService.removeItem(req.user, getDishIdParam(req.params.dishId));
    res.status(200).json(cart);
  });

  router.delete('/api/cart', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const cart = await cartService.clearCart(req.user);
    res.status(200).json(cart);
  });

  return router;
}
