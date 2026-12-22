import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { OrderStatus } from '../src/generated/prisma/enums.js';
import { reconcileCardPayments, expireUnpaidOrders } from '../src/payments/reconciler.js';
import { FakeMonnify } from './fakes/monnify.js';
import { bearer, buildTestApp, createUser, prisma, resetDb } from './helpers.js';

const MIN = 60_000;
const TOTAL = 2_000_000;
const ACCOUNT = {
  bankName: 'Moniepoint MFB',
  accountName: 'Usekwu Grill Test',
  accountNumber: '0123456789',
};

describe('bank transfers to the POS account', () => {
  let app: FastifyInstance;
  let monnify: FakeMonnify;
  let adaId: string;
  let managerId: string;

  const call = (
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    uid: string | null,
    payload?: object,
  ) => app.inject({ method, url, headers: uid ? bearer(uid) : {}, ...(payload && { payload }) });
  const setAccount = (body: object = ACCOUNT, uid = 'boss') =>
    call('PUT', '/admin/payment-settings/transfer', uid, body);
  const chooseTransfer = (orderId: string, uid = 'ada') =>
    call('POST', `/orders/${orderId}/payments/transfer`, uid);
  const confirm = (
    orderId: string,
    { ref = 'POS-000123', amountKobo = TOTAL, uid = 'boss' as string | null } = {},
  ) =>
    call('POST', `/admin/orders/${orderId}/confirm-transfer`, uid, {
      posReceiptRef: ref,
      amountKobo,
    });

  const createOrder = (over: { status?: OrderStatus; paymentDueAt?: Date } = {}) =>
    prisma.order.create({
      data: {
        customerId: adaId,
        fulfilment: 'DELIVERY',
        contactPhone: '+2348031234567',
        subtotalKobo: TOTAL,
        totalKobo: TOTAL,
        paymentDueAt: new Date(Date.now() + 30 * MIN),
        ...over,
      },
    });
  async function transferOrder() {
    const order = await createOrder();
    expect((await chooseTransfer(order.id)).statusCode).toBe(201);
    return order.id;
  }
  const orderOf = (id: string) =>
    prisma.order.findUniqueOrThrow({
      where: { id },
      include: {
        statusHistory: true,
        payments: {
          orderBy: { createdAt: 'asc' },
          include: { events: { orderBy: { createdAt: 'asc' } } },
        },
      },
    });

  beforeAll(async () => {
    monnify = new FakeMonnify();
    app = await buildTestApp({ monnify });
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    adaId = (await createUser('ada')).id;
    managerId = (await createUser('boss', 'MANAGER')).id;
    await createUser('bob');
    await createUser('cook', 'KITCHEN');
    await createUser('dispatch', 'DISPATCHER');
    expect((await setAccount()).statusCode).toBe(200);
  });

  describe('bank details', () => {
    it('a manager sets them and customers see them', async () => {
      const res = await setAccount({ ...ACCOUNT, accountNumber: '9876 543 210' });
      expect(res.json().account.accountNumber).toBe('9876543210');
      const seen = await call('GET', '/payment-settings/transfer', 'ada');
      expect(seen.json()).toEqual({ account: { ...ACCOUNT, accountNumber: '9876543210' } });
      const rows = await prisma.businessSetting.findMany();
      expect(rows.every((row) => row.updatedById === managerId)).toBe(true);
    });

    it('only a manager can read or change them in admin; sign-in is required', async () => {
      for (const uid of ['ada', 'cook', 'dispatch']) {
        expect((await setAccount(ACCOUNT, uid)).statusCode).toBe(403);
        expect((await call('GET', '/admin/payment-settings/transfer', uid)).statusCode).toBe(403);
      }
      expect((await call('GET', '/payment-settings/transfer', null)).statusCode).toBe(401);
    });

    it.each([
      { accountNumber: '12345' },
      { accountNumber: '01234567890' },
      { accountNumber: '01234S6789' },
      { bankName: ' ' },
      { accountName: '' },
      { extra: 'x' },
    ])('rejects %j', async (bad) => {
      expect((await setAccount({ ...ACCOUNT, ...bad })).statusCode).toBe(400);
    });

    it('until they are set, transfer is refused with a clear message', async () => {
      await prisma.businessSetting.deleteMany();
      const res = await call('GET', '/payment-settings/transfer', 'ada');
      expect(res.json()).toEqual({ account: null });
      const refused = await chooseTransfer((await createOrder()).id);
      expect(refused.statusCode).toBe(503);
      expect(refused.json().code).toBe('TRANSFER_UNAVAILABLE');
      expect(await prisma.payment.count()).toBe(0);
    });
  });

  describe('POST /orders/:id/payments/transfer', () => {
    it('records a PENDING POS payment, gives 2 hours, and does not confirm the order', async () => {
      const order = await createOrder();
      const res = await chooseTransfer(order.id);

      expect(res.statusCode, res.body).toBe(201);
      expect(res.json()).toMatchObject({
        account: ACCOUNT,
        amountKobo: TOTAL,
        narration: 'Order 1',
      });
      const after = await orderOf(order.id);
      expect(after.status).toBe('PENDING_PAYMENT');
      expect(after.paymentDueAt!.getTime()).toBe(order.createdAt.getTime() + 120 * MIN);
      expect(after.payments).toHaveLength(1);
      expect(after.payments[0]).toMatchObject({
        method: 'TRANSFER',
        provider: 'POS',
        status: 'PENDING',
        amountKobo: TOTAL,
      });
      expect(after.payments[0]!.events.map((e) => e.type)).toEqual(['CREATED']);
    });

    it('asking again (even twice at once) reuses the same payment and adds no time', async () => {
      const order = await createOrder();
      const first = await Promise.all([chooseTransfer(order.id), chooseTransfer(order.id)]);
      expect(first.map((r) => r.statusCode).sort()).toEqual([200, 201]);
      const due = (await orderOf(order.id)).paymentDueAt;
      expect((await chooseTransfer(order.id)).statusCode).toBe(200);
      const after = await orderOf(order.id);
      expect(after.payments).toHaveLength(1);
      expect(after.paymentDueAt).toEqual(due);
    });

    it("AUTH-03: another customer's order is 404", async () => {
      expect((await chooseTransfer((await createOrder()).id, 'bob')).statusCode).toBe(404);
      expect(await prisma.payment.count()).toBe(0);
    });

    it('refuses paid, cancelled and overdue orders', async () => {
      for (const status of ['CONFIRMED', 'CANCELLED'] as const) {
        const res = await chooseTransfer((await createOrder({ status })).id);
        expect(res.json().code).toBe('ORDER_NOT_PAYABLE');
      }
      const overdue = await createOrder({ paymentDueAt: new Date(Date.now() - MIN) });
      expect((await chooseTransfer(overdue.id)).json().code).toBe('PAYMENT_WINDOW_CLOSED');
    });

    it('PAY-07: an unpaid transfer order is cancelled after its 2 hours, not before', async () => {
      const id = await transferOrder();
      const deps = {
        prisma,
        monnify,
        log: { info: () => {}, warn: () => {}, error: () => {} },
        config: { PAYMENT_WINDOW_MINUTES: 30 },
      };
      expect(await expireUnpaidOrders(deps, new Date(Date.now() + 115 * MIN))).toBe(0);
      expect(await expireUnpaidOrders(deps, new Date(Date.now() + 125 * MIN))).toBe(1);
      expect((await orderOf(id)).status).toBe('CANCELLED');
    });
  });

  describe('PAY-02: manager confirms with the POS receipt', () => {
    it('payment SUCCEEDED, order CONFIRMED once, and who/what/when is recorded', async () => {
      const id = await transferOrder();
      const res = await confirm(id, { ref: ' pos-000 123 ' });

      expect(res.statusCode, res.body).toBe(200);
      const order = await orderOf(id);
      expect(order.status).toBe('CONFIRMED');
      expect(order.statusHistory).toEqual([
        expect.objectContaining({
          fromStatus: 'PENDING_PAYMENT',
          toStatus: 'CONFIRMED',
          changedById: managerId,
        }),
      ]);
      expect(order.payments[0]).toMatchObject({
        status: 'SUCCEEDED',
        posReceiptRef: 'POS-000123',
        confirmedById: managerId,
        confirmedAt: expect.any(Date),
      });
      expect(order.payments[0]!.events[1]).toMatchObject({
        type: 'CONFIRMED',
        actorId: managerId,
        posReceiptRef: 'POS-000123',
        amountKobo: TOTAL,
      });
      const status = await call('GET', `/orders/${id}/payment-status`, 'ada');
      expect(status.json()).toMatchObject({ state: 'PAID', payment: { method: 'TRANSFER' } });
    });

    it('only managers: customers, kitchen, dispatch and signed-out people cannot', async () => {
      const id = await transferOrder();
      for (const uid of ['ada', 'cook', 'dispatch']) {
        expect((await confirm(id, { uid })).statusCode).toBe(403);
      }
      expect((await confirm(id, { uid: null })).statusCode).toBe(401);
      expect((await orderOf(id)).status).toBe('PENDING_PAYMENT');
    });

    it('a receipt can be used once: reuse is 409, logged, and the order stays unpaid', async () => {
      const first = await transferOrder();
      const second = await transferOrder();
      await confirm(first, { ref: 'AB-1234' });

      const res = await confirm(second, { ref: 'ab-12 34' }); // same receipt, typed differently

      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({
        code: 'RECEIPT_ALREADY_USED',
        message: 'This receipt reference was already used for order #1.',
      });
      const order = await orderOf(second);
      expect(order.status).toBe('PENDING_PAYMENT');
      expect(order.payments[0]!.status).toBe('PENDING');
      expect(order.payments[0]!.events.at(-1)).toMatchObject({
        type: 'REJECTED',
        actorId: managerId,
        posReceiptRef: 'AB-1234',
        amountKobo: TOTAL,
      });
    });

    it('the same receipt on two orders at the same moment confirms only one', async () => {
      const ids = [await transferOrder(), await transferOrder()];
      const results = await Promise.all(ids.map((id) => confirm(id)));
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      expect(await prisma.order.count({ where: { status: 'CONFIRMED' } })).toBe(1);
      expect(await prisma.paymentEvent.count({ where: { type: 'REJECTED' } })).toBe(1);
    });

    it('two managers confirming one order at the same moment confirm it once', async () => {
      const id = await transferOrder();
      const results = await Promise.all([
        confirm(id, { ref: 'REC-1' }),
        confirm(id, { ref: 'REC-2' }),
      ]);
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      expect((await orderOf(id)).statusHistory).toHaveLength(1);
    });

    it.each([TOTAL - 1, TOTAL + 1, 100])('wrong amount %i: 422 and logged', async (amountKobo) => {
      const id = await transferOrder();
      const res = await confirm(id, { amountKobo });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({
        code: 'TRANSFER_AMOUNT_MISMATCH',
        details: { enteredKobo: amountKobo, expectedKobo: TOTAL },
      });
      const order = await orderOf(id);
      expect(order.status).toBe('PENDING_PAYMENT');
      expect(order.payments[0]!.posReceiptRef).toBeNull();
      expect(order.payments[0]!.events.at(-1)).toMatchObject({
        type: 'REJECTED',
        amountKobo,
        posReceiptRef: 'POS-000123',
      });
      // The receipt was not used up: the right amount still works.
      expect((await confirm(id)).statusCode).toBe(200);
    });

    it('a cancelled order is not revived: 409, logged', async () => {
      const id = await transferOrder();
      await prisma.order.update({ where: { id }, data: { status: 'CANCELLED' } });
      const res = await confirm(id);
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('ORDER_NOT_AWAITING_PAYMENT');
      const order = await orderOf(id);
      expect(order.status).toBe('CANCELLED');
      expect(order.payments[0]!.events.at(-1)!.type).toBe('REJECTED');
    });

    it('an order without a chosen transfer cannot be confirmed; the attempt is logged', async () => {
      const order = await createOrder();
      const res = await confirm(order.id);
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('NO_PENDING_TRANSFER');
      const event = await prisma.paymentEvent.findFirstOrThrow({ where: { type: 'REJECTED' } });
      expect(event).toMatchObject({ paymentId: null, actorId: managerId });
      expect(event.note).toContain('Order #1');
    });

    it('unknown order: 404. Bad input: 400', async () => {
      expect((await confirm('nope')).statusCode).toBe(404);
      const id = await transferOrder();
      for (const ref of ['', 'ab', 'has"quote', 'x'.repeat(65)]) {
        expect((await confirm(id, { ref })).statusCode).toBe(400);
      }
      expect((await confirm(id, { amountKobo: 10.5 })).statusCode).toBe(400);
    });
  });

  it('paid by transfer AND card: the order is fulfilled once and the card payment is flagged', async () => {
    const id = await transferOrder();
    await call('POST', `/orders/${id}/payments/card`, 'ada');
    const card = await prisma.payment.findFirstOrThrow({ where: { provider: 'MONNIFY' } });
    expect((await confirm(id)).statusCode).toBe(200);
    monnify.markPaid(card.providerRef!);
    await reconcileCardPayments(
      {
        prisma,
        monnify,
        log: { info: () => {}, warn: () => {}, error: () => {} },
        config: { PAYMENT_WINDOW_MINUTES: 30 },
      },
      new Date(Date.now() + 2 * MIN),
    );
    const order = await orderOf(id);
    expect(order.status).toBe('CONFIRMED');
    expect(order.statusHistory).toHaveLength(1);
    expect(order.payments.find((p) => p.id === card.id)).toMatchObject({
      status: 'SUCCEEDED',
      needsReview: true,
    });
  });
});
