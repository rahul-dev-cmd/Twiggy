import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { checkDatabaseHealth, disconnectPrisma, getPrisma } from './db/client.js';
import { createPrismaUserStore } from './repositories/prisma-user.store.js';
import { AuthService } from './services/auth.service.js';
import { ProfileService } from './services/profile.service.js';

const env = loadEnv();
const prisma = getPrisma();
const userStore = createPrismaUserStore(prisma);
const authService = new AuthService(userStore, {
  authTokenTtlDays: env.AUTH_TOKEN_TTL_DAYS,
  evalTokenTtlHours: env.EVAL_TOKEN_TTL_HOURS,
});
const profileService = new ProfileService(userStore);

const app = createApp({
  corsOrigins: env.corsOrigins,
  trustProxy: env.trustProxy,
  checkDb: () => checkDatabaseHealth(prisma),
  authService,
  profileService,
  rateLimits: {
    evalTokenMax: env.EVAL_RATE_LIMIT_MAX,
  },
});

const server = app.listen(env.PORT, () => {
  console.log(`Twiggy API listening on port ${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down...`);
  server.close(async () => {
    await disconnectPrisma();
    process.exit(0);
  });
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
