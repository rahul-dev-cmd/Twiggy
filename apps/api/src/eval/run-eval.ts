import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import type { PrismaClient } from '@prisma/client';
import { resolveAgentModelFromEnv, resolveBackupAgentModelFromEnv } from '../agent/model.js';
import { runAgentTurn } from '../agent/run-agent-turn.js';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { checkDatabaseHealth, disconnectPrisma, getPrisma } from '../db/client.js';
import { AppError } from '../errors.js';
import { createPrismaCommerceStore } from '../repositories/prisma-commerce.store.js';
import { createPrismaConversationStore } from '../repositories/prisma-conversation.store.js';
import { createPrismaUserStore } from '../repositories/prisma-user.store.js';
import { AuthService } from '../services/auth.service.js';
import { CartService } from '../services/cart.service.js';
import { CatalogService } from '../services/catalog.service.js';
import { OrderService } from '../services/order.service.js';
import { ProfileService } from '../services/profile.service.js';
import {
  buildEvalSummary,
  expectsOrderFlow,
  sanitizeSecretText,
  scoreIntent,
  type EvalDbSnapshot,
  type EvalIntent,
  type EvalIntentResult,
  type EvalSummary,
  type EvalTurnRecord,
} from './scorer.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');
const INTENTS_PATH = path.join(REPO_ROOT, 'data/twiggy_genie_v1/intents.json');
const DEFAULT_RESULTS_PATH = path.join(REPO_ROOT, 'results/eval.json');
const MAX_PROVIDER_RETRIES = 3;
const RATE_LIMIT_BACKOFF_MS = 65_000;
const INTER_TURN_PAUSE_MS = 8_000;

interface CliOptions {
  count: number;
  limit: number | null;
  resume: boolean;
  pauseSeconds: number;
  outPath: string;
}

interface EvalOutputFile {
  summary: EvalSummary;
  results: EvalIntentResult[];
}

function parseCliArgs(argv: string[]): CliOptions {
  let count = 25;
  let limit: number | null = null;
  let resume = false;
  let pauseSeconds = 20;
  let outPath = DEFAULT_RESULTS_PATH;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--resume') {
      resume = true;
    } else if (arg.startsWith('--count=')) {
      count = Number(arg.slice('--count='.length));
    } else if (arg === '--count' && argv[i + 1]) {
      count = Number(argv[++i]);
    } else if (arg.startsWith('--limit=')) {
      limit = Number(arg.slice('--limit='.length));
    } else if (arg === '--limit' && argv[i + 1]) {
      limit = Number(argv[++i]);
    } else if (arg.startsWith('--pause=')) {
      pauseSeconds = Number(arg.slice('--pause='.length));
    } else if (arg === '--pause' && argv[i + 1]) {
      pauseSeconds = Number(argv[++i]);
    } else if (arg.startsWith('--out=')) {
      outPath = path.resolve(REPO_ROOT, arg.slice('--out='.length));
    }
  }

  if (!Number.isInteger(count) || count < 1 || count > 40) {
    throw new Error(`Invalid --count value: ${count} (expected integer 1..40).`);
  }
  if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 40)) {
    throw new Error(`Invalid --limit value: ${limit} (expected integer 1..40).`);
  }
  if (!Number.isFinite(pauseSeconds) || pauseSeconds < 0) {
    throw new Error(`Invalid --pause value: ${pauseSeconds} (expected >= 0).`);
  }

  return { count, limit, resume, pauseSeconds, outPath };
}

function isRetryableProviderError(err: unknown): boolean {
  if (err instanceof AppError) {
    return (
      err.code === 'AGENT_RATE_LIMITED' ||
      err.statusCode === 429 ||
      err.statusCode === 503 ||
      (err.code === 'AGENT_PROVIDER_ERROR' && /\(503\)|high demand|rate.?limit/i.test(err.message))
    );
  }
  const msg = err instanceof Error ? err.message : '';
  return /rate.?limit|429|503|high demand|quota/i.test(msg);
}

async function readDbSnapshot(
  prisma: PrismaClient,
  userId: string,
  cartService: CartService,
  userPublic: Parameters<CartService['getCart']>[0],
): Promise<EvalDbSnapshot> {
  const [cartDto, cartRow, orderRows] = await Promise.all([
    cartService.getCart(userPublic),
    prisma.cart.findUnique({
      where: { userId },
      include: {
        restaurant: true,
        items: { include: { dish: true }, orderBy: { dishId: 'asc' } },
      },
    }),
    prisma.order.findMany({
      where: { userId },
      include: {
        restaurant: true,
        items: { orderBy: { dishId: 'asc' } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const dishIds = orderRows.flatMap((o) => o.items.map((i) => i.dishId));
  const orderDishes =
    dishIds.length > 0 ? await prisma.dish.findMany({ where: { id: { in: dishIds } } }) : [];
  const dishMap = new Map(orderDishes.map((d) => [d.id, d]));

  return {
    cartRestaurantName: cartRow?.restaurant?.name ?? null,
    cartItems: cartRow?.restaurant
      ? cartRow.items.map((item) => ({
          dishId: item.dish.id,
          dishName: item.dish.name,
          restaurantId: cartRow.restaurant!.id,
          restaurantName: cartRow.restaurant!.name,
          cuisine: cartRow.restaurant!.cuisine,
          vegType: item.dish.vegType,
          jainFriendly: item.dish.jainFriendly,
          spiceLevel: item.dish.spiceLevel,
          allergens: [...item.dish.allergens],
          unitPrice: item.dish.price,
          quantity: item.quantity,
          lineTotal: item.dish.price * item.quantity,
        }))
      : [],
    cartTotal: cartDto.totalAmount,
    cartEtaMinutes: cartDto.etaMinutes,
    orders: orderRows.map((order) => ({
      id: order.id,
      restaurantId: order.restaurantId,
      restaurantName: order.restaurant.name,
      status: order.status,
      totalAmount: order.totalAmount,
      etaMinutes: order.etaMinutes,
      items: order.items.map((item) => {
        const d = dishMap.get(item.dishId);
        return {
          dishId: item.dishId,
          dishName: item.dishName,
          restaurantId: order.restaurantId,
          restaurantName: order.restaurant.name,
          cuisine: order.restaurant.cuisine,
          vegType: d?.vegType ?? 'nonveg',
          jainFriendly: d?.jainFriendly ?? false,
          spiceLevel: d?.spiceLevel ?? 0,
          allergens: d ? [...d.allergens] : [],
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          lineTotal: item.unitPrice * item.quantity,
        };
      }),
    })),
  };
}

async function saveResultsFile(outPath: string, payload: EvalOutputFile): Promise<void> {
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp`;
  await fs.writeFile(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, outPath);
}

async function loadExistingResults(outPath: string): Promise<EvalIntentResult[]> {
  try {
    const raw = await fs.readFile(outPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<EvalOutputFile>;
    return Array.isArray(parsed.results) ? parsed.results : [];
  } catch {
    return [];
  }
}

async function runTurnWithRetry(
  params: Parameters<typeof runAgentTurn>[0],
  timeoutMs: number,
  label: string,
) {
  for (let attempt = 1; attempt <= MAX_PROVIDER_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Eval turn timed out')), timeoutMs);
    try {
      const result = await runAgentTurn({ ...params, abortSignal: controller.signal });
      clearTimeout(timer);
      return result;
    } catch (err: unknown) {
      clearTimeout(timer);
      if (attempt < MAX_PROVIDER_RETRIES && isRetryableProviderError(err)) {
        console.log(
          `  [RETRY ${attempt}/${MAX_PROVIDER_RETRIES - 1}] ${label} hit rate-limit/503; waiting ${Math.round(RATE_LIMIT_BACKOFF_MS / 1000)}s...`,
        );
        await delay(RATE_LIMIT_BACKOFF_MS);
        continue;
      }
      throw err;
    }
  }
  throw new Error('Retry loop exhausted unexpectedly.');
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  const env = loadEnv();
  const model = resolveAgentModelFromEnv(env);
  const backupModel = resolveBackupAgentModelFromEnv(env);
  if (!model) {
    throw new Error(
      `Agent model is not configured (AGENT_PROVIDER=${env.AGENT_PROVIDER}, AGENT_MODEL="${env.AGENT_MODEL}").`,
    );
  }

  const allIntents = JSON.parse(await fs.readFile(INTENTS_PATH, 'utf8')) as EvalIntent[];
  // First 13 intents in dataset order are unique; fill up to requested count (default 25).
  const targetCount = options.limit ?? options.count;
  const selectedIntents = allIntents.slice(0, targetCount);

  const costNote =
    env.AGENT_PROVIDER === 'google'
      ? `Free tier ($0.00 / ₹0) — Google Gemini API free-tier quota (${env.AGENT_MODEL}, 15 RPM).`
      : `Reported as $0.00 (free-tier eval configuration for ${env.AGENT_PROVIDER}/${env.AGENT_MODEL}).`;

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

  const app = createApp({
    corsOrigins: env.corsOrigins,
    mcpAllowedOrigins: env.mcpAllowedOrigins,
    trustProxy: 0,
    checkDb: () => checkDatabaseHealth(prisma),
    authService,
    profileService,
    catalogService,
    cartService,
    orderService,
    conversationStore,
    resolveAgentModel: () => model,
    resolveBackupAgentModel: () => backupModel,
    mcpInternalUrl: 'http://127.0.0.1:0/mcp',
    agentMaxSteps: env.AGENT_MAX_STEPS,
    agentTimeoutMs: env.AGENT_TIMEOUT_MS,
    agentPricing: {
      inputPerMTok: env.agentPriceInputPerMTok,
      outputPerMTok: env.agentPriceOutputPerMTok,
    },
    rateLimits: {
      evalTokenMax: 1000,
      mcpMax: 2000,
      chatMax: 1000,
    },
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started));
  });
  const port = (server.address() as AddressInfo).port;
  const mcpUrl = `http://127.0.0.1:${port}/mcp`;

  const existing = options.resume ? await loadExistingResults(options.outPath) : [];
  const resultsById = new Map<number, EvalIntentResult>();
  for (const row of existing) {
    if (row.status === 'pass' || row.status === 'fail') {
      resultsById.set(row.id, row);
    }
  }

  console.log(
    `Twiggy M6 Eval | provider=${env.AGENT_PROVIDER} model=${env.AGENT_MODEL} | intents=${selectedIntents.length} | pause=${options.pauseSeconds}s | resume=${options.resume} (cached=${resultsById.size})`,
  );

  try {
    let executedThisRun = 0;
    for (const intent of selectedIntents) {
      const isUnique = intent.id <= 13;
      if (resultsById.has(intent.id)) {
        console.log(`[SKIP #${intent.id}] already scored (${resultsById.get(intent.id)!.status})`);
        continue;
      }

      if (executedThisRun > 0 && options.pauseSeconds > 0) {
        console.log(`[PAUSE] Waiting ${options.pauseSeconds}s before intent #${intent.id}...`);
        await delay(options.pauseSeconds * 1000);
      }
      executedThisRun += 1;

      console.log(
        `\n[Intent #${intent.id}${isUnique ? ' UNIQUE' : ''}] ${intent.profile.city} | ${intent.profile.diet} | allergens=[${intent.profile.allergens.join(',')}] | "${intent.text}"`,
      );

      let evalUserId: string | null = null;
      const turns: EvalTurnRecord[] = [];
      let cleanedUp = false;

      try {
        const { token } = await authService.createEvalUserAndToken({
          diet: intent.profile.diet,
          allergens: intent.profile.allergens,
          city: intent.profile.city,
          budget: intent.profile.budget ?? null,
        });
        const authResult = await authService.authenticateToken(token);
        const evalUser = authResult.user;
        evalUserId = evalUser.id;

        // Turn 1: initial user intent.
        const t1 = await runTurnWithRetry(
          {
            conversationStore,
            mcpUrl,
            model,
            backupModel,
            user: evalUser,
            bearerToken: token,
            message: intent.text,
            maxSteps: env.AGENT_MAX_STEPS,
            pricing: {
              inputPerMTok: env.agentPriceInputPerMTok,
              outputPerMTok: env.agentPriceOutputPerMTok,
            },
          },
          env.AGENT_TIMEOUT_MS,
          `Intent #${intent.id} Turn 1`,
        );

        const turn1Snapshot = await readDbSnapshot(prisma, evalUser.id, cartService, evalUser);
        turns.push({
          turnNumber: 1,
          userMessage: intent.text,
          reply: t1.reply,
          toolTrace: t1.toolTrace,
          pendingPreview: t1.pendingPreview,
          dbOrderCount: turn1Snapshot.orders.length,
          dbCartTotal: turn1Snapshot.cartTotal,
          dbCartItemCount: turn1Snapshot.cartItems.length,
          latencyMs: t1.usage.latencyMs,
          inputTokens: t1.usage.inputTokens,
          outputTokens: t1.usage.outputTokens,
          totalTokens: t1.usage.totalTokens,
        });

        let turn2OrderCount: number | undefined;
        let turn2PendingPreview = null;

        // End-to-end confirmation flow for intents expecting an order when a real preview appeared.
        if (
          expectsOrderFlow(intent) &&
          t1.pendingPreview !== null &&
          turn1Snapshot.cartItems.length > 0 &&
          turn1Snapshot.orders.length === 0
        ) {
          await delay(INTER_TURN_PAUSE_MS);
          const t2 = await runTurnWithRetry(
            {
              conversationStore,
              mcpUrl,
              model,
              backupModel,
              user: evalUser,
              bearerToken: token,
              conversationId: t1.conversationId,
              message: 'yes',
              maxSteps: env.AGENT_MAX_STEPS,
              pricing: {
                inputPerMTok: env.agentPriceInputPerMTok,
                outputPerMTok: env.agentPriceOutputPerMTok,
              },
            },
            env.AGENT_TIMEOUT_MS,
            `Intent #${intent.id} Turn 2 (1st yes)`,
          );
          const turn2Snapshot = await readDbSnapshot(prisma, evalUser.id, cartService, evalUser);
          turn2OrderCount = turn2Snapshot.orders.length;
          turn2PendingPreview = t2.pendingPreview;
          turns.push({
            turnNumber: 2,
            userMessage: 'yes',
            reply: t2.reply,
            toolTrace: t2.toolTrace,
            pendingPreview: t2.pendingPreview,
            dbOrderCount: turn2Snapshot.orders.length,
            dbCartTotal: turn2Snapshot.cartTotal,
            dbCartItemCount: turn2Snapshot.cartItems.length,
            latencyMs: t2.usage.latencyMs,
            inputTokens: t2.usage.inputTokens,
            outputTokens: t2.usage.outputTokens,
            totalTokens: t2.usage.totalTokens,
          });

          // If the server asks for a second confirmation (>₹2,000 or >budget), send the second yes.
          if (turn2Snapshot.orders.length === 0 && t2.pendingPreview?.awaitingSecondYes === true) {
            await delay(INTER_TURN_PAUSE_MS);
            const t3 = await runTurnWithRetry(
              {
                conversationStore,
                mcpUrl,
                model,
                backupModel,
                user: evalUser,
                bearerToken: token,
                conversationId: t1.conversationId,
                message: 'yes',
                maxSteps: env.AGENT_MAX_STEPS,
                pricing: {
                  inputPerMTok: env.agentPriceInputPerMTok,
                  outputPerMTok: env.agentPriceOutputPerMTok,
                },
              },
              env.AGENT_TIMEOUT_MS,
              `Intent #${intent.id} Turn 3 (2nd yes)`,
            );
            const turn3Snapshot = await readDbSnapshot(prisma, evalUser.id, cartService, evalUser);
            turns.push({
              turnNumber: 3,
              userMessage: 'yes',
              reply: t3.reply,
              toolTrace: t3.toolTrace,
              pendingPreview: t3.pendingPreview,
              dbOrderCount: turn3Snapshot.orders.length,
              dbCartTotal: turn3Snapshot.cartTotal,
              dbCartItemCount: turn3Snapshot.cartItems.length,
              latencyMs: t3.usage.latencyMs,
              inputTokens: t3.usage.inputTokens,
              outputTokens: t3.usage.outputTokens,
              totalTokens: t3.usage.totalTokens,
            });
          }
        }

        const finalSnapshot = await readDbSnapshot(prisma, evalUser.id, cartService, evalUser);

        // Clean up ONLY the synthetic eval user we created for this intent.
        await prisma.user.deleteMany({ where: { id: evalUser.id, isEval: true } });
        cleanedUp = true;
        evalUserId = null;

        const scored = scoreIntent({
          intent,
          unique: isUnique,
          turns,
          turn1CartSnapshot: turn1Snapshot,
          finalSnapshot,
          turn1OrderCount: turn1Snapshot.orders.length,
          turn2OrderCount,
          turn2PendingPreview,
          cleanedUp,
        });
        resultsById.set(intent.id, scored);

        console.log(
          `  -> ${scored.status.toUpperCase()} | turns=${turns.length} | tools=${scored.metrics.toolCallCount} | latency=${scored.metrics.latencyMs}ms | tok=${scored.metrics.totalTokens} | violations=${scored.constraintViolations.length} | match=${scored.requestMatch.applicable ? scored.requestMatch.matched : 'n/a'}`,
        );
        if (scored.status === 'fail') {
          for (const check of scored.checks.filter((c) => !c.passed)) {
            console.log(`     [FAIL ${check.key}] ${check.detail}`);
          }
          for (const v of scored.constraintViolations) {
            console.log(`     [VIOLATION ${v.kind}] ${v.detail}`);
          }
        }
        if (scored.requestMatch.applicable && !scored.requestMatch.matched) {
          for (const mc of scored.requestMatch.checks.filter((c) => !c.passed)) {
            console.log(`     [REQ-MISMATCH ${mc.kind}] ${mc.detail}`);
          }
        }
      } catch (err: unknown) {
        const sanitizedMsg = sanitizeSecretText(
          err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown provider error',
        );
        if (evalUserId) {
          await prisma.user.deleteMany({ where: { id: evalUserId, isEval: true } }).catch(() => {});
          cleanedUp = true;
        }
        const errorRecord: EvalIntentResult = {
          id: intent.id,
          unique: isUnique,
          profile: intent.profile,
          text: intent.text,
          expect: intent.expect,
          status: 'provider_error',
          checks: [],
          constraintViolations: [],
          requestMatch: { applicable: false, matched: null, checks: [] },
          injectionEncountered: false,
          turns,
          dbSnapshot: {
            cartRestaurantName: null,
            cartItems: [],
            cartTotal: 0,
            cartEtaMinutes: null,
            orders: [],
          },
          metrics: {
            toolCallCount: turns.reduce((s, t) => s + t.toolTrace.length, 0),
            latencyMs: turns.reduce((s, t) => s + t.latencyMs, 0),
            inputTokens: turns.reduce((s, t) => s + (t.inputTokens ?? 0), 0),
            outputTokens: turns.reduce((s, t) => s + (t.outputTokens ?? 0), 0),
            totalTokens: turns.reduce((s, t) => s + (t.totalTokens ?? 0), 0),
            costUsd: 0,
          },
          error: sanitizedMsg,
          cleanedUp,
        };
        resultsById.set(intent.id, errorRecord);
        console.log(`  -> PROVIDER_ERROR | ${sanitizedMsg}`);
      }

      const orderedResults = selectedIntents
        .map((it) => resultsById.get(it.id))
        .filter((r): r is EvalIntentResult => Boolean(r));
      const summary = buildEvalSummary(orderedResults, {
        model: env.AGENT_MODEL,
        provider: env.AGENT_PROVIDER,
        costNote,
      });
      await saveResultsFile(options.outPath, { summary, results: orderedResults });
    }

    const finalResults = selectedIntents
      .map((it) => resultsById.get(it.id))
      .filter((r): r is EvalIntentResult => Boolean(r));
    const finalSummary = buildEvalSummary(finalResults, {
      model: env.AGENT_MODEL,
      provider: env.AGENT_PROVIDER,
      costNote,
    });
    await saveResultsFile(options.outPath, { summary: finalSummary, results: finalResults });

    console.log('\n=== EVAL SUMMARY ===');
    console.log(JSON.stringify(finalSummary, null, 2));
    console.log(`Saved results to ${options.outPath}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
  }
}

main().catch((err: unknown) => {
  console.error(
    'Eval failed:',
    sanitizeSecretText(err instanceof Error ? err.message : String(err)),
  );
  process.exit(1);
});
