import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';
import type { PrismaClient } from '../db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { checkCardPayment } from './check-payment.js';
import type { MonnifyClient } from './monnify.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Card payments are followed up for this long after they were started. */
const LOOKBACK_MS = 24 * HOUR;
/** Leave brand-new payments to the webhook and the app's own check first. */
const FIRST_CHECK_AFTER_MS = MINUTE;
/** Wait between checks of the same payment: 1, 2, 4 ... up to 60 minutes. */
const MAX_BACKOFF_MS = HOUR;
/** A declined card can be retried on the same Monnify page, so keep watching until it closes. */
const FAILED_WATCH_MS = 15 * MINUTE;
/** Small allowance for a card payment that finishes right on the deadline. */
const EXPIRY_GRACE_MS = 2 * MINUTE;
/** If Monnify stays unreachable, stop holding an overdue order open after this long. */
const EXPIRE_REGARDLESS_MS = 24 * HOUR;
const BATCH = 50;
/** Stop a run after this many Monnify failures in a row: it is probably down. */
const MAX_FAILURES_IN_A_ROW = 3;

export const backoffMs = (checkCount: number) =>
  Math.min(MINUTE * 2 ** Math.min(checkCount, 10), MAX_BACKOFF_MS);

/** Payments money could still arrive on. */
const watchable = (now: Date): Prisma.PaymentWhereInput => ({
  provider: 'MONNIFY',
  OR: [
    { status: 'PENDING' },
    {
      status: 'FAILED',
      providerRef: { not: null },
      expiresAt: { gt: new Date(now.getTime() - FAILED_WATCH_MS) },
    },
  ],
});

export interface ReconcilerDeps {
  prisma: PrismaClient;
  monnify: MonnifyClient;
  log: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;
  config: Pick<Config, 'PAYMENT_WINDOW_MINUTES'>;
  /** Checked between items so shutdown doesn't wait for a whole run */
  shouldStop?: () => boolean;
}

/** PAY-09: finds card payments whose webhook never came and settles them from Monnify. */
export async function reconcileCardPayments(deps: ReconcilerDeps, now = new Date()) {
  const { prisma, monnify, log, shouldStop } = deps;
  const due = await prisma.payment.findMany({
    where: {
      AND: [
        watchable(now),
        {
          createdAt: {
            gte: new Date(now.getTime() - LOOKBACK_MS),
            lte: new Date(now.getTime() - FIRST_CHECK_AFTER_MS),
          },
        },
        { OR: [{ nextCheckAt: null }, { nextCheckAt: { lte: now } }] },
      ],
    },
    orderBy: [{ nextCheckAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
    take: BATCH,
    select: {
      id: true,
      providerRef: true,
      paymentReference: true,
      checkCount: true,
      nextCheckAt: true,
    },
  });

  let checked = 0;
  let failuresInARow = 0;
  for (const payment of due) {
    if (shouldStop?.() || failuresInARow >= MAX_FAILURES_IN_A_ROW) break;
    // Claim it: if another API instance got here first, count is 0 and we skip it.
    const claim = await prisma.payment.updateMany({
      where: { id: payment.id, checkCount: payment.checkCount, nextCheckAt: payment.nextCheckAt },
      data: {
        checkCount: { increment: 1 },
        nextCheckAt: new Date(now.getTime() + backoffMs(payment.checkCount)),
      },
    });
    if (claim.count === 0) continue;

    const { paymentReference } = payment;
    try {
      const result = await checkCardPayment(prisma, monnify, payment, 'reconciler');
      checked += 1;
      if (result.ok) {
        failuresInARow = 0;
        if (result.outcome !== 'pending') {
          log.info({ paymentReference, outcome: result.outcome }, 'Background payment check');
        }
      } else {
        if (result.retryable) failuresInARow += 1;
        log.warn({ paymentReference, err: result.error }, 'Background payment check failed');
      }
    } catch (error) {
      log.error({ paymentReference, err: error }, 'Background payment check crashed');
    }
  }
  return checked;
}

/**
 * PAY-07: cancels orders that were not paid in time. Monnify is asked first, so an order that
 * was paid (but whose webhook got lost) is confirmed instead of cancelled.
 */
export async function expireUnpaidOrders(deps: ReconcilerDeps, now = new Date()) {
  const { prisma, monnify, log, config, shouldStop } = deps;
  const cutoff = new Date(now.getTime() - EXPIRY_GRACE_MS);
  const overdue: Prisma.OrderWhereInput = {
    status: 'PENDING_PAYMENT',
    OR: [
      { paymentDueAt: { lte: cutoff } },
      {
        paymentDueAt: null,
        createdAt: { lte: new Date(cutoff.getTime() - config.PAYMENT_WINDOW_MINUTES * MINUTE) },
      },
    ],
  };
  const orders = await prisma.order.findMany({
    where: overdue,
    orderBy: { createdAt: 'asc' },
    take: BATCH,
    select: {
      id: true,
      number: true,
      paymentDueAt: true,
      createdAt: true,
      payments: {
        where: { provider: 'MONNIFY', status: { in: ['PENDING', 'FAILED'] } },
        select: { id: true, status: true, providerRef: true, paymentReference: true },
      },
    },
  });

  let cancelled = 0;
  let failuresInARow = 0;
  for (const order of orders) {
    if (shouldStop?.()) break;
    try {
      let unknown = false;
      for (const payment of order.payments) {
        // A failed attempt without a Monnify reference never reached Monnify.
        if (payment.status === 'FAILED' && !payment.providerRef) continue;
        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) {
          unknown = true;
          break;
        }
        const result = await checkCardPayment(prisma, monnify, payment, 'reconciler');
        if (result.ok) {
          failuresInARow = 0;
          continue;
        }
        if (result.retryable) failuresInARow += 1;
        unknown = true;
        log.warn(
          { order: order.number, err: result.error },
          'Order not cancelled yet: Monnify could not be asked whether it was paid',
        );
      }
      const dueAt = order.paymentDueAt ?? order.createdAt;
      if (unknown && now.getTime() - dueAt.getTime() < EXPIRE_REGARDLESS_MS) continue;

      const done = await prisma.$transaction(async (tx) => {
        // Conditional: does nothing if the order was just paid or its deadline was extended.
        const { count } = await tx.order.updateMany({
          where: { AND: [{ id: order.id }, overdue] },
          data: { status: 'CANCELLED' },
        });
        if (count === 0) return false;
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: 'PENDING_PAYMENT',
            toStatus: 'CANCELLED',
            note: 'Cancelled automatically: payment not received in time',
          },
        });
        return true;
      });
      if (done) {
        cancelled += 1;
        log.info({ order: order.number }, 'Unpaid order cancelled');
      }
    } catch (error) {
      log.error({ order: order.number, err: error }, 'Could not expire order');
    }
  }
  return cancelled;
}

/** Runs both jobs on a timer inside the API. Returns a function that stops it cleanly. */
export function startReconciler(
  deps: Omit<ReconcilerDeps, 'shouldStop'>,
  intervalMs: number,
): () => Promise<void> {
  let stopping = false;
  let running: Promise<void> | null = null;
  const jobDeps: ReconcilerDeps = { ...deps, shouldStop: () => stopping };

  const run = async () => {
    try {
      await reconcileCardPayments(jobDeps);
      if (!stopping) await expireUnpaidOrders(jobDeps);
    } catch (error) {
      deps.log.error({ err: error }, 'Payment background check failed');
    }
  };
  const tick = () => {
    if (running || stopping) return; // never two runs at once
    running = run().finally(() => {
      running = null;
    });
  };

  const timer = setInterval(tick, intervalMs);
  tick();
  return async () => {
    stopping = true;
    clearInterval(timer);
    await running;
  };
}
