import { Router, type Request, type RequestHandler, type Response } from 'express';
import { AppError } from '../errors.js';
import type { OrderService } from '../services/order.service.js';

function getOrderIdParam(value: string | string[] | undefined): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError(400, 'INVALID_PARAM', 'Invalid "id" parameter.');
  }
  return value.trim();
}

export function createOrderRouter(orderService: OrderService, requireAuth: RequestHandler): Router {
  const router = Router();

  router.post('/api/orders/preview', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const preview = await orderService.previewOrder(req.user);
    res.status(200).json(preview);
  });

  router.post('/api/orders', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const order = await orderService.placeOrder(req.user, req.body);
    res.status(201).json(order);
  });

  router.get('/api/orders', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const result = await orderService.listOrders(req.user, req.query);
    res.status(200).json(result);
  });

  router.get('/api/orders/:id', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const order = await orderService.getOrderById(req.user, getOrderIdParam(req.params.id));
    res.status(200).json(order);
  });

  router.post('/api/orders/:id/cancel', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const order = await orderService.cancelOrder(
      req.user,
      getOrderIdParam(req.params.id),
      req.body,
    );
    res.status(200).json(order);
  });

  return router;
}
