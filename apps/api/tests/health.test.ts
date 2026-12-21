import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { HealthResponseSchema } from '@twiggy/shared';
import { createApp } from '../src/app.js';

describe('GET /health', () => {
  it('returns 200 and db=up when the database ping succeeds', async () => {
    const app = createApp({
      corsOrigins: ['http://localhost:3000'],
      checkDb: async () => true,
    });

    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    const body = HealthResponseSchema.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.db).toBe('up');
  });

  it('returns 503 and db=down when the database ping fails', async () => {
    const app = createApp({
      corsOrigins: ['http://localhost:3000'],
      checkDb: async () => false,
    });

    const res = await request(app).get('/health');
    expect(res.status).toBe(503);
    const body = HealthResponseSchema.parse(res.body);
    expect(body.status).toBe('error');
    expect(body.db).toBe('down');
  });

  it('returns 404 for unknown routes', async () => {
    const app = createApp({
      corsOrigins: [],
      checkDb: async () => true,
    });

    const res = await request(app).get('/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
