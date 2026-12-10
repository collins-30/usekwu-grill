import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { requireRole } from '../src/plugins/auth.js';
import { bearer, buildTestApp } from './helpers.js';

describe('requireRole', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildTestApp({ roles: { boss: 'MANAGER', chef: 'KITCHEN', bike: 'RIDER' } });
    app.get('/t/manager', { onRequest: [app.authenticate, requireRole('MANAGER')] }, async () => ({
      ok: true,
    }));
    app.get(
      '/t/kitchen-or-manager',
      { onRequest: [app.authenticate, requireRole('KITCHEN', 'MANAGER')] },
      async () => ({ ok: true }),
    );
    // Misuse: guard without authenticate must fail closed
    app.get('/t/no-auth', { onRequest: [requireRole('MANAGER')] }, async () => ({ ok: true }));
  });
  afterAll(() => app.close());

  it('allows a user with the required role', async () => {
    const res = await app.inject({ method: 'GET', url: '/t/manager', headers: bearer('boss') });
    expect(res.statusCode).toBe(200);
  });

  it('returns 403 for a signed-in user without the role', async () => {
    const res = await app.inject({ method: 'GET', url: '/t/manager', headers: bearer('someone') });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: 'Forbidden' });
  });

  it('returns 401 (not 403) when there is no token', async () => {
    const res = await app.inject({ method: 'GET', url: '/t/manager' });
    expect(res.statusCode).toBe(401);
  });

  it('accepts any of several allowed roles', async () => {
    for (const [uid, expected] of [
      ['chef', 200],
      ['boss', 200],
      ['bike', 403],
    ] as const) {
      const res = await app.inject({
        method: 'GET',
        url: '/t/kitchen-or-manager',
        headers: bearer(uid),
      });
      expect(res.statusCode, uid).toBe(expected);
    }
  });

  it('fails closed when used without authenticate', async () => {
    const res = await app.inject({ method: 'GET', url: '/t/no-auth', headers: bearer('boss') });
    expect(res.statusCode).toBe(401);
  });

  it('refuses to be configured with no roles', () => {
    expect(() => requireRole()).toThrow();
  });
});
