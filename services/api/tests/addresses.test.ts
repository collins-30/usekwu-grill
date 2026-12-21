import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, buildTestApp, prisma, resetDb } from './helpers.js';

describe('/me/addresses', () => {
  let app: FastifyInstance;
  let woji: string;
  let gra: string;
  let closed: string;

  const req = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
    uid = 'ada',
  ) => app.inject({ method, url, headers: bearer(uid), ...(payload ? { payload } : {}) });

  const create = async (body: object = {}, uid = 'ada') => {
    const res = await req(
      'POST',
      '/me/addresses',
      { label: 'Home', addressLine: '12 Woji Road', deliveryZoneId: woji, ...body },
      uid,
    );
    expect(res.statusCode, res.body).toBe(201);
    return res.json().address as { id: string; isDefault: boolean; label: string };
  };

  const list = async (uid = 'ada') =>
    (await req('GET', '/me/addresses', undefined, uid)).json().addresses as {
      id: string;
      label: string;
      isDefault: boolean;
    }[];

  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    woji = (await prisma.deliveryZone.create({ data: { name: 'Woji', feeKobo: 150000 } })).id;
    gra = (await prisma.deliveryZone.create({ data: { name: 'GRA Phase 2', feeKobo: 100000 } })).id;
    closed = (
      await prisma.deliveryZone.create({ data: { name: 'Choba', feeKobo: 0, isActive: false } })
    ).id;
  });

  it('returns 401 without a token', async () => {
    const res = await app.inject({ method: 'GET', url: '/me/addresses' });
    expect(res.statusCode).toBe(401);
  });

  describe('create and list', () => {
    it('creates an address with landmark and zone details; the first one is the default', async () => {
      const res = await req('POST', '/me/addresses', {
        label: ' Home ',
        addressLine: ' 12 Woji Road ',
        landmark: 'Opposite the filling station',
        deliveryZoneId: woji,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().address).toMatchObject({
        label: 'Home',
        addressLine: '12 Woji Road',
        landmark: 'Opposite the filling station',
        isDefault: true,
        deliveryZone: { id: woji, name: 'Woji', feeKobo: 150000, isActive: true },
      });
    });

    it('treats an empty landmark as none', async () => {
      const res = await req('POST', '/me/addresses', {
        label: 'Home',
        addressLine: '12 Woji Road',
        landmark: '  ',
        deliveryZoneId: woji,
      });
      expect(res.json().address.landmark).toBeNull();
    });

    it('lists only my own addresses, default first', async () => {
      await create({ label: 'Home' });
      await create({ label: 'Office', deliveryZoneId: gra, isDefault: true });
      await create({ label: 'Bola home' }, 'bola');

      const mine = await list();

      expect(mine.map((a) => [a.label, a.isDefault])).toEqual([
        ['Office', true],
        ['Home', false],
      ]);
    });

    it('rejects invalid input', async () => {
      for (const body of [
        { addressLine: '12 Woji Road', deliveryZoneId: woji },
        { label: 'Home', addressLine: '', deliveryZoneId: woji },
        { label: 'Home', addressLine: '12 Woji Road' },
        { label: 'Home', addressLine: '12 Woji Road', deliveryZoneId: woji, userId: 'x' },
      ]) {
        const res = await req('POST', '/me/addresses', body);
        expect(res.statusCode, JSON.stringify(body)).toBe(400);
      }
    });
  });

  describe('SHOP-04: addresses outside enabled delivery zones', () => {
    it('rejects an inactive zone with 422 ZONE_UNAVAILABLE', async () => {
      const res = await req('POST', '/me/addresses', {
        label: 'Home',
        addressLine: '5 Choba Road',
        deliveryZoneId: closed,
      });

      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: 'ZONE_UNAVAILABLE' });
      expect(await prisma.address.count()).toBe(0);
    });

    it('rejects a zone that does not exist with 422 ZONE_UNAVAILABLE', async () => {
      const res = await req('POST', '/me/addresses', {
        label: 'Home',
        addressLine: '5 Choba Road',
        deliveryZoneId: 'no-such-zone',
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().code).toBe('ZONE_UNAVAILABLE');
    });

    it('rejects moving an address to an inactive zone', async () => {
      const { id } = await create();
      const res = await req('PATCH', `/me/addresses/${id}`, { deliveryZoneId: closed });
      expect(res.statusCode).toBe(422);
      expect(res.json().code).toBe('ZONE_UNAVAILABLE');
    });

    it('keeps an address whose zone is later switched off, flagged inactive, and still lets it be relabelled', async () => {
      const { id } = await create();
      await prisma.deliveryZone.update({ where: { id: woji }, data: { isActive: false } });

      const [address] = (await req('GET', '/me/addresses')).json().addresses;
      expect(address.deliveryZone.isActive).toBe(false);

      const res = await req('PATCH', `/me/addresses/${id}`, { label: 'Old home' });
      expect(res.statusCode).toBe(200);
    });
  });

  describe('update, default and delete', () => {
    it('updates fields', async () => {
      const { id } = await create();
      const res = await req('PATCH', `/me/addresses/${id}`, {
        label: 'Office',
        addressLine: '3 Aba Road',
        landmark: 'Beside the bank',
        deliveryZoneId: gra,
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().address).toMatchObject({
        label: 'Office',
        addressLine: '3 Aba Road',
        landmark: 'Beside the bank',
        deliveryZone: { id: gra },
      });
    });

    it('sets a new default, keeping exactly one', async () => {
      const home = await create({ label: 'Home' });
      const office = await create({ label: 'Office' });
      expect(office.isDefault).toBe(false);

      const res = await req('POST', `/me/addresses/${office.id}/default`);

      expect(res.statusCode).toBe(200);
      expect(res.json().address.isDefault).toBe(true);
      const all = await list();
      expect(all.filter((a) => a.isDefault).map((a) => a.id)).toEqual([office.id]);
      expect(all.find((a) => a.id === home.id)?.isDefault).toBe(false);
    });

    it('deleting the default makes the newest remaining address the default', async () => {
      const home = await create({ label: 'Home' });
      await create({ label: 'Office' });
      const shop = await create({ label: 'Shop' });

      const res = await req('DELETE', `/me/addresses/${home.id}`);

      expect(res.statusCode).toBe(204);
      const remaining = await list();
      expect(remaining.map((a) => [a.label, a.isDefault])).toEqual([
        ['Shop', true],
        ['Office', false],
      ]);
      expect(remaining[0]!.id).toBe(shop.id);
    });

    it('does not let a customer change isDefault through PATCH', async () => {
      const { id } = await create();
      const res = await req('PATCH', `/me/addresses/${id}`, { isDefault: false });
      expect(res.statusCode).toBe(400);
    });
  });

  describe("AUTH-03: another customer's address", () => {
    it('returns 404 for every action and changes nothing', async () => {
      const bolas = await create({ label: 'Bola home', landmark: 'Secret gate' }, 'bola');

      const attempts = [
        req('GET', `/me/addresses/${bolas.id}`),
        req('PATCH', `/me/addresses/${bolas.id}`, { label: 'Mine now' }),
        req('POST', `/me/addresses/${bolas.id}/default`),
        req('DELETE', `/me/addresses/${bolas.id}`),
      ];
      for (const res of await Promise.all(attempts)) {
        expect(res.statusCode).toBe(404);
        expect(res.body).not.toContain('Secret gate');
        expect(res.body).not.toContain('Bola home');
      }

      const stored = await prisma.address.findUniqueOrThrow({ where: { id: bolas.id } });
      expect(stored).toMatchObject({ label: 'Bola home', isDefault: true });
      expect(await list()).toEqual([]);
    });

    it('returns 404 for an address that does not exist', async () => {
      const res = await req('GET', '/me/addresses/nope');
      expect(res.statusCode).toBe(404);
    });
  });
});
