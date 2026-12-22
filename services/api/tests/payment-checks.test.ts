import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { OrderStatus } from '../src/generated/prisma/enums.js';
import {
  backoffMs,
  expireUnpaidOrders,
  reconcileCardPayments,
  startReconciler,
} from '../src/payments/reconciler.js';
import { paymentState } from '../src/routes/payments.js';
import { FakeMonnify, signWebhook } from './fakes/monnify.js';
import { bearer, buildTestApp, createUser, prisma, resetDb } from './helpers.js';

const MIN = 60_000;
const TOTAL = 2_000_000;

describe('checking payments with Monnify', () => {
  let app: FastifyInstance;
  let monnify: FakeMonnify;
  let adaId: string;
  const log = { info: () => {}, warn: () => {}, error: () => {} };
  const deps = () => ({ prisma, monnify, log, config: { PAYMENT_WINDOW_MINUTES: 30 } });
  const later = (minutes: number) => new Date(Date.now() + minutes * MIN);

  const createOrder = () =>
    prisma.order.create({
      data: {
        customerId: adaId,
        fulfilment: 'DELIVERY',
        contactPhone: '+2348031234567',
        subtotalKobo: TOTAL,
        totalKobo: TOTAL,
        paymentDueAt: later(30),
      },
    });

  async function startCheckout(orderId?: string) {
    const id = orderId ?? (await createOrder()).id;
    const res = await app.inject({
      method: 'POST',
      url: `/orders/${id}/payments/card`,
      headers: bearer('ada'),
    });
    expect(res.statusCode, res.body).toBe(201);
    const payment = await prisma.payment.findFirstOrThrow({
      where: { paymentReference: res.json().paymentReference },
    });
    return { orderId: id, paymentId: payment.id, ref: payment.providerRef! };
  }

  const getStatus = (orderId: string, uid = 'ada') =>
    app.inject({ method: 'GET', url: `/orders/${orderId}/payment-status`, headers: bearer(uid) });

  const orderOf = (id: string) =>
    prisma.order.findUniqueOrThrow({
      where: { id },
      include: {
        statusHistory: true,
        payments: { include: { events: { orderBy: { createdAt: 'asc' } } } },
      },
    });

  /** The app may ask again: pretend the 3-second pause between checks has passed. */
  const allowNextCheck = () => prisma.payment.updateMany({ data: { lastCheckedAt: null } });

  beforeAll(async () => {
    monnify = new FakeMonnify();
    app = await buildTestApp({ monnify });
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    monnify.down = false;
    monnify.statusChecks.length = 0;
    adaId = (await createUser('ada')).id;
    await createUser('bob');
  });

  describe('GET /orders/:id/payment-status', () => {
    it('PAY-03: webhook never came: the check on return confirms the order', async () => {
      const { orderId, ref } = await startCheckout();
      monnify.markPaid(ref);

      const res = await getStatus(orderId);

      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({
        state: 'PAID',
        verified: true,
        order: { status: 'CONFIRMED', totalKobo: TOTAL },
        payment: { method: 'CARD', status: 'SUCCEEDED' },
      });
      const order = await orderOf(orderId);
      expect(order.statusHistory).toHaveLength(1);
      expect(order.payments[0]!.events.map((e) => e.type)).toEqual([
        'CREATED',
        'PROVIDER_SUCCEEDED',
      ]);
    });

    it('status check and webhook at the same moment confirm exactly once', async () => {
      const { orderId, ref } = await startCheckout();
      monnify.markPaid(ref);
      const payment = await prisma.payment.findFirstOrThrow();
      const raw = JSON.stringify({
        eventType: 'SUCCESSFUL_TRANSACTION',
        eventData: { transactionReference: ref, paymentReference: payment.paymentReference },
      });
      const webhook = () =>
        app.inject({
          method: 'POST',
          url: '/webhooks/monnify',
          headers: { 'content-type': 'application/json', 'monnify-signature': signWebhook(raw) },
          payload: raw,
        });

      const results = await Promise.all([getStatus(orderId), webhook(), getStatus(orderId)]);

      expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200]);
      const order = await orderOf(orderId);
      expect(order.status).toBe('CONFIRMED');
      expect(order.statusHistory).toHaveLength(1);
      const types = order.payments[0]!.events.map((e) => e.type);
      expect(types).toEqual(['CREATED', 'PROVIDER_SUCCEEDED']);
    });

    it('not paid yet: PENDING. Nothing started: UNPAID', async () => {
      const { orderId } = await startCheckout();
      expect((await getStatus(orderId)).json()).toMatchObject({ state: 'PENDING', verified: true });
      const fresh = await createOrder();
      expect((await getStatus(fresh.id)).json()).toMatchObject({ state: 'UNPAID', payment: null });
    });

    it('a declined card is FAILED, and paying again on the same page still confirms', async () => {
      const { orderId, ref } = await startCheckout();
      monnify.setStatus(ref, { paymentStatus: 'FAILED' });
      expect((await getStatus(orderId)).json().state).toBe('FAILED');

      monnify.markPaid(ref);
      await allowNextCheck();
      expect((await getStatus(orderId)).json().state).toBe('PAID');
    });

    it('PAY-09: Monnify unreachable: says PENDING and unverified, never paid', async () => {
      const { orderId, ref } = await startCheckout();
      monnify.markPaid(ref);
      monnify.down = true;
      expect((await getStatus(orderId)).json()).toMatchObject({
        state: 'PENDING',
        verified: false,
        order: { status: 'PENDING_PAYMENT' },
      });
    });

    it('a wrong amount shows REVIEW, not paid', async () => {
      const { orderId, ref } = await startCheckout();
      monnify.markPaid(ref);
      monnify.setStatus(ref, { amountPaidKobo: TOTAL - 100 });
      expect((await getStatus(orderId)).json()).toMatchObject({
        state: 'REVIEW',
        order: { status: 'PENDING_PAYMENT' },
      });
    });

    it('fast polling asks Monnify only once every few seconds', async () => {
      const { orderId } = await startCheckout();
      await Promise.all([getStatus(orderId), getStatus(orderId), getStatus(orderId)]);
      expect(monnify.statusChecks).toHaveLength(1);
    });

    it("AUTH-03: another customer's order is 404 and Monnify is not asked", async () => {
      const { orderId } = await startCheckout();
      expect((await getStatus(orderId, 'bob')).statusCode).toBe(404);
      const anonymous = await app.inject({
        method: 'GET',
        url: `/orders/${orderId}/payment-status`,
      });
      expect(anonymous.statusCode).toBe(401);
      expect(monnify.statusChecks).toHaveLength(0);
    });
  });

  describe('PAY-09: background check', () => {
    it('confirms a paid order whose webhook never came', async () => {
      const { orderId, ref } = await startCheckout();
      monnify.markPaid(ref);
      expect(await reconcileCardPayments(deps(), later(2))).toBe(1);
      expect((await orderOf(orderId)).status).toBe('CONFIRMED');
    });

    it('while Monnify is down nothing is marked paid or failed; it confirms once it is back', async () => {
      const { orderId, ref } = await startCheckout();
      monnify.markPaid(ref);
      monnify.down = true;
      await reconcileCardPayments(deps(), later(2));
      const during = await orderOf(orderId);
      expect(during.status).toBe('PENDING_PAYMENT');
      expect(during.payments[0]!.status).toBe('PENDING');

      monnify.down = false;
      await reconcileCardPayments(deps(), later(4));
      expect((await orderOf(orderId)).status).toBe('CONFIRMED');
    });

    it('backs off: 1, 2, 4 ... up to 60 minutes between checks', async () => {
      expect([0, 1, 2, 5, 6, 50].map((n) => backoffMs(n) / MIN)).toEqual([1, 2, 4, 32, 60, 60]);
      await startCheckout();
      const checksAt = async (minute: number) => reconcileCardPayments(deps(), later(minute));
      expect(await checksAt(2)).toBe(1); // next check 1 minute later
      expect(await checksAt(2.5)).toBe(0);
      expect(await checksAt(3.1)).toBe(1); // next check 2 minutes later
      expect(await checksAt(4.5)).toBe(0);
      expect(await checksAt(5.2)).toBe(1);
    });

    it('two API instances at once check each payment only once', async () => {
      await startCheckout();
      const now = later(2);
      const counts = await Promise.all([
        reconcileCardPayments(deps(), now),
        reconcileCardPayments(deps(), now),
      ]);
      expect(counts.reduce((a, b) => a + b)).toBe(1);
    });

    it('skips payments younger than a minute or older than 24 hours', async () => {
      await startCheckout();
      expect(await reconcileCardPayments(deps(), new Date())).toBe(0);
      expect(await reconcileCardPayments(deps(), later(25 * 60))).toBe(0);
    });

    it("finds a payment by our reference when Monnify's was never saved", async () => {
      const { orderId, paymentId, ref } = await startCheckout();
      await prisma.payment.update({ where: { id: paymentId }, data: { providerRef: null } });
      monnify.markPaid(ref);
      await reconcileCardPayments(deps(), later(2));
      const order = await orderOf(orderId);
      expect(order.status).toBe('CONFIRMED');
      expect(order.payments[0]!.providerRef).toBe(ref);
    });
  });

  describe('PAY-07: unpaid orders expire', () => {
    it('cancels an order past its deadline, once, with a history note', async () => {
      const order = await createOrder();
      expect(await expireUnpaidOrders(deps(), later(29))).toBe(0);
      expect(await expireUnpaidOrders(deps(), later(33))).toBe(1);
      expect(await expireUnpaidOrders(deps(), later(34))).toBe(0);
      const after = await orderOf(order.id);
      expect(after.status).toBe('CANCELLED');
      expect(after.statusHistory).toEqual([
        expect.objectContaining({
          fromStatus: 'PENDING_PAYMENT',
          toStatus: 'CANCELLED',
          note: 'Cancelled automatically: payment not received in time',
        }),
      ]);
      expect((await getStatus(order.id)).json().state).toBe('CANCELLED');
    });

    it('stays open while the 40-minute card link works, then is cancelled', async () => {
      const { orderId } = await startCheckout();
      expect(await expireUnpaidOrders(deps(), later(39))).toBe(0);
      expect(await expireUnpaidOrders(deps(), later(43))).toBe(1);
      expect((await orderOf(orderId)).status).toBe('CANCELLED');
    });

    it('asks Monnify first: an overdue order that WAS paid is confirmed, not cancelled', async () => {
      const { orderId, ref } = await startCheckout();
      monnify.markPaid(ref);
      expect(await expireUnpaidOrders(deps(), later(300))).toBe(0);
      expect((await orderOf(orderId)).status).toBe('CONFIRMED');
    });

    it('Monnify down: waits instead of cancelling a maybe-paid order (up to 24 hours)', async () => {
      const { orderId } = await startCheckout();
      monnify.down = true;
      expect(await expireUnpaidOrders(deps(), later(60))).toBe(0);
      expect((await orderOf(orderId)).status).toBe('PENDING_PAYMENT');
      expect(await expireUnpaidOrders(deps(), later(26 * 60))).toBe(1);
    });

    it('never touches paid orders', async () => {
      const order = await createOrder();
      await prisma.order.update({ where: { id: order.id }, data: { status: 'PREPARING' } });
      expect(await expireUnpaidOrders(deps(), later(600))).toBe(0);
    });

    it('PAY-08: money that arrives after the cancellation is kept for a refund', async () => {
      const { orderId, ref } = await startCheckout();
      await expireUnpaidOrders(deps(), later(43));
      monnify.markPaid(ref);
      await reconcileCardPayments(deps(), later(50));
      const order = await orderOf(orderId);
      expect(order.status).toBe('CANCELLED');
      expect(order.payments[0]).toMatchObject({ status: 'SUCCEEDED', needsReview: true });
      expect(order.payments[0]!.events.at(-1)!.type).toBe('LATE_PAYMENT');
      expect((await getStatus(orderId)).json().state).toBe('REVIEW');
    });
  });

  it('the timer runs at once and stops cleanly', async () => {
    const order = await createOrder();
    await prisma.order.update({ where: { id: order.id }, data: { paymentDueAt: later(-5) } });
    const stop = startReconciler(deps(), 60 * MIN);
    await expect.poll(async () => (await orderOf(order.id)).status).toBe('CANCELLED');
    await stop();
  });
});

describe('paymentState', () => {
  const p = (status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED', needsReview = false) => ({
    status,
    needsReview,
  });
  it.each<[OrderStatus, ReturnType<typeof p>[], string]>([
    ['PENDING_PAYMENT', [], 'UNPAID'],
    ['PENDING_PAYMENT', [p('PENDING'), p('FAILED')], 'PENDING'],
    ['PENDING_PAYMENT', [p('FAILED'), p('FAILED')], 'FAILED'],
    ['PENDING_PAYMENT', [p('PENDING', true)], 'REVIEW'],
    ['CONFIRMED', [p('SUCCEEDED')], 'PAID'],
    ['OUT_FOR_DELIVERY', [p('SUCCEEDED', true)], 'PAID'],
    ['CANCELLED', [p('PENDING')], 'CANCELLED'],
    ['CANCELLED', [p('SUCCEEDED', true)], 'REVIEW'],
    ['CANCELLED', [p('REFUNDED', true)], 'REFUNDED'],
  ])('%s with %j is %s', (status, payments, expected) => {
    expect(paymentState(status, payments)).toBe(expected);
  });
});
