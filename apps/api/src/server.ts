import { resolveAgentModelFromEnv, resolveBackupAgentModelFromEnv } from './agent/model.js';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { checkDatabaseHealth, disconnectPrisma, getPrisma } from './db/client.js';
import { createPrismaCommerceStore } from './repositories/prisma-commerce.store.js';
import { createPrismaConversationStore } from './repositories/prisma-conversation.store.js';
import { createPrismaUserStore } from './repositories/prisma-user.store.js';
import { AuthService } from './services/auth.service.js';
import { CartService } from './services/cart.service.js';
import { CatalogService } from './services/catalog.service.js';
import { OrderService } from './services/order.service.js';
import { ProfileService } from './services/profile.service.js';

const env = loadEnv();
const prisma = getPrisma();
const userStore = createPrismaUserStore(prisma);
const commerceStore = createPrismaCommerceStore(prisma);
const conversationStore = createPrismaConversationStore(prisma);

const authService = new AuthService(userStore, {
  authTokenTtlDays: env.AUTH_TOKEN_TTL_DAYS,
  evalTokenTtlHours: env.EVAL_TOKEN_TTL_HOURS,
});
const profileService = new ProfileService(userStore);
const catalogService = new CatalogService(commerceStore);
const cartService = new CartService(commerceStore);
const orderService = new OrderService(commerceStore, {
  confirmationTtlMinutes: env.CONFIRMATION_TTL_MINUTES,
  stageDurations: {
    placedSec: env.ORDER_STAGE_PLACED_SEC,
    acceptedSec: env.ORDER_STAGE_ACCEPTED_SEC,
    preparingSec: env.ORDER_STAGE_PREPARING_SEC,
    outForDeliverySec: env.ORDER_STAGE_OUT_FOR_DELIVERY_SEC,
  },
});

const agentModel = resolveAgentModelFromEnv(env);
const backupAgentModel = resolveBackupAgentModelFromEnv(env);

const app = createApp({
  corsOrigins: env.corsOrigins,
  mcpAllowedOrigins: env.mcpAllowedOrigins,
  trustProxy: env.trustProxy,
  checkDb: () => checkDatabaseHealth(prisma),
  authService,
  profileService,
  catalogService,
  cartService,
  orderService,
  conversationStore,
  resolveAgentModel: () => agentModel,
  resolveBackupAgentModel: () => backupAgentModel,
  mcpInternalUrl: env.mcpInternalUrl,
  agentMaxSteps: env.AGENT_MAX_STEPS,
  agentTimeoutMs: env.AGENT_TIMEOUT_MS,
  agentPricing: {
    inputPerMTok: env.agentPriceInputPerMTok,
    outputPerMTok: env.agentPriceOutputPerMTok,
  },
  rateLimits: {
    evalTokenMax: env.EVAL_RATE_LIMIT_MAX,
    mcpMax: env.MCP_RATE_LIMIT_MAX,
    chatMax: env.CHAT_RATE_LIMIT_MAX,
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
