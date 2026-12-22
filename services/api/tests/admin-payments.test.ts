import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MonnifyError } from '../src/payments/monnify.js';
import { FakeMonnify, signWebhook } from './fakes/monnify.js';
import { bearer, buildTestApp, createUser, prisma, resetDb } from './helpers.js';

const TOTAL = 2_000_000;

describe('admin: payments on orders, review and refunds', () => {
  let app: FastifyInstance;
  let monnify: FakeMonnify;
  let adaId: string;
  let managerId: string;

  const call = (method: 'GET' | 'POST', url: string, uid: string, payload?: object) =>
    app.inject({ method, url, headers: bearer(uid), ...(payload && { payload }) });

  const createOrder = () =>
    prisma.order.create({
      data: {
        customerId: adaId,
        fulfilment: 'DELIVERY',
        contactPhone: '+2348031234567',
        subtotalKobo: TOTAL,
        totalKobo: TOTAL,
        paymentDueAt: new Date(Date.now() + 30 * 60_000),
      },
    });

  /** A card payment that arrived after the order was cancelled (needs a refund). */
  async function latePayment() {
    const order = await createOrder();
    expect((await call('POST', `/orders/${order.id}/payments/card`, 'ada')).statusCode).toBe(201);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
    await prisma.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
    monnify.markPaid(payment.providerRef!);
    await call('GET', `/orders/${order.id}/payment-status`, 'ada');
    return { orderId: order.id, paymentId: payment.id, ref: payment.providerRef! };
  }

  const refundWebhook = (transactionReference: string, refundReference: string) => {
    const raw = JSON.stringify({
      eventType: 'SUCCESSFUL_REFUND',
      eventData: { transactionReference, refundReference, refundAmount: 20000 },
    });
    return app.inject({
      method: 'POST',
      url: '/webhooks/monnify',
      headers: { 'content-type': 'application/json', 'monnify-signature': signWebhook(raw) },
      payload: raw,
    });
  };

  const eventsOf = async (paymentId: string) =>
    (
      await prisma.paymentEvent.findMany({ where: { paymentId }, orderBy: { createdAt: 'asc' } })
    ).map((e) => e.type);

  beforeAll(async () => {
    monnify = new FakeMonnify();
    app = await buildTestApp({ monnify });
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    monnify.refunds.length = 0;
    monnify.refundStatus = 'PENDING';
    adaId = (await createUser('ada')).id;
    managerId = (await createUser('boss', 'MANAGER')).id;
    await prisma.user.update({ where: { id: managerId }, data: { name: 'Mama Boss' } });
    await createUser('cook', 'KITCHEN');
    await createUser('dispatch', 'DISPATCHER');
  });

  describe('order detail and list', () => {
    it('managers see references, who did what, and the full log', async () => {
      const { orderId } = await latePayment();
      const res = await call('GET', `/admin/orders/${orderId}`, 'boss');
      const [payment] = res.json().order.payments;
      expect(payment).toMatchObject({
        method: 'CARD',
        provider: 'MONNIFY',
        status: 'SUCCEEDED',
        amountKobo: TOTAL,
        paymentReference: expect.stringMatching(/^UG-1-/),
        providerRef: 'MNFY|FAKE|1',
        needsReview: true,
        refundBlockedBecause: null,
      });
      expect(payment.events.map((e: { type: string }) => e.type)).toEqual([
        'CREATED',
        'PROVIDER_SUCCEEDED',
        'LATE_PAYMENT',
      ]);
    });

    it('kitchen and dispatch see only whether it is paid', async () => {
      const { orderId } = await latePayment();
      for (const uid of ['cook', 'dispatch']) {
        const [payment] = (await call('GET', `/admin/orders/${orderId}`, uid)).json().order
          .payments;
        expect(Object.keys(payment).sort()).toEqual(['createdAt', 'id', 'method', 'status']);
      }
    });

    it('the list shows each order’s latest payment and a review flag', async () => {
      await latePayment();
      await createOrder();
      const { orders } = (await call('GET', '/admin/orders', 'cook')).json();
      expect(orders[0]).toMatchObject({ number: 2, payment: null, needsReview: false });
      expect(orders[1]).toMatchObject({
        number: 1,
        payment: { method: 'CARD', status: 'SUCCEEDED' },
        needsReview: true,
      });
    });
  });

  describe('needs review', () => {
    it('lists flagged payments with their order; a manager notes and clears them', async () => {
      const { paymentId } = await latePayment();
      const list = (await call('GET', '/admin/payments/review', 'boss')).json().payments;
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({
        id: paymentId,
        order: { number: 1, status: 'CANCELLED', customer: { email: 'ada@example.com' } },
      });

      const res = await call('POST', `/admin/payments/${paymentId}/review`, 'boss', {
        note: 'Called Ada, refunded by phone transfer',
      });
      expect(res.statusCode, res.body).toBe(200);
      const after = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
      expect(after).toMatchObject({
        needsReview: false,
        reviewNote: 'Called Ada, refunded by phone transfer',
        reviewedById: managerId,
      });
      expect((await eventsOf(paymentId)).at(-1)).toBe('REVIEWED');
      expect((await call('GET', '/admin/payments/review', 'boss')).json().payments).toEqual([]);

      const again = await call('POST', `/admin/payments/${paymentId}/review`, 'boss', {
        note: 'again',
      });
      expect(again.statusCode).toBe(409);
      expect(again.json().code).toBe('NOT_IN_REVIEW');
    });

    it('needs a real note; managers only', async () => {
      const { paymentId } = await latePayment();
      expect(
        (await call('POST', `/admin/payments/${paymentId}/review`, 'boss', { note: ' ' }))
          .statusCode,
      ).toBe(400);
      for (const uid of ['ada', 'cook', 'dispatch']) {
        expect((await call('GET', '/admin/payments/review', uid)).statusCode).toBe(403);
        const res = await call('POST', `/admin/payments/${paymentId}/review`, uid, {
          note: 'sneaky',
        });
        expect(res.statusCode).toBe(403);
      }
    });
  });

  describe('PAY-10: refunds', () => {
    it('refunds a late card payment once; Monnify’s webhook then marks it REFUNDED', async () => {
      const { orderId, paymentId, ref } = await latePayment();
      const res = await call('POST', `/admin/payments/${paymentId}/refund`, 'boss');

      expect(res.statusCode, res.body).toBe(200);
      const { refundReference } = res.json().refund;
      expect(refundReference).toMatch(/^RF-1-[0-9a-f]{8}$/);
      expect(monnify.refunds).toEqual([
        expect.objectContaining({ transactionReference: ref, amountKobo: TOTAL, refundReference }),
      ]);
      expect((await eventsOf(paymentId)).at(-1)).toBe('REFUND_REQUESTED');

      // A second click while Monnify is working on it: refused, nothing sent.
      const twice = await call('POST', `/admin/payments/${paymentId}/refund`, 'boss');
      expect(twice.statusCode).toBe(409);
      expect(twice.json().message).toBe('A refund is already in progress');
      expect(monnify.refunds).toHaveLength(1);

      expect((await refundWebhook(ref, refundReference)).json().result).toBe('refunded');
      expect((await refundWebhook(ref, 'RF-other')).json().result).toBe('already');
      const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
      expect(payment.status).toBe('REFUNDED');
      expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
        'CANCELLED',
      );
      const after = await call('POST', `/admin/payments/${paymentId}/refund`, 'boss');
      expect(after.json().message).toBe('Already refunded');
    });

    it('double click at the same moment sends one refund', async () => {
      const { paymentId } = await latePayment();
      const results = await Promise.all([
        call('POST', `/admin/payments/${paymentId}/refund`, 'boss'),
        call('POST', `/admin/payments/${paymentId}/refund`, 'boss'),
      ]);
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      expect(monnify.refunds).toHaveLength(1);
    });

    it('Monnify answers COMPLETED straight away: REFUNDED at once', async () => {
      const { paymentId } = await latePayment();
      monnify.refundStatus = 'COMPLETED';
      await call('POST', `/admin/payments/${paymentId}/refund`, 'boss');
      const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
      expect(payment.status).toBe('REFUNDED');
    });

    it('Monnify refuses (e.g. refunds not enabled): 502, logged, and it can be tried again', async () => {
      const { paymentId } = await latePayment();
      monnify.failNext(new MonnifyError('Monnify: Refunds are not enabled', 400));
      const res = await call('POST', `/admin/payments/${paymentId}/refund`, 'boss');
      expect(res.statusCode).toBe(502);
      expect(res.json()).toMatchObject({
        code: 'REFUND_FAILED',
        message: 'Monnify did not accept the refund: Monnify: Refunds are not enabled',
      });
      expect((await eventsOf(paymentId)).slice(-2)).toEqual(['REFUND_REQUESTED', 'REFUND_FAILED']);
      expect((await call('POST', `/admin/payments/${paymentId}/refund`, 'boss')).statusCode).toBe(
        200,
      );
    });

    it('never refunds the payment that paid for a live order, or a transfer', async () => {
      const order = await createOrder();
      await call('POST', `/orders/${order.id}/payments/card`, 'ada');
      const card = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
      monnify.markPaid(card.providerRef!);
      await call('GET', `/orders/${order.id}/payment-status`, 'ada'); // confirms the order
      const res = await call('POST', `/admin/payments/${card.id}/refund`, 'boss');
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('REFUND_NOT_ALLOWED');

      const pos = await prisma.payment.create({
        data: { orderId: order.id, method: 'TRANSFER', provider: 'POS', amountKobo: TOTAL },
      });
      const posRes = await call('POST', `/admin/payments/${pos.id}/refund`, 'boss');
      expect(posRes.json().message).toBe('Only card payments can be refunded here');
      expect(monnify.refunds).toHaveLength(0);
    });

    it('managers only', async () => {
      const { paymentId } = await latePayment();
      for (const uid of ['ada', 'cook', 'dispatch']) {
        expect((await call('POST', `/admin/payments/${paymentId}/refund`, uid)).statusCode).toBe(
          403,
        );
      }
      expect(monnify.refunds).toHaveLength(0);
    });
  });
});
