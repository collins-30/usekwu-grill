import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { isUniqueViolation, type PrismaClient } from '../db.js';
import { HttpError, notFound, parse } from '../http/errors.js';
import { randomBytes } from 'node:crypto';
import { managerPaymentSelect, refundBlocker } from '../payments/admin-view.js';
import { type MonnifyClient, MonnifyError } from '../payments/monnify.js';
import { getTransferAccount, saveTransferAccount } from '../payments/transfer-account.js';
import { currentUser, requireRole } from '../plugins/auth.js';

export const RECEIPT_ALREADY_USED = 'RECEIPT_ALREADY_USED';
export const TRANSFER_AMOUNT_MISMATCH = 'TRANSFER_AMOUNT_MISMATCH';
export const ORDER_NOT_AWAITING_PAYMENT = 'ORDER_NOT_AWAITING_PAYMENT';
export const NO_PENDING_TRANSFER = 'NO_PENDING_TRANSFER';
export const NOT_IN_REVIEW = 'NOT_IN_REVIEW';
export const REFUND_NOT_ALLOWED = 'REFUND_NOT_ALLOWED';
export const REFUND_FAILED = 'REFUND_FAILED';

const ReviewBody = z.strictObject({ note: z.string().trim().min(3).max(500) });

const IdParams = z.object({ id: z.string().min(1) });

/** Spaces and letter case are ignored, so "ab 123" can't be used again as "AB123". */
const receiptRef = z
  .string()
  .max(100)
  .transform((value) => value.replace(/\s+/g, '').toUpperCase())
  .pipe(
    z
      .string()
      .regex(/^[A-Z0-9][A-Z0-9\-_/|.]{3,63}$/, 'Enter the reference printed on the POS receipt'),
  );

const ConfirmBody = z.strictObject({
  posReceiptRef: receiptRef,
  amountKobo: z.number().int().positive().max(2_147_483_647),
});

const AccountBody = z.strictObject({
  bankName: z.string().trim().min(2).max(60),
  accountName: z.string().trim().min(2).max(100),
  accountNumber: z
    .string()
    .transform((value) => value.replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^\d{10}$/, 'Account number must be 10 digits')),
});

interface Rejection {
  paymentId: string | null;
  note: string;
  error: HttpError;
}

/** Manager-only payment actions. Registered under the /admin prefix. */
export const adminPaymentRoutes: FastifyPluginAsync<{
  prisma: PrismaClient;
  monnify?: MonnifyClient;
}> = async (app, { prisma, monnify }) => {
  app.addHook('onRequest', app.authenticate);
  app.addHook('onRequest', requireRole('MANAGER'));

  app.get('/payment-settings/transfer', async () => ({
    account: await getTransferAccount(prisma),
  }));

  app.put('/payment-settings/transfer', async (request) => {
    const account = parse(AccountBody, request.body);
    await saveTransferAccount(prisma, account, currentUser(request).id);
    // Who changed it, but not the new details.
    request.log.info({ managerId: currentUser(request).id }, 'POS bank details changed');
    return { account };
  });

  /**
   * PAY-02: a manager has the POS receipt for a customer's transfer. This is the only way a
   * transfer is marked paid. Every attempt, accepted or refused, is kept as a PaymentEvent.
   */
  app.post('/orders/:id/confirm-transfer', async (request) => {
    const manager = currentUser(request);
    const { id } = parse(IdParams, request.params);
    const { posReceiptRef, amountKobo } = parse(ConfirmBody, request.body);

    const receiptUsed = (paymentId: string | null, orderNumber?: number): Rejection => ({
      paymentId,
      note: `Receipt already used${orderNumber ? ` for order #${orderNumber}` : ''}`,
      error: new HttpError(
        409,
        `This receipt reference was already used${orderNumber ? ` for order #${orderNumber}` : ''}.`,
        undefined,
        RECEIPT_ALREADY_USED,
      ),
    });

    const attempt = () =>
      prisma.$transaction(async (tx): Promise<Rejection | null> => {
        // Lock the order: a card payment or a second manager can't confirm it at the same time.
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
        const order = await tx.order.findUnique({
          where: { id },
          select: {
            number: true,
            status: true,
            totalKobo: true,
            payments: {
              where: { provider: 'POS' },
              orderBy: { createdAt: 'desc' },
              select: { id: true, status: true, amountKobo: true },
            },
          },
        });
        if (!order) throw notFound('Order');
        const pending = order.payments.find((p) => p.status === 'PENDING');
        const paymentId = (pending ?? order.payments[0])?.id ?? null;

        const used = await tx.payment.findUnique({
          where: { posReceiptRef },
          select: { order: { select: { number: true } } },
        });
        if (used) return receiptUsed(paymentId, used.order.number);

        if (order.status !== 'PENDING_PAYMENT') {
          return {
            paymentId,
            note: `Order #${order.number} is ${order.status}, not awaiting payment`,
            error: new HttpError(
              409,
              order.status === 'CANCELLED'
                ? 'This order was cancelled. Return the money to the customer.'
                : 'This order is already paid. If the customer paid twice, return the extra payment.',
              { status: order.status },
              ORDER_NOT_AWAITING_PAYMENT,
            ),
          };
        }
        if (!pending) {
          return {
            paymentId,
            note: `Order #${order.number}: the customer has not chosen bank transfer`,
            error: new HttpError(
              409,
              'The customer has not chosen bank transfer for this order.',
              undefined,
              NO_PENDING_TRANSFER,
            ),
          };
        }
        if (amountKobo !== order.totalKobo || amountKobo !== pending.amountKobo) {
          return {
            paymentId,
            note: `Wrong amount: entered ${amountKobo} kobo, order total is ${order.totalKobo} kobo`,
            error: new HttpError(
              422,
              'The amount does not match the order total. The order was not confirmed.',
              { enteredKobo: amountKobo, expectedKobo: order.totalKobo },
              TRANSFER_AMOUNT_MISMATCH,
            ),
          };
        }

        await tx.payment.update({
          where: { id: pending.id },
          data: {
            status: 'SUCCEEDED',
            posReceiptRef, // UNIQUE in the database: the final guard against reuse
            confirmedById: manager.id,
            confirmedAt: new Date(),
            events: {
              create: {
                type: 'CONFIRMED',
                actorId: manager.id,
                posReceiptRef,
                amountKobo,
                note: 'Bank transfer confirmed from the POS receipt',
              },
            },
          },
        });
        await tx.order.update({ where: { id }, data: { status: 'CONFIRMED' } });
        await tx.orderStatusHistory.create({
          data: {
            orderId: id,
            fromStatus: 'PENDING_PAYMENT',
            toStatus: 'CONFIRMED',
            changedById: manager.id,
            note: 'Bank transfer confirmed by a manager',
          },
        });
        return null;
      });

    let rejection: Rejection | null;
    try {
      rejection = await attempt();
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // The same receipt was used for another order at the very same moment.
      const payment = await prisma.payment.findFirst({
        where: { orderId: id, provider: 'POS' },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      rejection = receiptUsed(payment?.id ?? null);
    }

    if (rejection) {
      // Saved outside the transaction above, so the refusal itself is never rolled back.
      await prisma.paymentEvent.create({
        data: {
          type: 'REJECTED',
          paymentId: rejection.paymentId,
          actorId: manager.id,
          posReceiptRef,
          amountKobo,
          note: rejection.note,
        },
      });
      throw rejection.error;
    }
    return { order: { id, status: 'CONFIRMED' } };
  });

  /** Payments a manager must look at: late payments, wrong amounts, failed refunds. */
  app.get('/payments/review', async () => {
    const payments = await prisma.payment.findMany({
      where: { needsReview: true },
      orderBy: { createdAt: 'asc' },
      select: {
        ...managerPaymentSelect,
        order: {
          select: {
            id: true,
            number: true,
            status: true,
            totalKobo: true,
            contactPhone: true,
            customer: { select: { name: true, email: true } },
          },
        },
      },
    });
    return {
      payments: payments.map((payment) => ({
        ...payment,
        refundBlockedBecause: refundBlocker(payment, payment.order.status),
      })),
    };
  });

  /** The manager has dealt with it (e.g. called the customer); their note is kept. */
  app.post('/payments/:id/review', async (request) => {
    const manager = currentUser(request);
    const { id } = parse(IdParams, request.params);
    const { note } = parse(ReviewBody, request.body);
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${id} FOR UPDATE`;
      const payment = await tx.payment.findUnique({ where: { id }, select: { needsReview: true } });
      if (!payment) throw notFound('Payment');
      if (!payment.needsReview) {
        throw new HttpError(
          409,
          'This payment is not waiting for review.',
          undefined,
          NOT_IN_REVIEW,
        );
      }
      await tx.payment.update({
        where: { id },
        data: {
          needsReview: false,
          reviewNote: note,
          reviewedById: manager.id,
          reviewedAt: new Date(),
          events: { create: { type: 'REVIEWED', actorId: manager.id, note } },
        },
      });
    });
    return { payment: { id, needsReview: false } };
  });

  /**
   * PAY-10: returns a late card payment to the customer through Monnify. The payment becomes
   * REFUNDED when Monnify reports the refund as completed; the order is never changed.
   */
  app.post('/payments/:id/refund', async (request) => {
    const manager = currentUser(request);
    const { id } = parse(IdParams, request.params);
    if (!monnify)
      throw new HttpError(503, 'Card payments are not set up', undefined, REFUND_FAILED);

    // Claim the refund first, so a double click can't refund twice.
    const claim = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${id} FOR UPDATE`;
      const payment = await tx.payment.findUnique({
        where: { id },
        select: {
          provider: true,
          status: true,
          amountKobo: true,
          providerRef: true,
          order: { select: { number: true, status: true } },
          events: { orderBy: { createdAt: 'asc' }, select: { type: true } },
        },
      });
      if (!payment) throw notFound('Payment');
      const blocked =
        refundBlocker(payment, payment.order.status) ??
        (payment.providerRef ? null : 'Monnify reference is missing');
      if (blocked) throw new HttpError(409, blocked, undefined, REFUND_NOT_ALLOWED);
      const refundReference = `RF-${payment.order.number}-${randomBytes(4).toString('hex')}`;
      await tx.paymentEvent.create({
        data: {
          type: 'REFUND_REQUESTED',
          paymentId: id,
          actorId: manager.id,
          amountKobo: payment.amountKobo,
          note: `Refund ${refundReference} requested`,
        },
      });
      return { ...payment, providerRef: payment.providerRef!, refundReference };
    });

    try {
      const result = await monnify.initiateRefund({
        transactionReference: claim.providerRef,
        refundReference: claim.refundReference,
        amountKobo: claim.amountKobo,
        reason: `Usekwu Grill order #${claim.order.number}: payment arrived after the order closed`,
        customerNote: 'Usekwu refund',
      });
      if (result.refundStatus === 'COMPLETED') {
        await prisma.payment.update({
          where: { id },
          data: {
            status: 'REFUNDED',
            events: {
              create: {
                type: 'REFUNDED',
                amountKobo: claim.amountKobo,
                note: `Monnify refund ${claim.refundReference} completed`,
              },
            },
          },
        });
      }
      return { refund: { refundReference: claim.refundReference, status: result.refundStatus } };
    } catch (error) {
      const reason = error instanceof MonnifyError ? error.message : 'Unexpected error';
      request.log.warn({ err: reason, refundReference: claim.refundReference }, 'Refund failed');
      await prisma.paymentEvent.create({
        data: {
          type: 'REFUND_FAILED',
          paymentId: id,
          actorId: manager.id,
          amountKobo: claim.amountKobo,
          note: `Refund ${claim.refundReference} not started: ${reason}`,
        },
      });
      throw new HttpError(
        502,
        `Monnify did not accept the refund: ${reason}`,
        undefined,
        REFUND_FAILED,
      );
    }
  });
};
