import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { CITY_CENTERS, DIETS, EvalTokenResponseSchema, PublicUserSchema } from '@twiggy/shared';
import { loadEnv } from '../src/config/env.js';
import { hashToken } from '../src/services/token.js';
import { createTestApp } from './helpers/create-test-app.js';

const BASE_SIGNUP = {
  email: 'Alice@Example.com',
  password: 'strong-password-123',
  name: 'Alice',
  city: 'Bengaluru',
  diet: 'veg',
  allergens: ['peanut', 'peanut'],
  defaultBudget: 500,
};

describe('auth, profile, and eval token', () => {
  it('supports signup, login, duplicate email rejection, and identical credential errors', async () => {
    const { app, db } = createTestApp();

    const signupRes = await request(app).post('/api/auth/signup').send(BASE_SIGNUP);
    expect(signupRes.status).toBe(201);
    expect(typeof signupRes.body.token).toBe('string');
    const signedUpUser = PublicUserSchema.parse(signupRes.body.user);
    expect(signedUpUser.email).toBe('alice@example.com');
    expect(signedUpUser.allergens).toEqual(['peanut']);
    expect(signedUpUser.lat).toBe(CITY_CENTERS.Bengaluru.lat);
    expect(signedUpUser.lng).toBe(CITY_CENTERS.Bengaluru.lng);
    expect(signedUpUser.isEval).toBe(false);
    expect(signupRes.body.user).not.toHaveProperty('passwordHash');
    expect(signupRes.body.user).not.toHaveProperty('tokenHash');

    // Stored password must be an argon2id hash, never plaintext.
    const storedUsers = db.inspectUsers();
    expect(storedUsers).toHaveLength(1);
    expect(storedUsers[0]?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(storedUsers[0]?.passwordHash).not.toContain(BASE_SIGNUP.password);

    // Duplicate email (case-insensitive) fails with 409.
    const dupRes = await request(app)
      .post('/api/auth/signup')
      .send({ ...BASE_SIGNUP, email: 'alice@example.com' });
    expect(dupRes.status).toBe(409);

    // Valid login succeeds with normalized email.
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: '  ALICE@EXAMPLE.COM ', password: BASE_SIGNUP.password });
    expect(loginRes.status).toBe(200);
    expect(typeof loginRes.body.token).toBe('string');
    expect(loginRes.body.user).not.toHaveProperty('passwordHash');

    // Wrong password and wrong email return the exact same error.
    const wrongPasswordRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'wrong-password-999' });
    const wrongEmailRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrong-password-999' });
    expect(wrongPasswordRes.status).toBe(401);
    expect(wrongEmailRes.status).toBe(401);
    expect(wrongPasswordRes.body).toEqual(wrongEmailRes.body);
  });

  it('stores only the SHA-256 hash of bearer tokens, never the raw token', async () => {
    const { app, db } = createTestApp();

    const signupRes = await request(app).post('/api/auth/signup').send(BASE_SIGNUP);
    const rawToken = signupRes.body.token as string;
    const storedTokens = db.inspectTokens();

    expect(storedTokens).toHaveLength(1);
    expect(storedTokens[0]?.tokenHash).toBe(hashToken(rawToken));
    expect(storedTokens[0]?.tokenHash).not.toBe(rawToken);
    expect(JSON.stringify(storedTokens)).not.toContain(rawToken);
  });

  it('rejects missing, malformed, revoked, and expired bearer tokens', async () => {
    let currentTime = new Date('2026-12-23T00:00:00.000Z');
    const { app } = createTestApp({ now: () => currentTime, authTokenTtlDays: 7 });

    const signupRes = await request(app).post('/api/auth/signup').send(BASE_SIGNUP);
    const firstToken = signupRes.body.token as string;

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: BASE_SIGNUP.email, password: BASE_SIGNUP.password });
    const secondToken = loginRes.body.token as string;

    // Missing and malformed headers.
    const missingRes = await request(app).get('/api/me');
    expect(missingRes.status).toBe(401);
    expect(missingRes.headers['www-authenticate']).toBe('Bearer');

    const malformedRes = await request(app).get('/api/me').set('Authorization', 'Basic abc123');
    expect(malformedRes.status).toBe(401);

    // Revoking firstToken rejects it while secondToken keeps working.
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${firstToken}`);
    expect(logoutRes.status).toBe(204);

    const revokedRes = await request(app)
      .get('/api/me')
      .set('Authorization', `Bearer ${firstToken}`);
    expect(revokedRes.status).toBe(401);

    const stillValidRes = await request(app)
      .get('/api/me')
      .set('Authorization', `Bearer ${secondToken}`);
    expect(stillValidRes.status).toBe(200);

    // Advancing past TTL rejects secondToken.
    currentTime = new Date(currentTime.getTime() + 7 * 24 * 60 * 60 * 1000 + 1000);
    const expiredRes = await request(app)
      .get('/api/me')
      .set('Authorization', `Bearer ${secondToken}`);
    expect(expiredRes.status).toBe(401);
  });

  it('validates profile fields and updates lat/lng when city changes', async () => {
    const { app } = createTestApp();
    const signupRes = await request(app).post('/api/auth/signup').send(BASE_SIGNUP);
    const token = signupRes.body.token as string;

    const badCity = await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ city: 'Kolkata' });
    expect(badCity.status).toBe(400);

    const badAllergen = await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ allergens: ['sesame'] });
    expect(badAllergen.status).toBe(400);

    const badDiet = await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ diet: 'vegan' });
    expect(badDiet.status).toBe(400);

    const protectedPayloads = [
      { id: 'other-user-id' },
      { userId: 'other-user-id' },
      { email: 'attacker@example.com' },
      { passwordHash: 'injected-hash' },
      { isEval: true },
      { lat: 10 },
      { lng: 70 },
    ];
    for (const payload of protectedPayloads) {
      const protectedRes = await request(app)
        .patch('/api/me')
        .set('Authorization', `Bearer ${token}`)
        .send(payload);
      expect(protectedRes.status).toBe(400);
    }

    const updateOk = await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Alice Updated',
        address: 'Indiranagar',
        city: 'Pune',
        diet: 'jain',
        allergens: ['dairy', 'gluten', 'dairy'],
        defaultBudget: 800,
      });
    expect(updateOk.status).toBe(200);
    const updated = PublicUserSchema.parse(updateOk.body);
    expect(updated.city).toBe('Pune');
    expect(updated.lat).toBe(CITY_CENTERS.Pune.lat);
    expect(updated.lng).toBe(CITY_CENTERS.Pune.lng);
    expect(updated.diet).toBe('jain');
    expect(updated.allergens).toEqual(['dairy', 'gluten']);
    expect(updated.defaultBudget).toBe(800);
  });

  it('creates eval tokens returning 200 for all four diets with 72h TTL and unusable passwords', async () => {
    let currentTime = new Date('2026-12-23T00:00:00.000Z');
    const { app, db } = createTestApp({ now: () => currentTime });

    for (const diet of DIETS) {
      const evalRes = await request(app)
        .post('/api/eval/token')
        .send({ diet, allergens: ['dairy'], city: 'Mumbai', budget: 450 });
      expect(evalRes.status).toBe(200);
      const { token } = EvalTokenResponseSchema.parse(evalRes.body);
      expect(Object.keys(evalRes.body)).toEqual(['token']);

      const meRes = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
      expect(meRes.status).toBe(200);
      const profile = PublicUserSchema.parse(meRes.body);
      expect(profile.diet).toBe(diet);
      expect(profile.allergens).toEqual(['dairy']);
      expect(profile.city).toBe('Mumbai');
      expect(profile.lat).toBe(CITY_CENTERS.Mumbai.lat);
      expect(profile.lng).toBe(CITY_CENTERS.Mumbai.lng);
      expect(profile.defaultBudget).toBe(450);
      expect(profile.isEval).toBe(true);
      expect(profile.email).toMatch(/^eval_.+@eval\.twiggy\.local$/);
    }

    // Reject invalid eval token inputs.
    expect(
      (await request(app).post('/api/eval/token').send({ diet: 'veg', city: 'Jaipur' })).status,
    ).toBe(400);
    expect(
      (await request(app).post('/api/eval/token').send({ diet: 'keto', city: 'Delhi' })).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/eval/token')
          .send({ diet: 'veg', allergens: ['mustard'], city: 'Delhi' })
      ).status,
    ).toBe(400);

    // Eval users cannot log in via /api/auth/login.
    const evalUser = db.inspectUsers()[0];
    expect(evalUser?.passwordHash).toMatch(/^\$argon2id\$/);
    const evalLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: evalUser?.email, password: 'any-password' });
    expect(evalLogin.status).toBe(401);

    // Eval token stays valid just before 72h and expires just after 72h.
    const freshToken = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'veg', allergens: [], city: 'Delhi', budget: 300 })
    ).body.token as string;
    currentTime = new Date(currentTime.getTime() + 72 * 60 * 60 * 1000 - 60_000);
    expect(
      (await request(app).get('/api/me').set('Authorization', `Bearer ${freshToken}`)).status,
    ).toBe(200);
    currentTime = new Date(currentTime.getTime() + 120_000);
    expect(
      (await request(app).get('/api/me').set('Authorization', `Bearer ${freshToken}`)).status,
    ).toBe(401);
  });

  it('fully isolates eval users and prevents one user from reading or editing another', async () => {
    const { app } = createTestApp();

    const evalA = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 300 });
    const evalB = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: ['shellfish'], city: 'Chennai', budget: 900 });

    const tokenA = evalA.body.token as string;
    const tokenB = evalB.body.token as string;
    expect(tokenA).not.toBe(tokenB);

    const meA = await request(app).get('/api/me').set('Authorization', `Bearer ${tokenA}`);
    const meB = await request(app).get('/api/me').set('Authorization', `Bearer ${tokenB}`);
    expect(meA.body.id).not.toBe(meB.body.id);
    expect(meA.body.email).not.toBe(meB.body.email);

    // Passing another user's id in query still returns only the authenticated caller.
    const crossRead = await request(app)
      .get(`/api/me?userId=${meB.body.id as string}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(crossRead.status).toBe(200);
    expect(crossRead.body.id).toBe(meA.body.id);

    // Attempting to inject another user's id or email in PATCH body is rejected.
    const crossWrite = await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ id: meB.body.id, name: 'Hijacked' });
    expect(crossWrite.status).toBe(400);

    // Updating A does not affect B.
    await request(app)
      .patch('/api/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ city: 'Hyderabad', allergens: ['soy'] });
    const meBAfter = await request(app).get('/api/me').set('Authorization', `Bearer ${tokenB}`);
    expect(meBAfter.body.city).toBe('Chennai');
    expect(meBAfter.body.allergens).toEqual(['shellfish']);
  });

  it('rate limits login, signup, and eval token endpoints', async () => {
    const { app } = createTestApp({
      rateLimits: { windowMs: 60_000, loginMax: 2, signupMax: 2, evalTokenMax: 2 },
    });

    await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'wrong' });
    await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'wrong' });
    expect(
      (await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'wrong' }))
        .status,
    ).toBe(429);

    await request(app).post('/api/auth/signup').send({ email: 'bad' });
    await request(app).post('/api/auth/signup').send({ email: 'bad' });
    expect((await request(app).post('/api/auth/signup').send({ email: 'bad' })).status).toBe(429);

    const payload = { diet: 'veg', allergens: [], city: 'Delhi', budget: 500 };
    expect((await request(app).post('/api/eval/token').send(payload)).status).toBe(200);
    expect((await request(app).post('/api/eval/token').send(payload)).status).toBe(200);
    expect((await request(app).post('/api/eval/token').send(payload)).status).toBe(429);
  });

  it('never logs passwords, raw tokens, or Authorization headers on auth or server errors', async () => {
    const secretPassword = 'super-secret-password-XYZ!';
    const badBearer = 'secret-raw-bearer-TOKEN-999';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    try {
      const { app, db } = createTestApp();
      await request(app)
        .post('/api/auth/signup')
        .send({ ...BASE_SIGNUP, password: secretPassword });
      await request(app)
        .post('/api/auth/login')
        .send({ email: BASE_SIGNUP.email, password: `${secretPassword}-wrong` });
      await request(app).get('/api/me').set('Authorization', `Bearer ${badBearer}`);
      await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .set('Authorization', `Bearer ${badBearer}`)
        .send(`{"password":"${secretPassword}"`);

      // Force an unexpected 500 inside the store and confirm the error handler logs no secrets.
      vi.spyOn(db.store, 'findUserForLoginByEmail').mockRejectedValueOnce(
        new Error(`boom with ${secretPassword} and ${badBearer}`),
      );
      const errRes = await request(app)
        .post('/api/auth/login')
        .set('Authorization', `Bearer ${badBearer}`)
        .send({ email: BASE_SIGNUP.email, password: secretPassword });
      expect(errRes.status).toBe(500);

      const combinedLogs = [...errorSpy.mock.calls, ...warnSpy.mock.calls, ...logSpy.mock.calls]
        .flat()
        .map((arg) => String(arg))
        .join('\n');

      expect(combinedLogs).not.toContain(secretPassword);
      expect(combinedLogs).not.toContain(badBearer);
      expect(combinedLogs.toLowerCase()).not.toContain('authorization');
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
      logSpy.mockRestore();
    }
  });

  it('defaults TRUST_PROXY to 1 in production, 0 otherwise, EVAL_TOKEN_TTL_HOURS to 72, and EVAL_RATE_LIMIT_MAX to 300', () => {
    const devEnv = loadEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://localhost/test',
    });
    expect(devEnv.trustProxy).toBe(0);
    expect(devEnv.EVAL_TOKEN_TTL_HOURS).toBe(72);
    expect(devEnv.EVAL_RATE_LIMIT_MAX).toBe(300);

    const prodEnv = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://localhost/test',
    });
    expect(prodEnv.trustProxy).toBe(1);

    const overrideEnv = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://localhost/test',
      TRUST_PROXY: '2',
      EVAL_RATE_LIMIT_MAX: '500',
    });
    expect(overrideEnv.trustProxy).toBe(2);
    expect(overrideEnv.EVAL_RATE_LIMIT_MAX).toBe(500);
  });
});
