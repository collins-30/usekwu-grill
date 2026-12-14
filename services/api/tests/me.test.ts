import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, buildTestApp, prisma, resetDb } from './helpers.js';

describe('GET/PATCH /me', () => {
  let app: FastifyInstance;
  const patch = (payload: unknown, uid = 'ada') =>
    app.inject({ method: 'PATCH', url: '/me', headers: bearer(uid), payload: payload as object });

  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(() => app.close());
  beforeEach(() => resetDb());

  it('updates name and phone, normalising the phone number', async () => {
    const res = await patch({ name: '  Ada Obi ', phone: '0803 123 4567' });
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ name: 'Ada Obi', phone: '+2348031234567' });

    const again = await app.inject({ method: 'GET', url: '/me', headers: bearer('ada') });
    expect(again.json().user).toMatchObject({ name: 'Ada Obi', phone: '+2348031234567' });
  });

  it('clears the phone with null', async () => {
    await patch({ phone: '08031234567' });
    const res = await patch({ phone: null });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.phone).toBeNull();
  });

  it('rejects an invalid phone number', async () => {
    const res = await patch({ phone: '12345' });
    expect(res.statusCode).toBe(400);
    expect(res.json().details[0]).toMatchObject({ path: 'phone' });
  });

  it('does not let a user change their own role or email', async () => {
    for (const payload of [
      { role: 'MANAGER' },
      { email: 'x@y.z' },
      { name: 'A', role: 'MANAGER' },
    ]) {
      const res = await patch(payload);
      expect(res.statusCode).toBe(400);
    }
    const user = await prisma.user.findUnique({ where: { firebaseUid: 'ada' } });
    expect(user?.role).toBe('CUSTOMER');
  });

  it('rejects an empty update', async () => {
    const res = await patch({});
    expect(res.statusCode).toBe(400);
  });

  it('requires authentication', async () => {
    const res = await app.inject({ method: 'PATCH', url: '/me', payload: { name: 'x' } });
    expect(res.statusCode).toBe(401);
  });
});
