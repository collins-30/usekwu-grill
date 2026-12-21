import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, buildTestApp, createUser, prisma, resetDb } from './helpers.js';

describe('delivery zones', () => {
  let app: FastifyInstance;
  const asManager = bearer('boss');

  const req = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
    headers: Record<string, string> = asManager,
  ) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) });

  const zone = (name: string, feeKobo: number, extra: object = {}) =>
    prisma.deliveryZone.create({ data: { name, feeKobo, ...extra } });

  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    await createUser('boss', 'MANAGER');
    await createUser('chef', 'KITCHEN');
  });

  describe('GET /delivery-zones (public)', () => {
    it('lists only active zones, sorted by sortOrder then name, without admin fields', async () => {
      await zone('Woji', 150000, { sortOrder: 2 });
      await zone('GRA Phase 2', 100000, { sortOrder: 1 });
      await zone('Choba', 250000, { sortOrder: 2 });
      await zone('Borokiri', 0, { isActive: false });

      const res = await app.inject({ method: 'GET', url: '/delivery-zones' });

      expect(res.statusCode).toBe(200);
      const zones = res.json().zones as Record<string, unknown>[];
      expect(zones.map((z) => z.name)).toEqual(['GRA Phase 2', 'Choba', 'Woji']);
      expect(Object.keys(zones[0]!).sort()).toEqual(['feeKobo', 'id', 'name']);
      expect(zones[0]!.feeKobo).toBe(100000);
    });
  });

  describe('admin access control', () => {
    it('returns 401 without a token', async () => {
      const res = await app.inject({ method: 'GET', url: '/admin/delivery-zones' });
      expect(res.statusCode).toBe(401);
    });

    it('returns 403 for customers and non-manager staff', async () => {
      for (const uid of ['someone', 'chef']) {
        const res = await req(
          'POST',
          '/admin/delivery-zones',
          { name: 'X', feeKobo: 0 },
          bearer(uid),
        );
        expect(res.statusCode, uid).toBe(403);
      }
      expect(await prisma.deliveryZone.count()).toBe(0);
    });
  });

  describe('admin CRUD', () => {
    it('lists all zones (active and inactive) with how many orders use them', async () => {
      await zone('Woji', 150000);
      await zone('Borokiri', 0, { isActive: false });

      const res = await req('GET', '/admin/delivery-zones');

      expect(res.statusCode).toBe(200);
      const zones = res.json().zones as { name: string; isActive: boolean; orderCount: number }[];
      expect(zones.map((z) => [z.name, z.isActive, z.orderCount])).toEqual([
        ['Borokiri', false, 0],
        ['Woji', true, 0],
      ]);
    });

    it('creates a zone', async () => {
      const res = await req('POST', '/admin/delivery-zones', {
        name: '  Rumuola ',
        feeKobo: 120000,
        sortOrder: 5,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().zone).toMatchObject({ name: 'Rumuola', feeKobo: 120000, sortOrder: 5 });
    });

    it('rejects invalid fees and duplicate names', async () => {
      await zone('Woji', 150000);
      for (const body of [
        { name: 'A', feeKobo: -1 },
        { name: 'A', feeKobo: 10.5 },
        { name: 'A', feeKobo: 10_000_001 },
        { name: '', feeKobo: 100 },
      ]) {
        const res = await req('POST', '/admin/delivery-zones', body);
        expect(res.statusCode, JSON.stringify(body)).toBe(400);
      }
      const duplicate = await req('POST', '/admin/delivery-zones', { name: 'Woji', feeKobo: 1 });
      expect(duplicate.statusCode).toBe(409);
    });

    it('edits name, fee and sort order, and activates/deactivates', async () => {
      const { id } = await zone('Woji', 0, { isActive: false });

      const edited = await req('PATCH', `/admin/delivery-zones/${id}`, {
        name: 'Woji Estate',
        feeKobo: 180000,
        sortOrder: 3,
      });
      expect(edited.statusCode).toBe(200);
      expect(edited.json().zone).toMatchObject({
        name: 'Woji Estate',
        feeKobo: 180000,
        sortOrder: 3,
      });

      const activated = await req('PATCH', `/admin/delivery-zones/${id}`, { isActive: true });
      expect(activated.json().zone.isActive).toBe(true);

      const publicList = await app.inject({ method: 'GET', url: '/delivery-zones' });
      expect(publicList.json().zones).toEqual([{ id, name: 'Woji Estate', feeKobo: 180000 }]);
    });

    it('returns 404 when editing a zone that does not exist', async () => {
      const res = await req('PATCH', '/admin/delivery-zones/nope', { feeKobo: 1 });
      expect(res.statusCode).toBe(404);
    });

    it('deletes an unused zone', async () => {
      const { id } = await zone('Woji', 150000);
      const res = await req('DELETE', `/admin/delivery-zones/${id}`);
      expect(res.statusCode).toBe(204);
      expect(await prisma.deliveryZone.count()).toBe(0);
    });

    it('refuses to delete a zone that an order uses (deactivate instead)', async () => {
      const { id } = await zone('Woji', 150000);
      const customer = await createUser('ada');
      await prisma.order.create({
        data: {
          customerId: customer.id,
          fulfilment: 'DELIVERY',
          deliveryZoneId: id,
          contactPhone: '+2348031234567',
          subtotalKobo: 500000,
          deliveryFeeKobo: 150000,
          totalKobo: 650000,
        },
      });

      const res = await req('DELETE', `/admin/delivery-zones/${id}`);

      expect(res.statusCode).toBe(409);
      expect(res.json().message).toMatch(/Deactivate it instead/);
      expect(await prisma.deliveryZone.count()).toBe(1);
    });

    it('refuses to delete a zone that a saved address uses, and reports the count', async () => {
      const { id } = await zone('Woji', 150000);
      const customer = await createUser('ada');
      await prisma.address.create({
        data: {
          userId: customer.id,
          label: 'Home',
          addressLine: '12 Woji Road',
          deliveryZoneId: id,
        },
      });

      const list = await req('GET', '/admin/delivery-zones');
      expect(list.json().zones[0]).toMatchObject({ orderCount: 0, addressCount: 1 });

      const res = await req('DELETE', `/admin/delivery-zones/${id}`);
      expect(res.statusCode).toBe(409);
      expect(await prisma.deliveryZone.count()).toBe(1);
    });
  });
});
