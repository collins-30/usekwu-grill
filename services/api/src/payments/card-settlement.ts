import { isUniqueViolation, type PrismaClient } from '../db.js';
import { checkPaid, type TransactionStatus } from './monnify.js';

/**
 * The ONE place a Monnify card payment is settled, used by the webhook, the app's
 * "check my payment" call and the background reconciler. It only acts on a status that came
 * from Monnify's own status API (never on a webhook body or the app).
 *
 * Exactly-once: the payment row is locked, an already-settled payment is left alone, and the
 * order moves PENDING_PAYMENT -> CONFIRMED with a conditional update.
 */

export type SettleOutcome =
  /** Paid and the order is now CONFIRMED */
  | 'confirmed'
  /** Paid, but the order was cancelled or already paid: kept for a manager to refund */
  | 'late'
  /** Money moved but not the right amount/currency/reference: kept for a manager */
  | 'mismatch'
  /** Monnify says the payment failed or expired */
  | 'failed'
  /** Not paid yet: nothing changed */
  | 'pending'
  /** This payment was already settled earlier: nothing changed */
  | 'already'
  /** This webhook event was handled before: nothing changed */
  | 'duplicate';

export type SettleSource = 'webhook' | 'status-check' | 'reconciler';

const FAILED_STATUSES = new Set(['FAILED', 'EXPIRED', 'REVERSED', 'CANCELLED']);
/** Money arrived but Monnify didn't call it PAID: a person has to sort it out. */
const PARTIAL_STATUSES = new Set(['PARTIALLY_PAID', 'OVERPAID']);

const SOURCE_LABEL: Record<SettleSource, string> = {
  webhook: 'webhook',
  'status-check': 'status check',
  reconciler: 'background check',
};

class Duplicate extends Error {}

/** Settles one MONNIFY payment from a status Monnify reported. */
export async function settleCardPayment(
  prisma: PrismaClient,
  {
    paymentId,
    status,
    source,
    eventKey,
    eventType,
  }: {
    paymentId: string;
    status: TransactionStatus;
    source: SettleSource;
    /** Webhook event key: recorded with the result so a repeat delivery is ignored */
    eventKey?: string;
    eventType?: string;
  },
): Promise<SettleOutcome> {
  const via = `Monnify ${SOURCE_LABEL[source]}`;
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`;
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        select: {
          id: true,
          status: true,
          amountKobo: true,
          paymentReference: true,
          providerRef: true,
          needsReview: true,
          order: { select: { id: true, status: true } },
        },
      });

      /** Remember a webhook event, but only once the outcome is final. */
      const remember = async () => {
        if (!eventKey) return;
        try {
          await tx.processedWebhook.create({
            data: {
              eventKey,
              eventType: eventType ?? 'UNKNOWN',
              paymentReference: payment.paymentReference,
            },
          });
        } catch (error) {
          if (isUniqueViolation(error)) throw new Duplicate();
          throw error;
        }
      };

      if (eventKey && (await tx.processedWebhook.findUnique({ where: { eventKey } }))) {
        throw new Duplicate();
      }
      if (payment.status === 'SUCCEEDED' || payment.status === 'REFUNDED') {
        await remember();
        return 'already';
      }

      const check = checkPaid(status, {
        paymentReference: payment.paymentReference ?? '',
        transactionReference: payment.providerRef,
        amountKobo: payment.amountKobo,
      });

      if (!check.ok) {
        const moneyMoved =
          check.reason !== 'NOT_PAID' || PARTIAL_STATUSES.has(status.paymentStatus);
        if (moneyMoved) {
          if (payment.needsReview) {
            await remember();
            return 'mismatch'; // already flagged; don't log the same problem again
          }
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              needsReview: true,
              events: {
                create: {
                  type: 'AMOUNT_MISMATCH',
                  amountKobo: status.amountPaidKobo,
                  note: `${via}: ${check.detail} (status ${status.paymentStatus}, currency ${status.currency ?? '?'}, ref ${status.transactionReference})`,
                },
              },
            },
          });
          await remember();
          return 'mismatch';
        }
        if (FAILED_STATUSES.has(status.paymentStatus) && payment.status === 'PENDING') {
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: 'FAILED',
              failureReason: `Card payment ${status.paymentStatus.toLowerCase()}`,
              events: {
                create: { type: 'PROVIDER_FAILED', note: `${via}: ${status.paymentStatus}` },
              },
            },
          });
          await remember();
          return 'failed';
        }
        return 'pending'; // not final: a later webhook/check may still confirm it
      }

      // Paid, verified with Monnify. Settle the payment exactly once.
      const now = new Date();
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: 'SUCCEEDED',
          confirmedAt: now,
          failureReason: null,
          providerRef: payment.providerRef ?? status.transactionReference,
          events: {
            create: {
              type: 'PROVIDER_SUCCEEDED',
              amountKobo: status.amountPaidKobo,
              note: `${via}: paid by ${status.paymentMethod ?? 'card'} (${status.transactionReference})`,
            },
          },
        },
      });

      // Only an order still waiting for payment is confirmed (conditional: exactly once).
      const confirmed = await tx.order.updateMany({
        where: { id: payment.order.id, status: 'PENDING_PAYMENT' },
        data: { status: 'CONFIRMED' },
      });
      if (confirmed.count === 1) {
        await tx.orderStatusHistory.create({
          data: {
            orderId: payment.order.id,
            fromStatus: 'PENDING_PAYMENT',
            toStatus: 'CONFIRMED',
            note: 'Card payment confirmed by Monnify',
          },
        });
        await remember();
        return 'confirmed';
      }

      // Cancelled/expired, or already paid another way: never fulfil twice. A manager refunds.
      const current = await tx.order.findUniqueOrThrow({
        where: { id: payment.order.id },
        select: { status: true },
      });
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          needsReview: true,
          events: {
            create: {
              type: 'LATE_PAYMENT',
              amountKobo: status.amountPaidKobo,
              note:
                current.status === 'CANCELLED'
                  ? `${via}: paid after the order was cancelled. Refund the customer.`
                  : `${via}: order was already paid (${current.status}). Refund this extra payment.`,
            },
          },
        },
      });
      await remember();
      return 'late';
    });
  } catch (error) {
    if (error instanceof Duplicate) return 'duplicate';
    throw error;
  }
}
