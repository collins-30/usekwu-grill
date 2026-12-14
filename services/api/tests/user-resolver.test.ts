import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TokenVerifier } from '../src/auth/types.js';
import { requireRole } from '../src/plugins/auth.js';
import { bearer, buildTestApp, prisma, resetDb } from './helpers.js';

// Emails can be overridden per uid to simulate a changed Firebase email
const emails = new Map<string, string>();
const verifyToken: TokenVerifier = async (token) => {
  if (!token.startsWith('valid:')) throw new Error('invalid');
  const uid = token.slice('valid:'.length);
  return { uid, email: emails.get(uid) ?? `${uid}@example.com`, emailVerified: true };
};

describe('database-backed users', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildTestApp({ verifyToken }); // real Prisma resolver
    app.get('/t/manager', { onRequest: [app.authenticate, requireRole('MANAGER')] }, async () => ({
      ok: true,
    }));
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    emails.clear();
    await resetDb();
  });

  it('creates a CUSTOMER row on the first authenticated request', async () => {
    const res = await app.inject({ method: 'GET', url: '/me', headers: bearer('new-user') });
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ email: 'new-user@example.com', role: 'CUSTOMER' });
    const rows = await prisma.user.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ firebaseUid: 'new-user', id: res.json().user.id });
  });

  it('reuses the same row on later requests', async () => {
    const first = await app.inject({ method: 'GET', url: '/me', headers: bearer('u1') });
    const second = await app.inject({ method: 'GET', url: '/me', headers: bearer('u1') });
    expect(second.json().user.id).toBe(first.json().user.id);
    expect(await prisma.user.count()).toBe(1);
  });

  it('creates exactly one row when first requests arrive concurrently', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        app.inject({ method: 'GET', url: '/me', headers: bearer('racer') }),
      ),
    );
    expect(results.every((r) => r.statusCode === 200)).toBe(true);
    expect(await prisma.user.count()).toBe(1);
  });

  it('syncs the email when it changes in Firebase', async () => {
    await app.inject({ method: 'GET', url: '/me', headers: bearer('u2') });
    emails.set('u2', 'changed@example.com');
    const res = await app.inject({ method: 'GET', url: '/me', headers: bearer('u2') });
    expect(res.json().user.email).toBe('changed@example.com');
  });

  it('reads the role from the database on every request', async () => {
    await app.inject({ method: 'GET', url: '/me', headers: bearer('staff') });
    let res = await app.inject({ method: 'GET', url: '/t/manager', headers: bearer('staff') });
    expect(res.statusCode).toBe(403);

    await prisma.user.update({ where: { firebaseUid: 'staff' }, data: { role: 'MANAGER' } });
    res = await app.inject({ method: 'GET', url: '/t/manager', headers: bearer('staff') });
    expect(res.statusCode).toBe(200);

    await prisma.user.update({ where: { firebaseUid: 'staff' }, data: { role: 'CUSTOMER' } });
    res = await app.inject({ method: 'GET', url: '/t/manager', headers: bearer('staff') });
    expect(res.statusCode).toBe(403);
  });
});
