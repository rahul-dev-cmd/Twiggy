import { createApp } from '../../src/app.js';
import type { RateLimitConfig } from '../../src/middleware/rate-limit.js';
import { AuthService } from '../../src/services/auth.service.js';
import { ProfileService } from '../../src/services/profile.service.js';
import { createInMemoryUserStore } from './in-memory-user-store.js';

export interface TestAppOptions {
  now?: () => Date;
  rateLimits?: RateLimitConfig;
  checkDb?: () => Promise<boolean>;
  authTokenTtlDays?: number;
  evalTokenTtlHours?: number;
}

export function createTestApp(options: TestAppOptions = {}) {
  const db = createInMemoryUserStore();
  const authService = new AuthService(db.store, {
    authTokenTtlDays: options.authTokenTtlDays ?? 7,
    evalTokenTtlHours: options.evalTokenTtlHours ?? 72,
    now: options.now,
  });
  const profileService = new ProfileService(db.store);
  const app = createApp({
    corsOrigins: ['http://localhost:3000'],
    trustProxy: 0,
    checkDb: options.checkDb ?? (async () => true),
    authService,
    profileService,
    rateLimits: options.rateLimits,
  });

  return { app, db, authService, profileService };
}
