import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { checkDatabaseHealth, disconnectPrisma, getPrisma } from './db/client.js';

const env = loadEnv();
const prisma = getPrisma();

const app = createApp({
  corsOrigins: env.corsOrigins,
  checkDb: () => checkDatabaseHealth(prisma),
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
