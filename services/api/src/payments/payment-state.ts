import type { OrderStatus, PaymentStatus } from '../generated/prisma/enums.js';

/**
 * What the app should show for an order's payment:
 * UNPAID (nothing started), PENDING, FAILED (try again), PAID, CANCELLED (ran out of time),
 * REVIEW (money arrived but something is off; the restaurant is looking at it), REFUNDED.
 */
export type PaymentState =
  'UNPAID' | 'PENDING' | 'FAILED' | 'PAID' | 'CANCELLED' | 'REVIEW' | 'REFUNDED';

export function paymentState(
  orderStatus: OrderStatus,
  /** Newest first */
  payments: { status: PaymentStatus; needsReview: boolean }[],
): PaymentState {
  if (orderStatus !== 'PENDING_PAYMENT' && orderStatus !== 'CANCELLED') return 'PAID';
  if (payments.some((p) => p.needsReview && p.status !== 'REFUNDED')) return 'REVIEW';
  if (payments.some((p) => p.status === 'REFUNDED')) return 'REFUNDED';
  if (orderStatus === 'CANCELLED')
    return payments.some((p) => p.status === 'SUCCEEDED') ? 'REVIEW' : 'CANCELLED';
  const latest = payments[0];
  if (!latest) return 'UNPAID';
  return latest.status === 'FAILED' ? 'FAILED' : 'PENDING';
}
