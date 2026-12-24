import { createApp } from '../../src/app.js';
import type { RateLimitConfig } from '../../src/middleware/rate-limit.js';
import { AuthService } from '../../src/services/auth.service.js';
import { CartService } from '../../src/services/cart.service.js';
import { CatalogService } from '../../src/services/catalog.service.js';
import { OrderService } from '../../src/services/order.service.js';
import type { StageDurationsSec } from '../../src/services/order-lifecycle.js';
import { ProfileService } from '../../src/services/profile.service.js';
import { createInMemoryCommerceStore } from './in-memory-commerce-store.js';
import { createInMemoryUserStore } from './in-memory-user-store.js';

export interface TestAppOptions {
  now?: () => Date;
  rateLimits?: RateLimitConfig;
  checkDb?: () => Promise<boolean>;
  authTokenTtlDays?: number;
  evalTokenTtlHours?: number;
  confirmationTtlMinutes?: number;
  stageDurations?: StageDurationsSec;
}

export function createTestApp(options: TestAppOptions = {}) {
  const db = createInMemoryUserStore();
  const commerceDb = createInMemoryCommerceStore((userId) => db.store.findPublicUserById(userId));

  const authService = new AuthService(db.store, {
    authTokenTtlDays: options.authTokenTtlDays ?? 7,
    evalTokenTtlHours: options.evalTokenTtlHours ?? 72,
    now: options.now,
  });
  const profileService = new ProfileService(db.store);
  const catalogService = new CatalogService(commerceDb.store);
  const cartService = new CartService(commerceDb.store);
  const orderService = new OrderService(commerceDb.store, {
    confirmationTtlMinutes: options.confirmationTtlMinutes ?? 5,
    stageDurations: options.stageDurations ?? {
      placedSec: 30,
      acceptedSec: 60,
      preparingSec: 120,
      outForDeliverySec: 120,
    },
    now: options.now,
  });

  const app = createApp({
    corsOrigins: ['http://localhost:3000'],
    trustProxy: 0,
    checkDb: options.checkDb ?? (async () => true),
    authService,
    profileService,
    catalogService,
    cartService,
    orderService,
    rateLimits: options.rateLimits,
  });

  return {
    app,
    db,
    commerceDb,
    authService,
    profileService,
    catalogService,
    cartService,
    orderService,
  };
}
