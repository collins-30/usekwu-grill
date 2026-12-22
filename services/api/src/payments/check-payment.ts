import type { PrismaClient } from '../db.js';
import { type SettleOutcome, type SettleSource, settleCardPayment } from './card-settlement.js';
import { type MonnifyClient, MonnifyError } from './monnify.js';

export type CheckResult =
  | { ok: true; outcome: SettleOutcome }
  /** Monnify has no such transaction: nothing was paid with it */
  | { ok: true; outcome: 'not-found' }
  /** Monnify couldn't tell us. NEVER treat this as paid, or as unpaid. */
  | { ok: false; error: string; retryable: boolean };

/** Asks Monnify about one card payment and settles it from the answer (PAY-03, PAY-09). */
export async function checkCardPayment(
  prisma: PrismaClient,
  monnify: MonnifyClient,
  payment: { id: string; providerRef: string | null; paymentReference: string | null },
  source: SettleSource,
): Promise<CheckResult> {
  await prisma.payment.update({
    where: { id: payment.id },
    data: { lastCheckedAt: new Date() },
  });
  let status;
  try {
    if (payment.providerRef) {
      status = await monnify.getTransactionStatus(payment.providerRef);
    } else if (payment.paymentReference) {
      // The API stopped before saving Monnify's reference: look it up by ours.
      status = await monnify.findTransactionByPaymentReference(payment.paymentReference);
    } else {
      return { ok: true, outcome: 'not-found' };
    }
  } catch (error) {
    if (!(error instanceof MonnifyError)) throw error;
    if (error.status === 404) return { ok: true, outcome: 'not-found' };
    return { ok: false, error: error.message, retryable: error.retryable };
  }
  const outcome = await settleCardPayment(prisma, { paymentId: payment.id, status, source });
  return { ok: true, outcome };
}
