import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const baseUrl = (process.env.MCP_BASE_URL ?? 'http://127.0.0.1:4000').replace(/\/+$/, '');
const EXPECTED_TOOLS = [
  'add_to_cart',
  'cancel_order',
  'get_menu',
  'place_order',
  'preview_order',
  'search_restaurants',
  'track_order',
  'view_cart',
];

function hashToken(crypto, rawToken) {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

async function main() {
  const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 2000,
    }),
  });
  assert.equal(tokenRes.status, 200, `Expected 200 from /api/eval/token, got ${tokenRes.status}`);
  const { token } = await tokenRes.json();
  assert.equal(typeof token, 'string');
  console.log('STEP 1 eval token: status=200');

  const client = new Client({ name: 'twiggy-mcp-smoke', version: '0.1.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  let createdOrderId = null;

  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, EXPECTED_TOOLS);
    console.log(`STEP 2 tools/list: count=${names.length}`);

    const search = await client.callTool({
      name: 'search_restaurants',
      arguments: { limit: 5 },
    });
    assert.notEqual(search.isError, true);
    const restaurantId = search.structuredContent.restaurants[0].id;
    console.log(`STEP 3 search_restaurants: restaurantId=${restaurantId}`);

    const menu = await client.callTool({ name: 'get_menu', arguments: { restaurantId } });
    assert.notEqual(menu.isError, true);
    const safeDish = menu.structuredContent.dishes.find((d) => d.safe);
    assert.ok(safeDish, 'Expected at least one safe dish');
    console.log(`STEP 4 get_menu: dishId=${safeDish.id}`);

    const add = await client.callTool({
      name: 'add_to_cart',
      arguments: { dishId: safeDish.id, quantity: 1 },
    });
    assert.notEqual(add.isError, true);
    console.log(`STEP 5 add_to_cart: total=${add.structuredContent.totalAmount}`);

    const cart = await client.callTool({ name: 'view_cart', arguments: {} });
    assert.notEqual(cart.isError, true);
    assert.equal(cart.structuredContent.items.length, 1);
    console.log(`STEP 6 view_cart: lines=${cart.structuredContent.items.length}`);

    const preview = await client.callTool({ name: 'preview_order', arguments: {} });
    assert.notEqual(preview.isError, true);
    const confirmationId = preview.structuredContent.confirmationId;
    console.log(`STEP 7 preview_order: total=${preview.structuredContent.totalAmount}`);

    const placed = await client.callTool({
      name: 'place_order',
      arguments: { confirmationId },
    });
    assert.notEqual(placed.isError, true, `place_order failed: ${JSON.stringify(placed.content)}`);
    createdOrderId = placed.structuredContent.id;
    console.log(`STEP 8 place_order: status=${placed.structuredContent.status}`);

    const tracked = await client.callTool({
      name: 'track_order',
      arguments: { orderId: createdOrderId },
    });
    assert.notEqual(tracked.isError, true);
    console.log(`STEP 9 track_order: status=${tracked.structuredContent.status}`);

    const cancelled = await client.callTool({
      name: 'cancel_order',
      arguments: { orderId: createdOrderId, reason: 'MCP smoke test cleanup' },
    });
    assert.notEqual(cancelled.isError, true);
    assert.equal(cancelled.structuredContent.status, 'CANCELLED');
    console.log(`STEP 10 cancel_order: status=${cancelled.structuredContent.status}`);

    console.log('MCP_SMOKE=PASSED');
  } finally {
    await client.close();

    // Optional DB cleanup when DATABASE_URL is available locally (never prints secrets).
    if (process.env.DATABASE_URL) {
      const crypto = await import('node:crypto');
      const require = createRequire(import.meta.url);
      const { PrismaClient } = require('@prisma/client');
      const prisma = new PrismaClient();
      try {
        const authRow = await prisma.authToken.findUnique({
          where: { tokenHash: hashToken(crypto, token) },
          select: { userId: true, user: { select: { email: true, isEval: true } } },
        });
        if (
          authRow &&
          authRow.user.isEval &&
          authRow.user.email.startsWith('eval_') &&
          authRow.user.email.endsWith('@eval.twiggy.local')
        ) {
          const deleted = await prisma.user.deleteMany({
            where: { id: authRow.userId, email: authRow.user.email, isEval: true },
          });
          console.log(`CLEANUP deletedEvalUsers=${deleted.count}`);
        }
      } finally {
        await prisma.$disconnect();
      }
    } else {
      console.log(
        'CLEANUP note: order cancelled via MCP. Provide DATABASE_URL to also delete the eval user row.',
      );
    }
  }
}

main().catch((err) => {
  console.error('MCP smoke test failed:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
