import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { FakeMonnify, signWebhook } from './fakes/monnify.js';
import {
  bearer,
  buildTestApp,
  createUser,
  fakeVerifyToken,
  prisma,
  resetDb,
  testConfig,
} from './helpers.js';

const TOTAL = 2_000_000;

describe('POST /webhooks/monnify', () => {
  let app: FastifyInstance;
  let monnify: FakeMonnify;
  let adaId: string;

  async function createOrder() {
    return prisma.order.create({
      data: {
        customerId: adaId,
        fulfilment: 'DELIVERY',
        contactPhone: '+2348031234567',
        subtotalKobo: TOTAL - 150_000,
        deliveryFeeKobo: 150_000,
        totalKobo: TOTAL,
        paymentDueAt: new Date(Date.now() + 30 * 60_000),
      },
    });
  }

  /** Places an order and starts a card checkout; returns the references Monnify knows. */
  async function startCheckout() {
    const order = await createOrder();
    const res = await app.inject({
      method: 'POST',
      url: `/orders/${order.id}/payments/card`,
      headers: bearer('ada'),
    });
    expect(res.statusCode, res.body).toBe(201);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
    return {
      orderId: order.id,
      paymentId: payment.id,
      paymentReference: payment.paymentReference!,
      transactionReference: payment.providerRef!,
    };
  }

  const successEvent = (
    refs: { paymentReference: string; transactionReference: string },
    amountPaid = '20000.00',
  ) => ({
    eventType: 'SUCCESSFUL_TRANSACTION',
    eventData: {
      transactionReference: refs.transactionReference,
      paymentReference: refs.paymentReference,
      amountPaid,
      totalPayable: amountPaid,
      paymentStatus: 'PAID',
      currency: 'NGN',
      paymentMethod: 'CARD',
      paidOn: '21/12/2026 3:43:21 PM',
    },
  });

  /** Sends a webhook exactly like Monnify: raw JSON + HMAC-SHA512 of those bytes. */
  const sendWebhook = (
    body: object | string,
    { signature, target = app }: { signature?: string | null; target?: FastifyInstance } = {},
  ) => {
    const raw = typeof body === 'string' ? body : JSON.stringify(body);
    const sig = signature === undefined ? signWebhook(raw) : signature;
    return target.inject({
      method: 'POST',
      url: '/webhooks/monnify',
      headers: {
        'content-type': 'application/json',
        ...(sig === null ? {} : { 'monnify-signature': sig }),
      },
      payload: raw,
    });
  };

  const state = async (orderId: string) => {
    const order = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        statusHistory: true,
        payments: { include: { events: { orderBy: { createdAt: 'asc' } } } },
      },
    });
    return {
      orderStatus: order.status,
      history: order.statusHistory.map((h) => `${h.fromStatus}->${h.toStatus}`),
      payment: order.payments[0]!,
      events: order.payments[0]!.events.map((e) => e.type),
    };
  };

  beforeAll(async () => {
    monnify = new FakeMonnify();
    app = await buildTestApp({ monnify });
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    adaId = (await createUser('ada')).id;
  });

  describe('PAY-01: a verified card payment confirms the order', () => {
    it('confirms after re-checking with Monnify, with history and a PROVIDER_SUCCEEDED event', async () => {
      const refs = await startCheckout();
      monnify.markPaid(refs.transactionReference);
      monnify.statusChecks.length = 0;

      const res = await sendWebhook(successEvent(refs));

      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toEqual({ received: true, result: 'confirmed' });
      expect(monnify.statusChecks).toEqual([refs.transactionReference]); // asked Monnify
      const s = await state(refs.orderId);
      expect(s.orderStatus).toBe('CONFIRMED');
      expect(s.history).toEqual(['PENDING_PAYMENT->CONFIRMED']);
      expect(s.payment).toMatchObject({ status: 'SUCCEEDED', needsReview: false });
      expect(s.payment.confirmedAt).toBeInstanceOf(Date);
      expect(s.payment.confirmedById).toBeNull(); // confirmed by Monnify, not a person
      expect(s.events).toEqual(['CREATED', 'PROVIDER_SUCCEEDED']);
    });

    it('does NOT confirm when Monnify says the payment is not paid (webhook body is not trusted)', async () => {
      const refs = await startCheckout(); // Monnify still says PENDING
      const res = await sendWebhook(successEvent(refs));

      expect(res.statusCode).toBe(200);
      expect(res.json().result).toBe('pending');
      const s = await state(refs.orderId);
      expect(s.orderStatus).toBe('PENDING_PAYMENT');
      expect(s.payment.status).toBe('PENDING');
      // Not remembered: a later delivery (once Monnify really shows PAID) still counts.
      expect(await prisma.processedWebhook.count()).toBe(0);
      monnify.markPaid(refs.transactionReference);
      expect((await sendWebhook(successEvent(refs))).json().result).toBe('confirmed');
    });

    it("the webhook's amount is ignored: Monnify's status decides", async () => {
      const refs = await startCheckout();
      monnify.markPaid(refs.transactionReference);
      // Body claims a tiny amount, but Monnify's status shows the full amount: confirmed.
      const res = await sendWebhook(successEvent(refs, '1.00'));
      expect(res.json().result).toBe('confirmed');
    });

    it('Monnify status API down: 503 so Monnify retries, nothing recorded; the retry confirms', async () => {
      const refs = await startCheckout();
      monnify.markPaid(refs.transactionReference);
      monnify.failNext();

      const first = await sendWebhook(successEvent(refs));
      expect(first.statusCode).toBe(503);
      expect((await state(refs.orderId)).orderStatus).toBe('PENDING_PAYMENT');
      expect(await prisma.processedWebhook.count()).toBe(0);

      const retry = await sendWebhook(successEvent(refs));
      expect(retry.json().result).toBe('confirmed');
    });
  });

  describe('PAY-04: forged webhooks are rejected and logged', () => {
    it.each([
      ['a wrong signature', 'ab'.repeat(64)],
      ['a missing signature', null],
      ['a malformed signature', 'not-hex'],
    ])(
      '%s: 401, WEBHOOK_REJECTED logged, order unchanged, Monnify not even asked',
      async (_, sig) => {
        const refs = await startCheckout();
        monnify.markPaid(refs.transactionReference);
        monnify.statusChecks.length = 0;

        const res = await sendWebhook(successEvent(refs), { signature: sig });

        expect(res.statusCode).toBe(401);
        expect(res.json()).toMatchObject({ message: 'Invalid signature' });
        expect(monnify.statusChecks).toEqual([]);
        expect((await state(refs.orderId)).orderStatus).toBe('PENDING_PAYMENT');
        const rejected = await prisma.paymentEvent.findMany({
          where: { type: 'WEBHOOK_REJECTED' },
        });
        expect(rejected).toHaveLength(1);
        expect(rejected[0]).toMatchObject({ paymentId: null });
        expect(rejected[0]!.note).toMatch(sig === null ? /Missing monnify-signature/ : /Invalid/);
      },
    );

    it('a body changed after signing is rejected (signature is over the exact bytes)', async () => {
      const refs = await startCheckout();
      const raw = JSON.stringify(successEvent(refs));
      const signature = signWebhook(raw);
      const tampered = raw.replace('20000.00', '20000.01');
      const res = await sendWebhook(tampered, { signature });
      expect(res.statusCode).toBe(401);
    });

    it('signed but not JSON: 400', async () => {
      const res = await sendWebhook('this is not json');
      expect(res.statusCode).toBe(400);
    });

    it('IP allow-list: other addresses get 403 (and it is logged); listed ones are accepted', async () => {
      const locked = await buildApp({
        config: { ...testConfig, MONNIFY_WEBHOOK_IPS: ['35.242.133.146'] },
        prisma,
        verifyToken: fakeVerifyToken,
        monnify,
      });
      const body = JSON.stringify({ eventType: 'SETTLEMENT', eventData: {} });
      const send = (remoteAddress: string) =>
        locked.inject({
          method: 'POST',
          url: '/webhooks/monnify',
          remoteAddress,
          headers: { 'content-type': 'application/json', 'monnify-signature': signWebhook(body) },
          payload: body,
        });

      expect((await send('203.0.113.7')).statusCode).toBe(403);
      expect(await prisma.paymentEvent.count({ where: { type: 'WEBHOOK_REJECTED' } })).toBe(1);
      expect((await send('35.242.133.146')).statusCode).toBe(200);
      await locked.close();
    });
  });

  describe('PAY-05: duplicates and retries are processed once', () => {
    it('the same webhook twice: confirmed once, one history row, one success event', async () => {
      const refs = await startCheckout();
      monnify.markPaid(refs.transactionReference);

      const first = await sendWebhook(successEvent(refs));
      const second = await sendWebhook(successEvent(refs));

      expect(first.json().result).toBe('confirmed');
      expect(second.statusCode).toBe(200);
      expect(second.json().result).toBe('duplicate');
      const s = await state(refs.orderId);
      expect(s.history).toEqual(['PENDING_PAYMENT->CONFIRMED']);
      expect(s.events).toEqual(['CREATED', 'PROVIDER_SUCCEEDED']);
      expect(await prisma.processedWebhook.count()).toBe(1);
    });

    it('five deliveries at the same moment still confirm exactly once', async () => {
      const refs = await startCheckout();
      monnify.markPaid(refs.transactionReference);

      const results = await Promise.all(
        Array.from({ length: 5 }, () => sendWebhook(successEvent(refs))),
      );

      expect(results.every((r) => r.statusCode === 200)).toBe(true);
      expect(results.filter((r) => r.json().result === 'confirmed')).toHaveLength(1);
      const s = await state(refs.orderId);
      expect(s.history).toEqual(['PENDING_PAYMENT->CONFIRMED']);
      expect(s.events.filter((e) => e === 'PROVIDER_SUCCEEDED')).toHaveLength(1);
    });
  });

  describe('PAY-06: wrong amount or currency is never confirmed', () => {
    it.each([
      ['less than the total', { amountPaidKobo: TOTAL - 1 }],
      ['more than the total', { amountPaidKobo: TOTAL + 100 }],
      ['another currency', { currency: 'USD' }],
      ['partially paid', { paymentStatus: 'PARTIALLY_PAID', amountPaidKobo: TOTAL / 2 }],
    ])('%s: AMOUNT_MISMATCH logged, needs review, order not confirmed', async (_, patch) => {
      const refs = await startCheckout();
      monnify.markPaid(refs.transactionReference);
      monnify.setStatus(refs.transactionReference, patch);

      const res = await sendWebhook(successEvent(refs));

      expect(res.json().result).toBe('mismatch');
      const s = await state(refs.orderId);
      expect(s.orderStatus).toBe('PENDING_PAYMENT');
      expect(s.payment).toMatchObject({ status: 'PENDING', needsReview: true });
      expect(s.events).toEqual(['CREATED', 'AMOUNT_MISMATCH']);
      expect(s.history).toEqual([]);
    });

    it("a status for someone else's reference is not accepted", async () => {
      const refs = await startCheckout();
      monnify.markPaid(refs.transactionReference);
      monnify.setStatus(refs.transactionReference, { paymentReference: 'UG-99-other' });
      expect((await sendWebhook(successEvent(refs))).json().result).toBe('mismatch');
      expect((await state(refs.orderId)).orderStatus).toBe('PENDING_PAYMENT');
    });

    it("Monnify's REJECTED_PAYMENT (wrong amount sent to the account) is logged for review", async () => {
      const refs = await startCheckout();
      const res = await sendWebhook({
        eventType: 'REJECTED_PAYMENT',
        eventData: { ...successEvent(refs).eventData, amountPaid: '15000.00' },
      });
      expect(res.json().result).toBe('mismatch');
      const s = await state(refs.orderId);
      expect(s.orderStatus).toBe('PENDING_PAYMENT');
      expect(s.payment.needsReview).toBe(true);
      const mismatch = await prisma.paymentEvent.findFirstOrThrow({
        where: { type: 'AMOUNT_MISMATCH' },
      });
      expect(mismatch.amountKobo).toBe(1_500_000);
    });
  });

  describe('PAY-08: payment for a cancelled order is kept for a refund, never fulfilled', () => {
    it('cancelled order: payment SUCCEEDED + needs review + LATE_PAYMENT; order stays CANCELLED', async () => {
      const refs = await startCheckout();
      await prisma.order.update({ where: { id: refs.orderId }, data: { status: 'CANCELLED' } });
      monnify.markPaid(refs.transactionReference);

      const res = await sendWebhook(successEvent(refs));

      expect(res.json().result).toBe('late');
      const s = await state(refs.orderId);
      expect(s.orderStatus).toBe('CANCELLED');
      expect(s.history).toEqual([]);
      expect(s.payment).toMatchObject({ status: 'SUCCEEDED', needsReview: true });
      expect(s.events).toEqual(['CREATED', 'PROVIDER_SUCCEEDED', 'LATE_PAYMENT']);
    });

    it('a second payment for an already-paid order is flagged, not fulfilled twice', async () => {
      const first = await startCheckout();
      // A second checkout for the same order (e.g. the first link was about to expire).
      await prisma.payment.update({
        where: { id: first.paymentId },
        data: { expiresAt: new Date(Date.now() + 60_000) },
      });
      const res = await app.inject({
        method: 'POST',
        url: `/orders/${first.orderId}/payments/card`,
        headers: bearer('ada'),
      });
      expect(res.statusCode).toBe(201);
      const secondPayment = await prisma.payment.findFirstOrThrow({
        where: { orderId: first.orderId, NOT: { id: first.paymentId } },
      });
      const second = {
        paymentReference: secondPayment.paymentReference!,
        transactionReference: secondPayment.providerRef!,
      };

      monnify.markPaid(first.transactionReference);
      monnify.markPaid(second.transactionReference);
      expect((await sendWebhook(successEvent(first))).json().result).toBe('confirmed');
      expect((await sendWebhook(successEvent(second))).json().result).toBe('late');

      const history = await prisma.orderStatusHistory.findMany({
        where: { orderId: first.orderId },
      });
      expect(history).toHaveLength(1);
      const extra = await prisma.payment.findUniqueOrThrow({ where: { id: secondPayment.id } });
      expect(extra).toMatchObject({ status: 'SUCCEEDED', needsReview: true });
    });
  });

  describe('PAY-10: refund webhooks', () => {
    async function latePayment() {
      const refs = await startCheckout();
      await prisma.order.update({ where: { id: refs.orderId }, data: { status: 'CANCELLED' } });
      monnify.markPaid(refs.transactionReference);
      await sendWebhook(successEvent(refs));
      return refs;
    }
    const refundEvent = (eventType: string, transactionReference: string) => ({
      eventType,
      eventData: {
        transactionReference,
        refundReference: 'RF-1',
        refundAmount: 20000,
        refundStatus: eventType === 'SUCCESSFUL_REFUND' ? 'COMPLETED' : 'FAILED',
      },
    });

    it('a completed refund marks the payment REFUNDED; the order is not touched', async () => {
      const refs = await latePayment();
      const res = await sendWebhook(refundEvent('SUCCESSFUL_REFUND', refs.transactionReference));

      expect(res.json().result).toBe('refunded');
      const s = await state(refs.orderId);
      expect(s.orderStatus).toBe('CANCELLED');
      expect(s.payment.status).toBe('REFUNDED');
      expect(s.events.at(-1)).toBe('REFUNDED');

      // Repeat delivery: ignored.
      const again = await sendWebhook(refundEvent('SUCCESSFUL_REFUND', refs.transactionReference));
      expect(again.json().result).toBe('duplicate');
      expect((await state(refs.orderId)).events.filter((e) => e === 'REFUNDED')).toHaveLength(1);
    });

    it('a refunded payment is never confirmed again by a late success webhook', async () => {
      const refs = await latePayment();
      await sendWebhook(refundEvent('SUCCESSFUL_REFUND', refs.transactionReference));
      await prisma.processedWebhook.deleteMany(); // even if the success event came again
      const res = await sendWebhook(successEvent(refs));
      expect(res.json().result).toBe('already');
      const s = await state(refs.orderId);
      expect(s.orderStatus).toBe('CANCELLED');
      expect(s.payment.status).toBe('REFUNDED');
    });

    it('a failed refund is logged and flagged for review', async () => {
      const refs = await latePayment();
      const res = await sendWebhook(refundEvent('FAILED_REFUND', refs.transactionReference));
      expect(res.json().result).toBe('refund-failed');
      const s = await state(refs.orderId);
      expect(s.payment).toMatchObject({ status: 'SUCCEEDED', needsReview: true });
      expect(s.events.at(-1)).toBe('REFUND_FAILED');
    });
  });

  describe('other events', () => {
    it('a payment we never created is acknowledged and changes nothing', async () => {
      const res = await sendWebhook(
        successEvent({ paymentReference: 'CHECK-123', transactionReference: 'MNFY|X' }),
      );
      expect(res.json().result).toBe('unknown-payment');
      expect(await prisma.payment.count()).toBe(0);
    });

    it('unrelated event types are acknowledged and ignored', async () => {
      const res = await sendWebhook({ eventType: 'SETTLEMENT', eventData: { amount: 1 } });
      expect(res.statusCode).toBe(200);
      expect(res.json().result).toBe('ignored');
    });

    it('other routes still read JSON normally (raw body is only for the webhook)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/checkout/quote',
        headers: { ...bearer('ada'), 'content-type': 'application/json' },
        payload: JSON.stringify({ items: 'not-a-list', addressId: 'x' }),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().message).toBe('Validation failed');
    });
  });
});
