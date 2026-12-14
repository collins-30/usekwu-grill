import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { buildTestApp, fakeVerifyToken, testConfig } from './helpers.js';

describe('GET /health', () => {
  it('is public and reports the database as ok', async () => {
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', database: 'ok' });
    await app.close();
  });

  it('returns 503 when the database is unreachable', async () => {
    const deadDb = createPrisma('postgresql://nobody:nothing@127.0.0.1:1/none_test');
    const app = await buildApp({
      config: testConfig,
      prisma: deadDb,
      verifyToken: fakeVerifyToken,
    });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ status: 'degraded', database: 'unavailable' });
    await app.close();
    await deadDb.$disconnect();
  });
});
