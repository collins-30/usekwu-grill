import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { OrderStatus } from '../src/generated/prisma/enums.js';
import { ORDERS_PAGE_SIZE } from '../src/routes/admin-orders.js';
import { bearer, buildTestApp, createUser, prisma, resetDb } from './helpers.js';

describe('admin orders (read-only)', () => {
  let app: FastifyInstance;
  let customerId: string;

  const get = (url: string, uid = 'boss') =>
    app.inject({ method: 'GET', url, headers: bearer(uid) });

  const orderData = (status: OrderStatus = 'PENDING_PAYMENT') => ({
    customerId,
    status,
    fulfilment: 'DELIVERY' as const,
    deliveryZoneName: 'Woji',
    deliveryAddress: '12 Woji Road',
    contactPhone: '+2348031234567',
    subtotalKobo: 750_000,
    deliveryFeeKobo: 150_000,
    totalKobo: 900_000,
  });

  const numbers = (res: Awaited<ReturnType<typeof get>>) =>
    res.json().orders.map((o: { number: number }) => o.number);

  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    await createUser('boss', 'MANAGER');
    await createUser('cook', 'KITCHEN');
    await createUser('dispatch', 'DISPATCHER');
    await createUser('rider', 'RIDER');
    const ada = await prisma.user.create({
      data: { firebaseUid: 'ada', email: 'ada@example.com', name: 'Ada' },
    });
    customerId = ada.id;
  });

  it('allows managers, kitchen and dispatchers; refuses everyone else', async () => {
    const { id } = await prisma.order.create({ data: orderData() });
    for (const url of ['/admin/orders', `/admin/orders/${id}`]) {
      expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
      for (const uid of ['ada', 'rider']) {
        expect((await get(url, uid)).statusCode, `${uid} ${url}`).toBe(403);
      }
      for (const uid of ['boss', 'cook', 'dispatch']) {
        expect((await get(url, uid)).statusCode, `${uid} ${url}`).toBe(200);
      }
    }
  });

  it('does not open the manager-only screens to kitchen or dispatchers', async () => {
    for (const uid of ['cook', 'dispatch']) {
      for (const url of ['/admin/products', '/admin/categories', '/admin/delivery-zones']) {
        expect((await get(url, uid)).statusCode, `${uid} ${url}`).toBe(403);
      }
    }
  });

  it('lists every order newest first with customer, zone, total and status', async () => {
    await prisma.order.create({ data: orderData() });
    await prisma.order.create({ data: orderData('CONFIRMED') });

    const res = await get('/admin/orders');

    expect(numbers(res)).toEqual([2, 1]);
    expect(res.json().nextBefore).toBeNull();
    expect(res.json().orders[1]).toMatchObject({
      number: 1,
      status: 'PENDING_PAYMENT',
      deliveryZoneName: 'Woji',
      totalKobo: 900_000,
      customer: { name: 'Ada', email: 'ada@example.com' },
    });
  });

  it('filters by status and rejects an unknown one', async () => {
    await prisma.order.create({ data: orderData() });
    await prisma.order.create({ data: orderData('CONFIRMED') });

    expect(numbers(await get('/admin/orders?status=PENDING_PAYMENT'))).toEqual([1]);
    expect(numbers(await get('/admin/orders?status=DELIVERED'))).toEqual([]);
    expect((await get('/admin/orders?status=NOPE')).statusCode).toBe(400);
    expect((await get('/admin/orders?before=abc')).statusCode).toBe(400);
  });

  it('pages through older orders without gaps, keeping the filter', async () => {
    await prisma.order.create({ data: orderData('CANCELLED') }); // number 1
    await prisma.order.createMany({
      data: Array.from({ length: ORDERS_PAGE_SIZE + 1 }, () => orderData()),
    });

    const first = await get('/admin/orders?status=PENDING_PAYMENT');
    expect(numbers(first)).toHaveLength(ORDERS_PAGE_SIZE);
    expect(first.json().nextBefore).toBe(3);

    const second = await get('/admin/orders?status=PENDING_PAYMENT&before=3');
    expect(numbers(second)).toEqual([2]);
    expect(second.json().nextBefore).toBeNull();
  });

  it('shows the full order with items and history, but not the idempotency key', async () => {
    const { id } = await prisma.order.create({
      data: {
        ...orderData(),
        deliveryLandmark: 'Opposite the filling station',
        notes: 'Extra pepper',
        idempotencyKey: 'secret-key-1',
        items: {
          create: {
            productName: 'Grilled Chicken',
            variantName: 'Large',
            unitPriceKobo: 700_000,
            addOns: [{ id: 'x', name: 'Extra Chips', priceKobo: 50_000 }],
            quantity: 1,
            lineTotalKobo: 750_000,
          },
        },
        statusHistory: { create: { toStatus: 'PENDING_PAYMENT', note: 'Order placed' } },
      },
    });

    const res = await get(`/admin/orders/${id}`, 'cook');

    expect(res.json().order).toMatchObject({
      number: 1,
      deliveryLandmark: 'Opposite the filling station',
      contactPhone: '+2348031234567',
      notes: 'Extra pepper',
      customer: { name: 'Ada' },
      items: [{ productName: 'Grilled Chicken', addOns: [{ name: 'Extra Chips' }] }],
      statusHistory: [{ toStatus: 'PENDING_PAYMENT', note: 'Order placed' }],
    });
    expect(res.body).not.toContain('secret-key-1');
    expect((await get('/admin/orders/nope')).statusCode).toBe(404);
  });
});
