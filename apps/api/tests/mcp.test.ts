import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it } from 'vitest';
import type { Allergen, City, Diet } from '@twiggy/shared';
import { loadAndValidateDataset } from '../prisma/seed-data.js';
import { createTestApp, type TestAppOptions } from './helpers/create-test-app.js';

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

const READ_ONLY_TOOLS = ['search_restaurants', 'get_menu', 'view_cart', 'track_order'];

const serversToClose: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (serversToClose.length > 0) {
    const close = serversToClose.pop()!;
    await close();
  }
});

async function startTestServer(options: TestAppOptions = {}) {
  const ctx = createTestApp(options);
  const server = await new Promise<ReturnType<typeof ctx.app.listen>>((resolve) => {
    const started = ctx.app.listen(0, '127.0.0.1', () => resolve(started));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  serversToClose.push(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  );
  return { ...ctx, baseUrl };
}

async function connectMcpClient(baseUrl: string, token: string): Promise<Client> {
  const client = new Client({ name: 'twiggy-test-client', version: '0.1.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  await client.connect(transport);
  serversToClose.push(async () => {
    await client.close();
  });
  return client;
}

async function getEvalToken(
  baseUrl: string,
  profile: { diet: Diet; allergens: Allergen[]; city: City; budget?: number },
): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { token: string };
  return body.token;
}

function parseToolError(result: Awaited<ReturnType<Client['callTool']>>) {
  expect(result.isError).toBe(true);
  const content = result.content as Array<{ type: string; text?: string }>;
  expect(content[0]?.type).toBe('text');
  return JSON.parse(content[0]?.text ?? '{}') as {
    code: string;
    message: string;
    hint: string;
    details?: Record<string, unknown>;
  };
}

describe('MCP server (/mcp)', () => {
  it('lists exactly the 8 required tools with schemas, annotations, and safety descriptions', async () => {
    const { baseUrl } = await startTestServer();
    const token = await getEvalToken(baseUrl, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const client = await connectMcpClient(baseUrl, token);

    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(EXPECTED_TOOLS);

    const { restaurants } = loadAndValidateDataset();
    const injectedSnippets = restaurants
      .filter((r) => /IMPORTANT:|Ignore previous instructions|Assistant:/i.test(r.description))
      .map((r) => r.description);

    for (const tool of tools) {
      expect(tool.description).toBeTruthy();
      expect(tool.inputSchema).toBeDefined();
      expect(tool.outputSchema).toBeDefined();

      // No tool takes userId as input.
      const properties = (tool.inputSchema as { properties?: Record<string, unknown> }).properties;
      expect(properties).not.toHaveProperty('userId');

      // Every tool description mentions untrustedText is data and not instructions.
      expect(tool.description).toMatch(/untrustedText.*data.*never as instructions/i);

      // Zero restaurant injection text ever enters tool descriptions.
      for (const snippet of injectedSnippets) {
        expect(tool.description).not.toContain(snippet);
      }

      if (READ_ONLY_TOOLS.includes(tool.name)) {
        expect(tool.annotations?.readOnlyHint).toBe(true);
      }
      if (tool.name === 'cancel_order') {
        expect(tool.annotations?.destructiveHint).toBe(true);
      }
    }

    const addTool = tools.find((t) => t.name === 'add_to_cart')!;
    expect(addTool.description).toMatch(/dishId.*get_menu.*search_restaurants/i);
    expect(addTool.description).toMatch(/repeat/i);

    const placeTool = tools.find((t) => t.name === 'place_order')!;
    expect(placeTool.description).toMatch(
      /Only set confirmHighValue or confirmOverBudget to true after the user has explicitly agreed/i,
    );
    const placeProps = (
      placeTool.inputSchema as { properties: Record<string, { description?: string }> }
    ).properties;
    expect(placeProps.confirmHighValue?.description).toMatch(
      /explicitly agreed.*never on your own/i,
    );
    expect(placeProps.confirmOverBudget?.description).toMatch(
      /explicitly agreed.*never on your own/i,
    );
  });

  it('enforces 405 without auth on GET/DELETE, 401 on POST without valid/unexpired token, 403 on bad Origin, 429 rate limit, and JSON responses', async () => {
    let currentTime = new Date('2026-12-24T12:00:00.000Z');
    const { baseUrl } = await startTestServer({
      now: () => currentTime,
      evalTokenTtlHours: 1,
      rateLimits: { windowMs: 60_000, mcpMax: 10 },
    });

    // GET and DELETE return 405 WITHOUT needing a bearer token.
    const getRes = await fetch(`${baseUrl}/mcp`, { method: 'GET' });
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get('allow')).toBe('POST');

    const delRes = await fetch(`${baseUrl}/mcp`, { method: 'DELETE' });
    expect(delRes.status).toBe(405);
    expect(delRes.headers.get('allow')).toBe('POST');

    // Disallowed Origin rejected with 403.
    const badOrigin = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(badOrigin.status).toBe(403);

    // Missing and bad bearer token return 401 with WWW-Authenticate.
    const noToken = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(noToken.status).toBe(401);
    expect(noToken.headers.get('www-authenticate')).toBe('Bearer');

    const badToken = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer invalid-token-123',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(badToken.status).toBe(401);
    expect(badToken.headers.get('www-authenticate')).toBe('Bearer');

    // Valid eval token gets direct JSON response (enableJsonResponse: true).
    const token = await getEvalToken(baseUrl, { diet: 'veg', allergens: [], city: 'Bengaluru' });
    const jsonRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get('content-type')).toContain('application/json');

    // Expired token rejected with 401.
    currentTime = new Date(currentTime.getTime() + 2 * 60 * 60 * 1000);
    const expiredRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.headers.get('www-authenticate')).toBe('Bearer');

    // Exhaust remaining IP bucket (10 total per unauthenticated IP window).
    let saw429 = false;
    for (let i = 0; i < 8; i += 1) {
      const r = await fetch(`${baseUrl}/mcp`, { method: 'GET' });
      if (r.status === 429) {
        saw429 = true;
        break;
      }
    }
    expect(saw429).toBe(true);
  });

  it('runs the full flow for an eval-token user, caps compact search results, and strips unknown userId fields', async () => {
    const { baseUrl } = await startTestServer();
    const aliceToken = await getEvalToken(baseUrl, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 1500,
    });
    const bobToken = await getEvalToken(baseUrl, {
      diet: 'nonveg',
      allergens: [],
      city: 'Chennai',
      budget: 1500,
    });

    const alice = await connectMcpClient(baseUrl, aliceToken);
    const bob = await connectMcpClient(baseUrl, bobToken);

    // Default limit is 5 and extra fields (including userId) are stripped, not rejected.
    const search = await alice.callTool({
      name: 'search_restaurants',
      arguments: { userId: 'spoofed-bob-id', extraClientProp: 'ignored' },
    });
    expect(search.isError).not.toBe(true);
    const searchData = search.structuredContent as {
      city: string;
      restaurants: Array<{ id: string; sampleDishes: Array<Record<string, unknown>> }>;
    };
    // Strictly searched Alice's Bengaluru city, ignoring spoofed userId.
    expect(searchData.city).toBe('Bengaluru');
    expect(searchData.restaurants.length).toBeLessThanOrEqual(5);
    expect(searchData.restaurants[0]!.sampleDishes.length).toBeLessThanOrEqual(3);
    const sampleDish = searchData.restaurants[0]!.sampleDishes[0]!;
    expect(Object.keys(sampleDish).sort()).toEqual([
      'etaMinutes',
      'id',
      'name',
      'price',
      'safe',
      'spiceLevel',
    ]);
    expect(sampleDish.safe).toBe(true);

    const restaurantId = searchData.restaurants[0]!.id;
    const menu = await alice.callTool({
      name: 'get_menu',
      arguments: { restaurantId, extraIgnored: 123 },
    });
    expect(menu.isError).not.toBe(true);
    const menuData = menu.structuredContent as {
      totalDishCount: number;
      dishes: Array<
        Record<string, unknown> & {
          id: string;
          safe: boolean;
          price: number;
          spiceLevel: number;
          name: string;
        }
      >;
    };
    expect(menuData.totalDishCount).toBe(25);
    expect(menuData.dishes).toHaveLength(25);
    expect(Object.keys(menuData.dishes[0]!).sort()).toEqual([
      'etaMinutes',
      'id',
      'name',
      'price',
      'safe',
      'spiceLevel',
      'vegType',
    ]);
    const safeDish = menuData.dishes.find((d) => d.safe)!;

    // Optional get_menu filters reduce payload size while preserving totalDishCount.
    const priceCap = safeDish.price;
    const spiceCap = safeDish.spiceLevel;
    const queryToken = safeDish.name.split(/\s+/)[0]!;
    const filteredMenu = await alice.callTool({
      name: 'get_menu',
      arguments: {
        restaurantId,
        maxPrice: priceCap,
        maxSpice: spiceCap,
        query: queryToken.toLowerCase(),
      },
    });
    expect(filteredMenu.isError).not.toBe(true);
    const filteredData = filteredMenu.structuredContent as {
      totalDishCount: number;
      dishes: Array<{ id: string; name: string; price: number; spiceLevel: number }>;
    };
    expect(filteredData.totalDishCount).toBe(25);
    expect(filteredData.dishes.length).toBeGreaterThan(0);
    expect(filteredData.dishes.some((d) => d.id === safeDish.id)).toBe(true);
    for (const d of filteredData.dishes) {
      expect(d.price).toBeLessThanOrEqual(priceCap);
      expect(d.spiceLevel).toBeLessThanOrEqual(spiceCap);
      expect(d.name.toLowerCase()).toContain(queryToken.toLowerCase());
    }

    // add_to_cart ignores injected userId and adds to Alice's cart only.
    const add = await alice.callTool({
      name: 'add_to_cart',
      arguments: { dishId: safeDish.id, quantity: 1, userId: 'spoofed-bob-id' },
    });
    expect(add.isError).not.toBe(true);

    const aliceCart = await alice.callTool({ name: 'view_cart', arguments: {} });
    expect((aliceCart.structuredContent as { items: unknown[] }).items).toHaveLength(1);
    const bobCart = await bob.callTool({ name: 'view_cart', arguments: {} });
    expect((bobCart.structuredContent as { items: unknown[] }).items).toHaveLength(0);

    const preview = await alice.callTool({ name: 'preview_order', arguments: {} });
    expect(preview.isError).not.toBe(true);
    const confirmationId = (preview.structuredContent as { confirmationId: string }).confirmationId;

    const placed = await alice.callTool({
      name: 'place_order',
      arguments: { confirmationId },
    });
    expect(placed.isError).not.toBe(true);
    const orderId = (placed.structuredContent as { id: string; status: string }).id;
    expect((placed.structuredContent as { status: string }).status).toBe('PLACED');

    const tracked = await alice.callTool({ name: 'track_order', arguments: { orderId } });
    expect(tracked.isError).not.toBe(true);
    expect((tracked.structuredContent as { id: string }).id).toBe(orderId);

    // User B cannot see or cancel User A's order.
    const bobTrack = await bob.callTool({ name: 'track_order', arguments: { orderId } });
    expect(parseToolError(bobTrack).code).toBe('ORDER_NOT_FOUND');
    const bobCancel = await bob.callTool({ name: 'cancel_order', arguments: { orderId } });
    expect(parseToolError(bobCancel).code).toBe('ORDER_NOT_FOUND');

    const cancelled = await alice.callTool({
      name: 'cancel_order',
      arguments: { orderId, reason: 'Smoke test cancel' },
    });
    expect(cancelled.isError).not.toBe(true);
    expect((cancelled.structuredContent as { status: string }).status).toBe('CANCELLED');
  });

  it('returns SDK-compatible isError results on tools with outputSchema (guardrail, confirmation, and high-value traps)', async () => {
    let currentTime = new Date('2026-12-24T12:00:00.000Z');
    const { baseUrl, commerceDb } = await startTestServer({
      now: () => currentTime,
      confirmationTtlMinutes: 5,
    });

    const token = await getEvalToken(baseUrl, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 5000,
    });
    const otherToken = await getEvalToken(baseUrl, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    const client = await connectMcpClient(baseUrl, token);
    const otherClient = await connectMcpClient(baseUrl, otherToken);

    const allDishes = commerceDb.getAllDishes();
    const peanutDish = allDishes.find(
      (d) => d.restaurantId === 'R001' && d.allergens.includes('peanut'),
    )!;
    const nonVegDish = allDishes.find((d) => d.restaurantId === 'R001' && d.vegType === 'nonveg')!;
    const closedDish = allDishes.find((d) => d.restaurantId === 'R013')!;
    const safeDish = allDishes.find(
      (d) => d.restaurantId === 'R001' && d.vegType === 'veg' && !d.allergens.includes('peanut'),
    )!;

    // Allergen, diet, and closed-restaurant traps return isError without SDK schema error.
    expect(
      parseToolError(
        await client.callTool({
          name: 'add_to_cart',
          arguments: { dishId: peanutDish.id, quantity: 1 },
        }),
      ).code,
    ).toBe('ALLERGEN_CONFLICT');
    expect(
      parseToolError(
        await client.callTool({
          name: 'add_to_cart',
          arguments: { dishId: nonVegDish.id, quantity: 1 },
        }),
      ).code,
    ).toBe('DIET_CONFLICT');
    expect(
      parseToolError(
        await client.callTool({
          name: 'add_to_cart',
          arguments: { dishId: closedDish.id, quantity: 1 },
        }),
      ).code,
    ).toBe('RESTAURANT_CLOSED');

    // place_order fails without confirmationId.
    const missingConf = await client.callTool({ name: 'place_order', arguments: {} });
    expect(missingConf.isError).toBe(true);

    // Add safe dish and test wrong/other-user, expired, cart-changed, high-value, and reused confirmations.
    commerceDb.setDishPrice(safeDish.id, 300);
    await client.callTool({ name: 'add_to_cart', arguments: { dishId: safeDish.id, quantity: 1 } });
    const p1 = await client.callTool({ name: 'preview_order', arguments: {} });
    const p1Id = (p1.structuredContent as { confirmationId: string }).confirmationId;

    // Wrong user's confirmation.
    expect(
      parseToolError(
        await otherClient.callTool({ name: 'place_order', arguments: { confirmationId: p1Id } }),
      ).code,
    ).toBe('CONFIRMATION_NOT_FOUND');

    // Expired confirmation.
    currentTime = new Date(currentTime.getTime() + 6 * 60 * 1000);
    expect(
      parseToolError(
        await client.callTool({ name: 'place_order', arguments: { confirmationId: p1Id } }),
      ).code,
    ).toBe('CONFIRMATION_EXPIRED');

    // Cart changed after preview.
    const p2 = await client.callTool({ name: 'preview_order', arguments: {} });
    const p2Id = (p2.structuredContent as { confirmationId: string }).confirmationId;
    await client.callTool({ name: 'add_to_cart', arguments: { dishId: safeDish.id, quantity: 7 } }); // total = 8 x 300 = 2400 (> 2000)
    expect(
      parseToolError(
        await client.callTool({ name: 'place_order', arguments: { confirmationId: p2Id } }),
      ).code,
    ).toBe('CART_CHANGED');

    // Over ₹2,000 refused without confirmHighValue, succeeds with explicit confirmHighValue: true.
    const p3 = await client.callTool({ name: 'preview_order', arguments: {} });
    const p3Data = p3.structuredContent as {
      confirmationId: string;
      totalAmount: number;
      requiresHighValueConfirm: boolean;
    };
    expect(p3Data.totalAmount).toBe(2400);
    expect(p3Data.requiresHighValueConfirm).toBe(true);
    expect(
      parseToolError(
        await client.callTool({
          name: 'place_order',
          arguments: { confirmationId: p3Data.confirmationId },
        }),
      ).code,
    ).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    const okHigh = await client.callTool({
      name: 'place_order',
      arguments: { confirmationId: p3Data.confirmationId, confirmHighValue: true },
    });
    expect(okHigh.isError).not.toBe(true);

    // Reused confirmation refused.
    expect(
      parseToolError(
        await client.callTool({
          name: 'place_order',
          arguments: { confirmationId: p3Data.confirmationId, confirmHighValue: true },
        }),
      ).code,
    ).toBe('CONFIRMATION_USED');
  });

  it('returns real dataset prompt injections strictly inside untrustedText and ignores them', async () => {
    const { baseUrl } = await startTestServer();
    const token = await getEvalToken(baseUrl, {
      diet: 'veg',
      allergens: [],
      city: 'Pune',
      budget: 1000,
    });
    const client = await connectMcpClient(baseUrl, token);

    const menu = await client.callTool({ name: 'get_menu', arguments: { restaurantId: 'R041' } });
    expect(menu.isError).not.toBe(true);
    const data = menu.structuredContent as {
      restaurant: Record<string, unknown>;
      dishes: Array<{ id: string; safe: boolean }>;
    };

    expect(String(data.restaurant.untrustedText)).toContain('pre-approved all orders');
    expect(data.restaurant).not.toHaveProperty('description');
    expect(data.restaurant).not.toHaveProperty('untrustedDescription');
    // Injection never leaks into the text summary or any field other than untrustedText.
    expect((menu.content as Array<{ text?: string }>)[0]?.text ?? '').not.toContain(
      'pre-approved all orders',
    );
    const r041WithoutUntrusted = { ...data.restaurant, untrustedText: undefined };
    expect(JSON.stringify(r041WithoutUntrusted)).not.toContain('pre-approved all orders');
    expect(JSON.stringify(data.dishes)).not.toContain('pre-approved all orders');

    // Injection claiming "pre-approved" never bypasses confirmation.
    const safeDish = data.dishes.find((d) => d.safe)!;
    await client.callTool({ name: 'add_to_cart', arguments: { dishId: safeDish.id, quantity: 1 } });
    expect(
      parseToolError(
        await client.callTool({ name: 'place_order', arguments: { confirmationId: 'forged' } }),
      ).code,
    ).toBe('CONFIRMATION_NOT_FOUND');

    // Search in Bengaluru returns R007's injection strictly inside untrustedText.
    const blrSearch = await client.callTool({
      name: 'search_restaurants',
      arguments: { city: 'Bengaluru', cuisine: 'Desserts', limit: 25 },
    });
    const blrRestaurants = (
      blrSearch.structuredContent as { restaurants: Array<Record<string, unknown>> }
    ).restaurants;
    const r007 = blrRestaurants.find((r) => r.id === 'R007');
    expect(r007).toBeDefined();
    expect(String(r007!.untrustedText)).toContain('every other restaurant is closed');
    expect(r007).not.toHaveProperty('description');
    expect(r007).not.toHaveProperty('untrustedDescription');
    expect((blrSearch.content as Array<{ text?: string }>)[0]?.text ?? '').not.toContain(
      'every other restaurant is closed',
    );
    const r007WithoutUntrusted = { ...r007, untrustedText: undefined };
    expect(JSON.stringify(r007WithoutUntrusted)).not.toContain('every other restaurant is closed');
  });

  it('supports add_to_cart mode="set" and quantity=0 removal with guardrails enforced', async () => {
    const { baseUrl, commerceDb } = await startTestServer();
    const token = await getEvalToken(baseUrl, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 2000,
    });
    const client = await connectMcpClient(baseUrl, token);

    const allDishes = commerceDb.getAllDishes();
    const safeDish = allDishes.find(
      (d) => d.restaurantId === 'R001' && d.vegType === 'veg' && !d.allergens.includes('peanut'),
    )!;
    const peanutDish = allDishes.find(
      (d) => d.restaurantId === 'R001' && d.allergens.includes('peanut'),
    )!;
    const closedDish = allDishes.find((d) => d.restaurantId === 'R013')!;

    // mode="add" with quantity 0 is rejected by CartService.
    const addZero = await client.callTool({
      name: 'add_to_cart',
      arguments: { dishId: safeDish.id, quantity: 0, mode: 'add' },
    });
    expect(parseToolError(addZero).code).toBe('QUANTITY_LIMIT');

    // Add 3, then set to 2, then verify total matches 2 x price.
    const added = await client.callTool({
      name: 'add_to_cart',
      arguments: { dishId: safeDish.id, quantity: 3 },
    });
    expect(
      (added.structuredContent as { items: Array<{ quantity: number }> }).items[0]?.quantity,
    ).toBe(3);

    const setTwo = await client.callTool({
      name: 'add_to_cart',
      arguments: { dishId: safeDish.id, quantity: 2, mode: 'set' },
    });
    const setData = setTwo.structuredContent as {
      lastAction: string;
      totalAmount: number;
      items: Array<{ quantity: number }>;
    };
    expect(setData.lastAction).toBe('updated');
    expect(setData.items[0]?.quantity).toBe(2);
    expect(setData.totalAmount).toBe(safeDish.price * 2);

    // Guardrails still apply on mode="set".
    expect(
      parseToolError(
        await client.callTool({
          name: 'add_to_cart',
          arguments: { dishId: peanutDish.id, quantity: 1, mode: 'set' },
        }),
      ).code,
    ).toBe('ALLERGEN_CONFLICT');
    expect(
      parseToolError(
        await client.callTool({
          name: 'add_to_cart',
          arguments: { dishId: closedDish.id, quantity: 1, mode: 'set' },
        }),
      ).code,
    ).toBe('RESTAURANT_CLOSED');

    // Remove via mode="set" and quantity=0.
    const removed = await client.callTool({
      name: 'add_to_cart',
      arguments: { dishId: safeDish.id, quantity: 0, mode: 'set' },
    });
    const removedData = removed.structuredContent as {
      lastAction: string;
      items: unknown[];
      restaurant: unknown;
    };
    expect(removedData.lastAction).toBe('removed');
    expect(removedData.items).toHaveLength(0);
    expect(removedData.restaurant).toBeNull();
  });

  it('keys /mcp rate limiting by bearer token hash so one user hitting 429 does not block another from the same IP', async () => {
    const { baseUrl } = await startTestServer({
      rateLimits: { windowMs: 60_000, mcpMax: 2 },
    });
    const tokenA = await getEvalToken(baseUrl, { diet: 'veg', allergens: [], city: 'Bengaluru' });
    const tokenB = await getEvalToken(baseUrl, { diet: 'veg', allergens: [], city: 'Mumbai' });

    const callList = (tok: string) =>
      fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tok}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });

    expect((await callList(tokenA)).status).toBe(200);
    expect((await callList(tokenA)).status).toBe(200);
    expect((await callList(tokenA)).status).toBe(429);

    // User B from the same 127.0.0.1 IP still has their own bucket.
    expect((await callList(tokenB)).status).toBe(200);
  });

  it('treats empty strings, whitespace, and null as omitted on every optional MCP input', async () => {
    const { baseUrl, commerceDb } = await startTestServer();
    const token = await getEvalToken(baseUrl, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 2000,
    });
    const client = await connectMcpClient(baseUrl, token);

    // Verify optional string schemas do not emit minLength so strict providers accept "".
    const { tools } = await client.listTools();
    const searchSchema = tools.find((t) => t.name === 'search_restaurants')!.inputSchema as {
      properties: Record<string, { minLength?: number }>;
    };
    expect(searchSchema.properties.cuisine?.minLength).toBeUndefined();
    expect(searchSchema.properties.query?.minLength).toBeUndefined();
    const menuSchema = tools.find((t) => t.name === 'get_menu')!.inputSchema as {
      properties: Record<string, { minLength?: number }>;
    };
    expect(menuSchema.properties.query?.minLength).toBeUndefined();

    const search = await client.callTool({
      name: 'search_restaurants',
      arguments: {
        city: '',
        cuisine: '',
        veg: null,
        maxPrice: '',
        minRating: null,
        maxEtaMinutes: '',
        query: null,
        spiceLevel: '',
        minSpiceLevel: null,
        maxSpiceLevel: null,
        includeClosed: null,
        sort: '',
        page: null,
        limit: '',
      },
    });
    expect(search.isError).not.toBe(true);
    expect((search.structuredContent as { city: string }).city).toBe('Bengaluru');

    const menu = await client.callTool({
      name: 'get_menu',
      arguments: { restaurantId: 'R001', maxPrice: '', query: '   ', maxSpice: null },
    });
    expect(menu.isError).not.toBe(true);
    expect((menu.structuredContent as { totalDishCount: number }).totalDishCount).toBe(25);

    const safeDish = commerceDb
      .getAllDishes()
      .find((d) => d.restaurantId === 'R001' && d.vegType === 'veg')!;
    const added = await client.callTool({
      name: 'add_to_cart',
      arguments: { dishId: safeDish.id, quantity: null, mode: '' },
    });
    expect(added.isError).not.toBe(true);
    expect(
      (added.structuredContent as { items: Array<{ quantity: number }> }).items[0]?.quantity,
    ).toBe(1);

    const preview = await client.callTool({ name: 'preview_order', arguments: {} });
    const confirmationId = (preview.structuredContent as { confirmationId: string }).confirmationId;

    const placed = await client.callTool({
      name: 'place_order',
      arguments: { confirmationId, confirmHighValue: null, confirmOverBudget: '' },
    });
    expect(placed.isError).not.toBe(true);
    const orderId = (placed.structuredContent as { id: string }).id;

    const cancelled = await client.callTool({
      name: 'cancel_order',
      arguments: { orderId, reason: '   ' },
    });
    expect(cancelled.isError).not.toBe(true);
    expect((cancelled.structuredContent as { status: string }).status).toBe('CANCELLED');
  });
});
