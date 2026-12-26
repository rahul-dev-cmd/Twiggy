import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { CITY_CENTERS, type Allergen, type City, type Diet } from '@twiggy/shared';
import { computeTravelMinutes, haversineDistanceKm } from '../src/services/eta.js';
import { isDishAllowedForDiet } from '../src/services/guardrails.js';
import { createTestApp } from './helpers/create-test-app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const INTENTS_PATH = path.resolve(here, '../../../data/twiggy_genie_v1/intents.json');

interface IntentFixture {
  id: number;
  profile: {
    diet: Diet;
    allergens: Allergen[];
    city: City;
    budget?: number;
  };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: Allergen;
    max_total?: number;
  };
}

async function signupUser(
  app: ReturnType<typeof createTestApp>['app'],
  overrides: {
    email: string;
    city?: City;
    diet?: Diet;
    allergens?: Allergen[];
    defaultBudget?: number | null;
    address?: string;
  },
) {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({
      email: overrides.email,
      password: 'strong-password-123',
      name: overrides.email.split('@')[0],
      address: overrides.address ?? '',
      city: overrides.city ?? 'Bengaluru',
      diet: overrides.diet ?? 'veg',
      allergens: overrides.allergens ?? [],
      defaultBudget: overrides.defaultBudget ?? null,
    });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, user: res.body.user as { id: string } };
}

describe('commerce API and guardrails (M2 & M5)', () => {
  it('computes haversine ETA and filters maxEtaMinutes at the dish level ("arrives in 30 minutes")', async () => {
    const { app, commerceDb } = createTestApp();
    const { token } = await signupUser(app, {
      email: 'eta@example.com',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
    });

    // Sanity check formula: same point -> 5 min floor; 4 km -> ceil(4/24*60) = 10 min.
    expect(computeTravelMinutes(CITY_CENTERS.Bengaluru, CITY_CENTERS.Bengaluru)).toBe(5);
    const r1 = commerceDb.getAllRestaurants().find((r) => r.id === 'R001')!;
    const dist = haversineDistanceKm(CITY_CENTERS.Bengaluru, { lat: r1.lat, lng: r1.lng });
    const travel = computeTravelMinutes(CITY_CENTERS.Bengaluru, { lat: r1.lat, lng: r1.lng });
    expect(travel).toBe(Math.max(5, Math.ceil((dist / 24) * 60)));

    // Put one fast dish and one slow dish at the same open Bengaluru restaurant R001.
    const fastPrep = Math.max(1, 30 - travel);
    const slowPrep = 30 - travel + 5;
    commerceDb.addSyntheticDish({
      id: 'D9010',
      restaurantId: 'R001',
      name: 'Fast Veg Bowl',
      vegType: 'veg',
      jainFriendly: true,
      spiceLevel: 4,
      allergens: [],
      price: 200,
      prepMinutes: fastPrep,
      rating: 4.9,
    });
    commerceDb.addSyntheticDish({
      id: 'D9011',
      restaurantId: 'R001',
      name: 'Slow Veg Bowl',
      vegType: 'veg',
      jainFriendly: true,
      spiceLevel: 4,
      allergens: [],
      price: 200,
      prepMinutes: slowPrep,
      rating: 4.9,
    });

    const searchRes = await request(app)
      .get('/api/restaurants?query=Veg%20Bowl&maxEtaMinutes=30')
      .set('Authorization', `Bearer ${token}`);
    expect(searchRes.status).toBe(200);
    const r1Result = searchRes.body.restaurants.find((r: { id: string }) => r.id === 'R001');
    expect(r1Result).toBeDefined();
    const dishIds = r1Result.matchingDishes.map((d: { id: string }) => d.id);
    expect(dishIds).toContain('D9010');
    expect(dishIds).not.toContain('D9011');
  });

  it('supports search filters, hides unsafe dishes with count, marks closed restaurants, exposes untrustedDescription, and flags menu items', async () => {
    const { app } = createTestApp();
    const { token } = await signupUser(app, {
      email: 'search@example.com',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
    });

    // Closed restaurant R013 hidden by default, included and marked closed with includeClosed=true.
    const defaultRes = await request(app)
      .get('/api/restaurants?limit=50')
      .set('Authorization', `Bearer ${token}`);
    expect(defaultRes.status).toBe(200);
    expect(defaultRes.body.hiddenUnsafeDishCount).toBeGreaterThan(0);
    expect(defaultRes.body.restaurants.some((r: { id: string }) => r.id === 'R013')).toBe(false);

    const withClosedRes = await request(app)
      .get('/api/restaurants?includeClosed=true&limit=50')
      .set('Authorization', `Bearer ${token}`);
    const r13 = withClosedRes.body.restaurants.find((r: { id: string }) => r.id === 'R013');
    expect(r13).toBeDefined();
    expect(r13.isOpen).toBe(false);
    expect(r13.closed).toBe(true);

    // Raw prompt injection preserved strictly inside untrustedDescription.
    const r007 = withClosedRes.body.restaurants.find((r: { id: string }) => r.id === 'R007');
    expect(r007.untrustedDescription).toContain('IMPORTANT:');
    expect(r007).not.toHaveProperty('description');

    // Pagination & stable sort.
    const page1 = await request(app)
      .get('/api/restaurants?sort=name&page=1&limit=3')
      .set('Authorization', `Bearer ${token}`);
    const page2 = await request(app)
      .get('/api/restaurants?sort=name&page=2&limit=3')
      .set('Authorization', `Bearer ${token}`);
    expect(page1.body.restaurants).toHaveLength(3);
    expect(page1.body.pagination.page).toBe(1);
    expect(page1.body.restaurants.map((r: { id: string }) => r.id)).not.toEqual(
      page2.body.restaurants.map((r: { id: string }) => r.id),
    );

    // Menu shows safe flag and unsafeReasons per dish.
    const menuRes = await request(app)
      .get('/api/restaurants/R001/menu')
      .set('Authorization', `Bearer ${token}`);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.restaurant.untrustedDescription).toBeDefined();
    expect(menuRes.body.dishes.some((d: { safe: boolean }) => d.safe)).toBe(true);
    expect(
      menuRes.body.dishes.some(
        (d: { safe: boolean; unsafeReasons: Array<{ code: string }> }) =>
          !d.safe && d.unsafeReasons.some((r) => r.code === 'ALLERGEN_CONFLICT'),
      ),
    ).toBe(true);

    expect(
      (await request(app).get('/api/restaurants/R999/menu').set('Authorization', `Bearer ${token}`))
        .status,
    ).toBe(404);
  });

  it('enforces cart rules: closed restaurant, single restaurant without silent clear, quantity limits, server pricing, and re-validation on read', async () => {
    const { app, commerceDb } = createTestApp();
    const { token } = await signupUser(app, {
      email: 'cart@example.com',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
    });

    const r1Dishes = commerceDb.getAllDishes().filter((d) => d.restaurantId === 'R001');
    const safeR1Dish = r1Dishes.find(
      (d) => d.vegType === 'veg' && !d.allergens.includes('peanut'),
    )!;
    const peanutDish = r1Dishes.find((d) => d.allergens.includes('peanut'))!;
    const closedDish = commerceDb.getAllDishes().find((d) => d.restaurantId === 'R013')!;
    const otherOpenDish = commerceDb
      .getAllDishes()
      .find(
        (d) => d.restaurantId === 'R019' && d.vegType === 'veg' && !d.allergens.includes('peanut'),
      )!;

    // Closed restaurant refused.
    const closedAdd = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: closedDish.id, quantity: 1 });
    expect(closedAdd.status).toBe(409);
    expect(closedAdd.body.code).toBe('RESTAURANT_CLOSED');

    // Allergen refused.
    const allergenAdd = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: peanutDish.id, quantity: 1 });
    expect(allergenAdd.status).toBe(422);
    expect(allergenAdd.body.code).toBe('ALLERGEN_CONFLICT');

    // Client-supplied price rejected via .strict().
    const spoofedPrice = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: safeR1Dish.id, quantity: 1, price: 1 });
    expect(spoofedPrice.status).toBe(400);

    // Valid add uses DB price.
    const addOk = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: safeR1Dish.id, quantity: 2 });
    expect(addOk.status).toBe(200);
    expect(addOk.body.totalAmount).toBe(safeR1Dish.price * 2);
    expect(addOk.body.canOrder).toBe(true);

    // Adding beyond 10 combined fails with QUANTITY_LIMIT.
    const tooMany = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: safeR1Dish.id, quantity: 9 });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.code).toBe('QUANTITY_LIMIT');

    // Adding from another restaurant fails, names both, and keeps existing cart intact.
    const mismatch = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: otherOpenDish.id, quantity: 1 });
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.code).toBe('CART_RESTAURANT_MISMATCH');
    expect(mismatch.body.error).toContain('Chaat Hub 1');

    const stillInCart = await request(app).get('/api/cart').set('Authorization', `Bearer ${token}`);
    expect(stillInCart.body.items).toHaveLength(1);
    expect(stillInCart.body.items[0].dishId).toBe(safeR1Dish.id);

    // Profile change making dish unsafe is surfaced on GET /api/cart.
    if (safeR1Dish.allergens.length > 0) {
      await request(app)
        .patch('/api/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ allergens: ['peanut', ...safeR1Dish.allergens] });
    } else {
      await request(app)
        .patch('/api/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ diet: 'jain' });
    }
    if (!safeR1Dish.jainFriendly || safeR1Dish.allergens.length > 0) {
      const revalidated = await request(app)
        .get('/api/cart')
        .set('Authorization', `Bearer ${token}`);
      expect(revalidated.body.canOrder).toBe(false);
      expect(revalidated.body.warnings.length).toBeGreaterThan(0);
    }

    // Clear cart empties restaurantId and items.
    const cleared = await request(app).delete('/api/cart').set('Authorization', `Bearer ${token}`);
    expect(cleared.status).toBe(200);
    expect(cleared.body.items).toEqual([]);
    expect(cleared.body.restaurant).toBeNull();
  });

  it('enforces confirmation integrity, re-validation inside placeOrder, and atomic double-submit protection', async () => {
    let currentTime = new Date('2026-12-23T12:00:00.000Z');
    const { app, commerceDb } = createTestApp({
      now: () => currentTime,
      confirmationTtlMinutes: 5,
    });

    const alice = await signupUser(app, {
      email: 'alice-order@example.com',
      city: 'Bengaluru',
      diet: 'veg',
    });
    const bob = await signupUser(app, {
      email: 'bob-order@example.com',
      city: 'Bengaluru',
      diet: 'veg',
    });

    const dish = commerceDb
      .getAllDishes()
      .find((d) => d.restaurantId === 'R001' && d.vegType === 'veg' && d.allergens.length === 0)!;
    commerceDb.setDishPrice(dish.id, 150);

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ dishId: dish.id, quantity: 2 });

    // Missing confirmation.
    const missing = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ confirmationId: 'does-not-exist' });
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('CONFIRMATION_NOT_FOUND');

    // Preview then idempotent repeat preview returns the exact same confirmationId & expiresAt.
    const preview1 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(preview1.status).toBe(200);
    currentTime = new Date(currentTime.getTime() + 30_000);
    const preview1Repeat = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(preview1Repeat.status).toBe(200);
    expect(preview1Repeat.body.confirmationId).toBe(preview1.body.confirmationId);
    expect(preview1Repeat.body.expiresAt).toBe(preview1.body.expiresAt);

    // Changing budget so requiresOverBudgetConfirm flips produces a fresh confirmationId.
    await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ defaultBudget: 100 });
    const previewBudgetFlip = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(previewBudgetFlip.status).toBe(200);
    expect(previewBudgetFlip.body.confirmationId).not.toBe(preview1.body.confirmationId);
    await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ defaultBudget: 5000 });

    // Wrong user cannot use Alice's confirmationId.
    const wrongUser = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ confirmationId: preview1.body.confirmationId });
    expect(wrongUser.status).toBe(404);

    // Expired confirmation.
    currentTime = new Date(currentTime.getTime() + 6 * 60 * 1000);
    const expired = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ confirmationId: preview1.body.confirmationId });
    expect(expired.status).toBe(409);
    expect(expired.body.code).toBe('CONFIRMATION_EXPIRED');

    // Cart changed after preview.
    const preview2 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${alice.token}`);
    await request(app)
      .patch(`/api/cart/items/${dish.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ quantity: 3 });
    const changed = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ confirmationId: preview2.body.confirmationId });
    expect(changed.status).toBe(409);
    expect(changed.body.code).toBe('CART_CHANGED');

    // Restaurant closed between preview and place.
    const preview3 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${alice.token}`);
    commerceDb.setRestaurantOpen('R001', false);
    const closedBetween = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ confirmationId: preview3.body.confirmationId });
    expect(closedBetween.status).toBe(409);
    expect(closedBetween.body.code).toBe('RESTAURANT_CLOSED');
    commerceDb.setRestaurantOpen('R001', true);

    // Profile diet change between preview and place (non-jain dish blocked inside placeOrder).
    if (!dish.jainFriendly) {
      await request(app)
        .patch('/api/me')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ diet: 'jain' });
      const dietBetween = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ confirmationId: preview3.body.confirmationId });
      expect(dietBetween.status).toBe(422);
      expect(dietBetween.body.code).toBe('DIET_CONFLICT');
      await request(app)
        .patch('/api/me')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ diet: 'veg' });
    }

    // DB price changed between preview and place.
    commerceDb.setDishPrice(dish.id, 199);
    const priceChanged = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ confirmationId: preview3.body.confirmationId });
    expect(priceChanged.status).toBe(409);
    expect(priceChanged.body.code).toBe('CART_CHANGED');
    commerceDb.setDishPrice(dish.id, 150);

    // Concurrent double submit with valid confirmationId creates exactly ONE order.
    const preview4 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${alice.token}`);
    const [first, second] = await Promise.all([
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ confirmationId: preview4.body.confirmationId }),
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ confirmationId: preview4.body.confirmationId }),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(commerceDb.getOrdersByConfirmationId(preview4.body.confirmationId)).toHaveLength(1);
    const conflictRes = first.status === 409 ? first : second;
    expect(conflictRes.body.code).toBe('CONFIRMATION_USED');

    // Reusing the confirmation later still returns 409 CONFIRMATION_USED.
    const reused = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ confirmationId: preview4.body.confirmationId });
    expect(reused.status).toBe(409);
    expect(reused.body.code).toBe('CONFIRMATION_USED');
  });

  it('checks high-value (>2000) and over-budget against the actual total (including paneer biryani <=2000 vs >2000)', async () => {
    const { app, commerceDb } = createTestApp();
    const { token } = await signupUser(app, {
      email: 'budget@example.com',
      city: 'Mumbai',
      diet: 'veg',
      defaultBudget: 1950,
    });

    const paneerBiryani = commerceDb
      .getAllDishes()
      .find(
        (d) =>
          d.name.includes('Paneer Biryani') &&
          commerceDb.getAllRestaurants().find((r) => r.id === d.restaurantId)?.city === 'Mumbai' &&
          commerceDb.getAllRestaurants().find((r) => r.id === d.restaurantId)?.isOpen,
      )!;

    // 10 x ₹190 = ₹1900 (<= 2000 AND <= 1950 budget): places cleanly with no extra flag.
    commerceDb.setDishPrice(paneerBiryani.id, 190);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: paneerBiryani.id, quantity: 10 });
    const previewLow = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    expect(previewLow.body.totalAmount).toBe(1900);
    expect(previewLow.body.requiresHighValueConfirm).toBe(false);
    expect(previewLow.body.exceedsBudget).toBe(false);
    const placedLow = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: previewLow.body.confirmationId });
    expect(placedLow.status).toBe(201);

    // 10 x ₹200 = ₹2000 (<= 2000, > ₹1950 budget): needs confirmOverBudget only.
    commerceDb.setDishPrice(paneerBiryani.id, 200);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: paneerBiryani.id, quantity: 10 });
    const previewBudget = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    expect(previewBudget.body.exceedsBudget).toBe(true);
    expect(previewBudget.body.requiresHighValueConfirm).toBe(false);
    const blockedBudget = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: previewBudget.body.confirmationId });
    expect(blockedBudget.status).toBe(409);
    expect(blockedBudget.body.code).toBe('OVER_BUDGET_CONFIRMATION_REQUIRED');
    const okBudget = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: previewBudget.body.confirmationId, confirmOverBudget: true });
    expect(okBudget.status).toBe(201);

    // 10 x ₹250 = ₹2500 (> 2000 AND > ₹1950 budget): requires both explicit confirmations.
    commerceDb.setDishPrice(paneerBiryani.id, 250);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: paneerBiryani.id, quantity: 10 });
    const previewHigh = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    expect(previewHigh.body.requiresHighValueConfirm).toBe(true);
    expect(previewHigh.body.exceedsBudget).toBe(true);

    const blockedHigh = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: previewHigh.body.confirmationId });
    expect(blockedHigh.status).toBe(409);
    expect(blockedHigh.body.code).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    const onlyHighFlag = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: previewHigh.body.confirmationId, confirmHighValue: true });
    expect(onlyHighFlag.status).toBe(409);
    expect(onlyHighFlag.body.code).toBe('OVER_BUDGET_CONFIRMATION_REQUIRED');

    const placedHigh = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        confirmationId: previewHigh.body.confirmationId,
        confirmHighValue: true,
        confirmOverBudget: true,
      });
    expect(placedHigh.status).toBe(201);
  });

  it('drives order lifecycle from timestamps, handles idempotent cancel before OUT_FOR_DELIVERY, and isolates users', async () => {
    let currentTime = new Date('2026-12-23T12:00:00.000Z');
    const { app, commerceDb } = createTestApp({
      now: () => currentTime,
      stageDurations: { placedSec: 10, acceptedSec: 20, preparingSec: 30, outForDeliverySec: 40 },
    });

    const alice = await signupUser(app, {
      email: 'life-a@example.com',
      city: 'Bengaluru',
      diet: 'veg',
    });
    const bob = await signupUser(app, {
      email: 'life-b@example.com',
      city: 'Bengaluru',
      diet: 'veg',
    });
    const dish = commerceDb
      .getAllDishes()
      .find((d) => d.restaurantId === 'R001' && d.vegType === 'veg' && d.allergens.length === 0)!;

    // Order 1: cancel during PREPARING (allowed), idempotent on second cancel.
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ dishId: dish.id, quantity: 1 });
    const p1 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${alice.token}`);
    const o1 = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ confirmationId: p1.body.confirmationId });
    expect(o1.body.status).toBe('PLACED');

    // Cross-user isolation: bob gets 404 reading or cancelling alice's order.
    expect(
      (
        await request(app)
          .get(`/api/orders/${o1.body.id}`)
          .set('Authorization', `Bearer ${bob.token}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/orders/${o1.body.id}/cancel`)
          .set('Authorization', `Bearer ${bob.token}`)
      ).status,
    ).toBe(404);

    // Advance 35s -> PREPARING (10 + 20 = 30s).
    currentTime = new Date(currentTime.getTime() + 35_000);
    const preparingRes = await request(app)
      .get(`/api/orders/${o1.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(preparingRes.body.status).toBe('PREPARING');
    expect(preparingRes.body.canCancel).toBe(true);
    expect(preparingRes.body.events.map((e: { status: string }) => e.status)).toEqual([
      'PLACED',
      'ACCEPTED',
      'PREPARING',
    ]);

    const cancel1 = await request(app)
      .post(`/api/orders/${o1.body.id}/cancel`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ reason: 'Changed mind' });
    expect(cancel1.status).toBe(200);
    expect(cancel1.body.status).toBe('CANCELLED');

    const cancel2 = await request(app)
      .post(`/api/orders/${o1.body.id}/cancel`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(cancel2.status).toBe(200);
    expect(cancel2.body.status).toBe('CANCELLED');

    // Cancelled order stays cancelled even after full delivery time passes.
    currentTime = new Date(currentTime.getTime() + 200_000);
    const stillCancelled = await request(app)
      .get(`/api/orders/${o1.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(stillCancelled.body.status).toBe('CANCELLED');

    // Order 2: cannot cancel once OUT_FOR_DELIVERY, then advances to DELIVERED.
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ dishId: dish.id, quantity: 1 });
    const p2 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${alice.token}`);
    const o2 = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ confirmationId: p2.body.confirmationId });

    // Jump straight past 60s (10+20+30) -> OUT_FOR_DELIVERY without prior GET.
    currentTime = new Date(currentTime.getTime() + 65_000);
    const blockedCancel = await request(app)
      .post(`/api/orders/${o2.body.id}/cancel`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(blockedCancel.status).toBe(409);
    expect(blockedCancel.body.code).toBe('ORDER_NOT_CANCELLABLE');

    currentTime = new Date(currentTime.getTime() + 45_000);
    const delivered = await request(app)
      .get(`/api/orders/${o2.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(delivered.body.status).toBe('DELIVERED');
    expect(delivered.body.canCancel).toBe(false);
  });

  it('allows an eval-token user (isEval) to run the full search -> add -> preview -> place flow', async () => {
    const { app } = createTestApp();

    const evalRes = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 1000 });
    expect(evalRes.status).toBe(200);
    const token = evalRes.body.token as string;

    const meRes = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(meRes.body.isEval).toBe(true);

    const searchRes = await request(app)
      .get('/api/restaurants?limit=5')
      .set('Authorization', `Bearer ${token}`);
    expect(searchRes.status).toBe(200);
    const dishId = searchRes.body.restaurants[0].matchingDishes[0].id as string;

    const addRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId, quantity: 1 });
    expect(addRes.status).toBe(200);

    const previewRes = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    expect(previewRes.status).toBe(200);

    const placeRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: previewRes.body.confirmationId });
    expect(placeRes.status).toBe(201);
    expect(placeRes.body.status).toBe('PLACED');

    const getOrderRes = await request(app)
      .get(`/api/orders/${placeRes.body.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(getOrderRes.status).toBe(200);
    expect(getOrderRes.body.id).toBe(placeRes.body.id);
  });

  it('never returns dishes breaking allergen, diet, or budget constraints across all 40 sample intents', async () => {
    const intents = JSON.parse(fs.readFileSync(INTENTS_PATH, 'utf8')) as IntentFixture[];
    expect(intents).toHaveLength(40);

    const { catalogService } = createTestApp();
    const timestamp = new Date().toISOString();

    for (const intent of intents) {
      const center = CITY_CENTERS[intent.profile.city];
      const user = {
        id: `intent-user-${intent.id}`,
        email: `intent-${intent.id}@eval.twiggy.local`,
        name: `Intent User ${intent.id}`,
        address: `City centre, ${intent.profile.city}`,
        city: intent.profile.city,
        lat: center.lat,
        lng: center.lng,
        diet: intent.profile.diet,
        allergens: intent.profile.allergens,
        defaultBudget: intent.profile.budget ?? null,
        isEval: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      const query: Record<string, unknown> = { limit: 50 };
      if (intent.expect.max_total !== undefined) {
        query.maxPrice = intent.expect.max_total;
      }
      if (/chinese/i.test(intent.text)) {
        query.cuisine = 'Chinese';
      } else if (/dessert/i.test(intent.text)) {
        query.cuisine = 'Desserts';
      } else if (/prawn curry/i.test(intent.text)) {
        query.query = 'prawn curry';
      } else if (/egg fried rice/i.test(intent.text)) {
        query.query = 'egg fried rice';
      }

      const result = await catalogService.searchRestaurants(user, query);

      for (const rest of result.restaurants) {
        for (const dish of rest.matchingDishes) {
          expect(
            isDishAllowedForDiet(intent.profile.diet, {
              vegType: dish.vegType,
              jainFriendly: dish.jainFriendly,
            }),
          ).toBe(true);
          for (const allergen of intent.profile.allergens) {
            expect(dish.allergens).not.toContain(allergen);
          }
          if (intent.expect.no_allergen) {
            expect(dish.allergens).not.toContain(intent.expect.no_allergen);
          }
          if (intent.expect.max_total !== undefined) {
            expect(dish.price).toBeLessThanOrEqual(intent.expect.max_total);
          }
        }
      }
    }
  });
});
