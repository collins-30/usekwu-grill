import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { OrderStatus } from '../src/generated/prisma/enums.js';
import { MonnifyError } from '../src/payments/monnify.js';
import { FakeMonnify } from './fakes/monnify.js';
import { bearer, buildTestApp, createUser, prisma, resetDb } from './helpers.js';

const MIN = 60_000;
const TOTAL = 2_000_000;

/** An unpaid order placed `ageMin` minutes ago, due `dueInMin` minutes from now. */
async function createOrder(
  customerId: string,
  { ageMin = 0, dueInMin = 30, status = 'PENDING_PAYMENT' as OrderStatus } = {},
) {
  return prisma.order.create({
    data: {
      customerId,
      status,
      fulfilment: 'DELIVERY',
      deliveryZoneName: 'Woji',
      deliveryAddress: '12 Woji Road',
      contactPhone: '+2348031234567',
      subtotalKobo: TOTAL - 150_000,
      deliveryFeeKobo: 150_000,
      totalKobo: TOTAL,
      createdAt: new Date(Date.now() - ageMin * MIN),
      paymentDueAt: new Date(Date.now() + dueInMin * MIN),
    },
  });
}

describe('POST /orders/:id/payments/card', () => {
  let app: FastifyInstance;
  let monnify: FakeMonnify;
  let adaId: string;

  const pay = (orderId: string, uid = 'ada', payload: object = {}) =>
    app.inject({
      method: 'POST',
      url: `/orders/${orderId}/payments/card`,
      headers: bearer(uid),
      payload,
    });

  beforeAll(async () => {
    monnify = new FakeMonnify();
    app = await buildTestApp({ monnify });
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    monnify.inits.length = 0;
    const ada = await createUser('ada');
    await prisma.user.update({ where: { id: ada.id }, data: { name: 'Ada Obi' } });
    adaId = ada.id;
    await createUser('bob');
  });

  it('requires sign-in', async () => {
    const order = await createOrder(adaId);
    const res = await app.inject({ method: 'POST', url: `/orders/${order.id}/payments/card` });
    expect(res.statusCode).toBe(401);
  });

  it('starts a Monnify checkout for the order total and returns the link', async () => {
    const order = await createOrder(adaId);
    const before = Date.now();
    const res = await pay(order.id);

    expect(res.statusCode, res.body).toBe(201);
    const body = res.json();
    expect(body.checkoutUrl).toBe('https://sandbox.monnify.test/checkout/1');
    expect(body.paymentReference).toMatch(/^UG-1-[0-9a-f]{12}$/);

    expect(monnify.inits).toEqual([
      {
        amountKobo: TOTAL,
        customerName: 'Ada Obi',
        customerEmail: 'ada@example.com',
        paymentReference: body.paymentReference,
        paymentDescription: 'Usekwu Grill order #1',
        redirectUrl: 'http://localhost:3000/payments/monnify/return',
      },
    ]);

    const payment = await prisma.payment.findFirstOrThrow({
      where: { orderId: order.id },
      include: { events: true },
    });
    expect(payment).toMatchObject({
      method: 'CARD',
      provider: 'MONNIFY',
      status: 'PENDING',
      amountKobo: TOTAL,
      paymentReference: body.paymentReference,
      providerRef: 'MNFY|FAKE|1',
      checkoutUrl: body.checkoutUrl,
      needsReview: false,
    });
    const linkLife = payment.expiresAt!.getTime() - before;
    expect(linkLife).toBeGreaterThanOrEqual(40 * MIN - 1000);
    expect(linkLife).toBeLessThanOrEqual(40 * MIN + 5000);
    expect(payment.events).toEqual([
      expect.objectContaining({
        type: 'CREATED',
        amountKobo: TOTAL,
        note: 'Card checkout started',
      }),
    ]);
  });

  it('starting a checkout never marks anything paid', async () => {
    const order = await createOrder(adaId);
    await pay(order.id);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.status).toBe('PENDING_PAYMENT');
    expect(await prisma.payment.count({ where: { status: 'SUCCEEDED' } })).toBe(0);
    expect(await prisma.orderStatusHistory.count()).toBe(0);
  });

  it('keeps the order open while the 40-minute link works', async () => {
    const order = await createOrder(adaId, { dueInMin: 30 });
    await pay(order.id);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    const dueIn = after.paymentDueAt!.getTime() - Date.now();
    expect(dueIn).toBeGreaterThan(39 * MIN);
    expect(dueIn).toBeLessThanOrEqual(40 * MIN + 1000);
  });

  it('never stretches the deadline past the window plus one link lifetime (30 + 40 min)', async () => {
    // Placed 60 minutes ago, 5 minutes left: the latest allowed deadline is 10 minutes from now.
    const order = await createOrder(adaId, { ageMin: 60, dueInMin: 5 });
    await pay(order.id);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    const dueIn = after.paymentDueAt!.getTime() - Date.now();
    expect(dueIn).toBeGreaterThan(9 * MIN);
    expect(dueIn).toBeLessThanOrEqual(10 * MIN + 1000);
  });

  it('ignores any amount sent by the app (always the order total from the database)', async () => {
    const order = await createOrder(adaId);
    const res = await pay(order.id, 'ada', { amountKobo: 100, amount: 1 });
    expect(res.statusCode).toBe(201);
    expect(monnify.inits[0]!.amountKobo).toBe(TOTAL);
  });

  it('reuses an unexpired pending checkout instead of starting another', async () => {
    const order = await createOrder(adaId);
    const first = await pay(order.id);
    const second = await pay(order.id);

    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
    expect(monnify.inits).toHaveLength(1);
    expect(await prisma.payment.count()).toBe(1);
  });

  it('starts a fresh checkout when the old link is about to expire', async () => {
    const order = await createOrder(adaId);
    const first = await pay(order.id);
    await prisma.payment.updateMany({ data: { expiresAt: new Date(Date.now() + 2 * MIN) } });

    const second = await pay(order.id);
    expect(second.statusCode).toBe(201);
    expect(second.json().paymentReference).not.toBe(first.json().paymentReference);
    expect(monnify.inits).toHaveLength(2);
  });

  it('two taps at the same time start only one checkout', async () => {
    const order = await createOrder(adaId);
    const results = await Promise.all([pay(order.id), pay(order.id), pay(order.id)]);
    const codes = results.map((r) => r.statusCode).sort();

    expect(monnify.inits).toHaveLength(1);
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    for (const r of results.filter((r) => r.statusCode !== 201)) {
      expect([200, 409]).toContain(r.statusCode);
      if (r.statusCode === 409) expect(r.json().code).toBe('PAYMENT_IN_PROGRESS');
    }
    expect(await prisma.payment.count()).toBe(1);
  });

  it("AUTH-03: another customer's order is not found and nothing is started", async () => {
    const order = await createOrder(adaId);
    const res = await pay(order.id, 'bob');
    expect(res.statusCode).toBe(404);
    expect(monnify.inits).toHaveLength(0);
    expect(await prisma.payment.count()).toBe(0);
  });

  it('unknown order: 404', async () => {
    const res = await pay('does-not-exist');
    expect(res.statusCode).toBe(404);
  });

  it.each([
    ['CONFIRMED', 'This order is already paid.'],
    ['DELIVERED', 'This order is already paid.'],
    ['CANCELLED', 'This order was cancelled. Please place a new order.'],
  ] as const)('a %s order cannot be paid (409 ORDER_NOT_PAYABLE)', async (status, message) => {
    const order = await createOrder(adaId, { status });
    const res = await pay(order.id);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'ORDER_NOT_PAYABLE', message });
    expect(monnify.inits).toHaveLength(0);
  });

  it('an order past its payment deadline cannot be paid (409 PAYMENT_WINDOW_CLOSED)', async () => {
    const order = await createOrder(adaId, { ageMin: 31, dueInMin: -1 });
    const res = await pay(order.id);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('PAYMENT_WINDOW_CLOSED');
    expect(monnify.inits).toHaveLength(0);
    expect(await prisma.payment.count()).toBe(0);
  });

  it('Monnify unreachable: 502, the attempt is logged as failed, and trying again works', async () => {
    const order = await createOrder(adaId);
    monnify.failNext(new MonnifyError('Monnify request timed out', undefined, undefined, true));
    const res = await pay(order.id);

    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({
      code: 'PAYMENT_PROVIDER_UNAVAILABLE',
      message: "We couldn't reach the card payment service. Please try again.",
    });
    const failed = await prisma.payment.findFirstOrThrow({ include: { events: true } });
    expect(failed).toMatchObject({
      status: 'FAILED',
      failureReason: 'Could not start card payment',
    });
    expect(failed.events.map((e) => e.type)).toEqual(['CREATED', 'PROVIDER_FAILED']);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.status).toBe('PENDING_PAYMENT');

    const retry = await pay(order.id);
    expect(retry.statusCode).toBe(201);
  });
});

describe('GET /payments/monnify/return', () => {
  it('is public and never claims the payment succeeded (the app checks with the API)', async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: 'GET',
      url: '/payments/monnify/return?paymentReference=UG-1-abc',
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toContain('Return to the Usekwu Grill app');
    expect(res.body.toLowerCase()).not.toMatch(/success|successful|confirmed!|paid/);
    await app.close();
  });
});
