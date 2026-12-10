import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, buildTestApp } from './helpers.js';

describe('authentication', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    // fake (in-memory) user resolver: these tests are about token handling only
    app = await buildTestApp({ roles: {} });
  });
  afterAll(() => app.close());

  it('rejects a request with no Authorization header', async () => {
    const res = await app.inject({ method: 'GET', url: '/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: 'Unauthorized', message: 'Missing bearer token' });
  });

  it('rejects a non-Bearer scheme', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: 'Basic abc' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects an invalid token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: 'Bearer not-a-real-token' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ message: 'Invalid or expired token' });
  });

  it('accepts a valid token and exposes the resolved user', async () => {
    const res = await app.inject({ method: 'GET', url: '/me', headers: bearer('abc123') });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      user: {
        id: 'user-abc123',
        firebaseUid: 'abc123',
        email: 'abc123@example.com',
        role: 'CUSTOMER',
      },
    });
  });
});
