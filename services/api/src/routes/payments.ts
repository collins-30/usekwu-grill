import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.js';
import type { PrismaClient } from '../db.js';
import type { OrderStatus } from '../generated/prisma/enums.js';
import { HttpError, notFound, parse } from '../http/errors.js';
import { checkCardPayment } from '../payments/check-payment.js';
import { paymentState } from '../payments/payment-state.js';
import { type MonnifyClient, MonnifyError } from '../payments/monnify.js';
import { getTransferAccount } from '../payments/transfer-account.js';
import { currentUser } from '../plugins/auth.js';

export const ORDER_NOT_PAYABLE = 'ORDER_NOT_PAYABLE';
export const PAYMENT_WINDOW_CLOSED = 'PAYMENT_WINDOW_CLOSED';
export const PAYMENT_IN_PROGRESS = 'PAYMENT_IN_PROGRESS';
export const PAYMENT_PROVIDER_UNAVAILABLE = 'PAYMENT_PROVIDER_UNAVAILABLE';
export const TRANSFER_UNAVAILABLE = 'TRANSFER_UNAVAILABLE';

/** Monnify checkout links stay valid for 40 minutes. */
export const CHECKOUT_LINK_MINUTES = 40;
/** Don't hand out a link with less time than this left: the customer needs time to type a card. */
const REUSE_MIN_REMAINING_MS = 5 * 60_000;
/** A payment row without a link yet, younger than this, means another request is creating one. */
const IN_FLIGHT_MS = 60_000;
/** The redirect path Monnify sends the customer to (it adds ?paymentReference=...). */
export const MONNIFY_RETURN_PATH = '/payments/monnify/return';

/** The app polls while the customer waits; ask Monnify at most this often per payment. */
const STATUS_CHECK_EVERY_MS = 3_000;

export { type PaymentState, paymentState } from '../payments/payment-state.js';

const IdParams = z.object({ id: z.string().min(1) });

/** Our reference for one card attempt, e.g. "UG-12-9f2c4a1b7d3e". Unique per attempt. */
export const newPaymentReference = (orderNumber: number) =>
  `UG-${orderNumber}-${randomBytes(6).toString('hex')}`;

/** Only an unpaid order that is still within its deadline can be paid. */
function assertPayable(order: { status: OrderStatus; paymentDueAt: Date | null }, now: Date) {
  if (order.status !== 'PENDING_PAYMENT') {
    throw new HttpError(
      409,
      order.status === 'CANCELLED'
        ? 'This order was cancelled. Please place a new order.'
        : 'This order is already paid.',
      { status: order.status },
      ORDER_NOT_PAYABLE,
    );
  }
  if (order.paymentDueAt && order.paymentDueAt <= now) {
    throw new HttpError(
      409,
      'The time to pay for this order has run out. Please place a new order.',
      undefined,
      PAYMENT_WINDOW_CLOSED,
    );
  }
}

export interface PaymentRouteOptions {
  prisma: PrismaClient;
  config: Pick<
    Config,
    'PUBLIC_API_URL' | 'PORT' | 'PAYMENT_WINDOW_MINUTES' | 'TRANSFER_WINDOW_MINUTES'
  >;
  monnify?: MonnifyClient;
}

/** Customer-facing payment endpoints. Payment success is NEVER taken from the app. */
export const paymentRoutes: FastifyPluginAsync<PaymentRouteOptions> = async (
  app,
  { prisma, config, monnify },
) => {
  const publicApiUrl = config.PUBLIC_API_URL ?? `http://localhost:${config.PORT}`;

  /**
   * Where Monnify sends the browser after the card page. It shows NO payment result: the app
   * closes the page and asks the API (which asks Monnify) whether the payment really went through.
   */
  app.get(MONNIFY_RETURN_PATH, async (_request, reply) =>
    reply
      .type('text/html; charset=utf-8')
      .header('Cache-Control', 'no-store')
      .send(
        '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Usekwu Grill</title></head>' +
          '<body style="font-family:system-ui,sans-serif;text-align:center;padding:48px 16px">' +
          '<h1 style="font-size:20px">Return to the Usekwu Grill app</h1>' +
          '<p>Your order will update there once your payment is confirmed.</p></body></html>',
      ),
  );

  app.register(async (customer) => {
    customer.addHook('onRequest', app.authenticate);

    /**
     * Starts (or resumes) a Monnify card checkout for the customer's own unpaid order.
     * The amount always comes from the order in the database.
     */
    customer.post('/orders/:id/payments/card', async (request, reply) => {
      const user = currentUser(request);
      const { id } = parse(IdParams, request.params);
      if (!monnify) {
        throw new HttpError(
          503,
          'Card payments are not available right now.',
          undefined,
          PAYMENT_PROVIDER_UNAVAILABLE,
        );
      }

      const now = new Date();
      const claim = await prisma.$transaction(async (tx) => {
        // Lock the order so two taps on "Pay" can't start two checkouts at once.
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
        const order = await tx.order.findFirst({
          where: { id, customerId: user.id }, // someone else's order is "not found" (AUTH-03)
          select: {
            id: true,
            number: true,
            status: true,
            totalKobo: true,
            createdAt: true,
            paymentDueAt: true,
            customer: { select: { name: true, email: true } },
          },
        });
        if (!order) throw notFound('Order');
        assertPayable(order, now);

        const pending = await tx.payment.findMany({
          where: { orderId: order.id, provider: 'MONNIFY', status: 'PENDING' },
          orderBy: { createdAt: 'desc' },
          select: {
            paymentReference: true,
            checkoutUrl: true,
            expiresAt: true,
            amountKobo: true,
            createdAt: true,
          },
        });
        const reusable = pending.find(
          (p) =>
            p.checkoutUrl &&
            p.paymentReference &&
            p.amountKobo === order.totalKobo &&
            p.expiresAt &&
            p.expiresAt.getTime() - now.getTime() >= REUSE_MIN_REMAINING_MS,
        );
        if (reusable) return { kind: 'reuse', reuse: reusable, order } as const;
        if (
          pending.some(
            (p) => !p.checkoutUrl && now.getTime() - p.createdAt.getTime() < IN_FLIGHT_MS,
          )
        ) {
          throw new HttpError(
            409,
            'Your payment is being set up. Please try again in a moment.',
            undefined,
            PAYMENT_IN_PROGRESS,
          );
        }

        // Record the attempt BEFORE calling Monnify, so a webhook for it always finds it.
        const payment = await tx.payment.create({
          data: {
            orderId: order.id,
            method: 'CARD',
            provider: 'MONNIFY',
            amountKobo: order.totalKobo,
            paymentReference: newPaymentReference(order.number),
            events: {
              create: {
                type: 'CREATED',
                actorId: user.id,
                amountKobo: order.totalKobo,
                note: 'Card checkout started',
              },
            },
          },
          select: { id: true, paymentReference: true },
        });
        return { kind: 'new', payment, order } as const;
      });

      if (claim.kind === 'reuse') {
        return reply.code(200).send({
          checkoutUrl: claim.reuse.checkoutUrl!,
          paymentReference: claim.reuse.paymentReference!,
          expiresAt: claim.reuse.expiresAt!,
        });
      }

      const { payment, order } = claim;
      const paymentReference = payment.paymentReference!;
      let checkout;
      try {
        checkout = await monnify.initTransaction({
          amountKobo: order.totalKobo,
          customerName: order.customer.name?.trim() || 'Usekwu Grill customer',
          customerEmail: order.customer.email ?? `customer-${user.id}@usekwu-grill.invalid`,
          paymentReference,
          paymentDescription: `Usekwu Grill order #${order.number}`,
          redirectUrl: `${publicApiUrl}${MONNIFY_RETURN_PATH}`,
        });
      } catch (error) {
        const reason = error instanceof MonnifyError ? error.message : 'Unexpected error';
        request.log.warn(
          { err: reason, paymentReference },
          'Monnify checkout could not be started',
        );
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: 'FAILED',
            failureReason: 'Could not start card payment',
            events: {
              create: { type: 'PROVIDER_FAILED', note: `Checkout not started: ${reason}` },
            },
          },
        });
        throw new HttpError(
          502,
          "We couldn't reach the card payment service. Please try again.",
          undefined,
          PAYMENT_PROVIDER_UNAVAILABLE,
        );
      }

      const expiresAt = new Date(Date.now() + CHECKOUT_LINK_MINUTES * 60_000);
      // Keep the order open while this link works (Monnify links last longer than our window),
      // but never more than one link-lifetime past the normal window.
      const latestDue = new Date(
        order.createdAt.getTime() +
          (config.PAYMENT_WINDOW_MINUTES + CHECKOUT_LINK_MINUTES) * 60_000,
      );
      const newDue = new Date(Math.min(expiresAt.getTime(), latestDue.getTime()));
      await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: {
            providerRef: checkout.transactionReference,
            checkoutUrl: checkout.checkoutUrl,
            expiresAt,
          },
        }),
        prisma.order.updateMany({
          where: {
            id: order.id,
            status: 'PENDING_PAYMENT',
            OR: [{ paymentDueAt: null }, { paymentDueAt: { lt: newDue } }],
          },
          data: { paymentDueAt: newDue },
        }),
      ]);

      return reply
        .code(201)
        .send({ checkoutUrl: checkout.checkoutUrl, paymentReference, expiresAt });
    });

    /** The account to transfer to, or null while the restaurant hasn't set one. */
    customer.get('/payment-settings/transfer', async () => ({
      account: await getTransferAccount(prisma),
    }));

    /**
     * The customer chose bank transfer. Records it as PENDING, gives the order more time and
     * returns where to send the money. Only a manager with the POS receipt can confirm it.
     */
    customer.post('/orders/:id/payments/transfer', async (request, reply) => {
      const user = currentUser(request);
      const { id } = parse(IdParams, request.params);
      const account = await getTransferAccount(prisma);
      if (!account) {
        throw new HttpError(
          503,
          'Bank transfer is not available right now. Please pay by card.',
          undefined,
          TRANSFER_UNAVAILABLE,
        );
      }

      const now = new Date();
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
        const order = await tx.order.findFirst({
          where: { id, customerId: user.id }, // AUTH-03
          select: {
            number: true,
            status: true,
            totalKobo: true,
            createdAt: true,
            paymentDueAt: true,
            payments: { where: { provider: 'POS', status: 'PENDING' }, select: { id: true } },
          },
        });
        if (!order) throw notFound('Order');
        assertPayable(order, now);

        // Counted from when the order was placed, so asking again never adds more time.
        const transferDue = new Date(
          order.createdAt.getTime() + config.TRANSFER_WINDOW_MINUTES * 60_000,
        );
        const paymentDueAt =
          order.paymentDueAt && order.paymentDueAt > transferDue ? order.paymentDueAt : transferDue;
        const created = order.payments.length === 0;
        if (created) {
          await tx.payment.create({
            data: {
              orderId: id,
              method: 'TRANSFER',
              provider: 'POS',
              amountKobo: order.totalKobo,
              expiresAt: paymentDueAt,
              events: {
                create: {
                  type: 'CREATED',
                  actorId: user.id,
                  amountKobo: order.totalKobo,
                  note: 'Customer chose bank transfer',
                },
              },
            },
          });
          await tx.order.update({ where: { id }, data: { paymentDueAt } });
        }
        return { order, created, paymentDueAt };
      });

      return reply.code(result.created ? 201 : 200).send({
        account,
        amountKobo: result.order.totalKobo,
        /** What the customer types as the transfer description */
        narration: `Order ${result.order.number}`,
        paymentDueAt: result.paymentDueAt,
      });
    });

    /**
     * Called when the customer returns from the card page, and while they wait. Asks Monnify
     * directly, so it works even if the webhook is late or lost (PAY-03).
     */
    customer.get('/orders/:id/payment-status', async (request) => {
      const user = currentUser(request);
      const { id } = parse(IdParams, request.params);
      const load = async () => {
        const order = await prisma.order.findFirst({
          where: { id, customerId: user.id }, // AUTH-03
          select: {
            id: true,
            number: true,
            status: true,
            totalKobo: true,
            paymentDueAt: true,
            payments: {
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                method: true,
                provider: true,
                status: true,
                needsReview: true,
                providerRef: true,
                paymentReference: true,
                failureReason: true,
              },
            },
          },
        });
        if (!order) throw notFound('Order');
        return order;
      };

      let order = await load();
      let verified = true; // false: Monnify couldn't be reached, so this may be out of date
      const waiting = order.status === 'PENDING_PAYMENT' || order.status === 'CANCELLED';
      const open = order.payments.filter(
        (p) =>
          p.provider === 'MONNIFY' &&
          (p.status === 'PENDING' || (p.status === 'FAILED' && p.providerRef)),
      );
      if (waiting && monnify) {
        for (const payment of open.slice(0, 3)) {
          const claimed = await prisma.payment.updateMany({
            where: {
              id: payment.id,
              OR: [
                { lastCheckedAt: null },
                { lastCheckedAt: { lte: new Date(Date.now() - STATUS_CHECK_EVERY_MS) } },
              ],
            },
            data: { lastCheckedAt: new Date() },
          });
          if (claimed.count === 0) continue;
          const result = await checkCardPayment(prisma, monnify, payment, 'status-check');
          if (!result.ok) {
            verified = false;
            request.log.warn(
              { err: result.error, paymentReference: payment.paymentReference },
              'Payment status check failed',
            );
            break;
          }
        }
        order = await load();
      }

      const latest = order.payments[0];
      return {
        state: paymentState(order.status, order.payments),
        verified,
        order: {
          id: order.id,
          number: order.number,
          status: order.status,
          totalKobo: order.totalKobo,
          paymentDueAt: order.paymentDueAt,
        },
        payment: latest
          ? {
              method: latest.method,
              status: latest.status,
              paymentReference: latest.paymentReference,
              failureReason: latest.failureReason,
            }
          : null,
      };
    });
  });
};
