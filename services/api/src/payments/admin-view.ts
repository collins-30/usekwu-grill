import type { OrderStatus, PaymentEventType, PaymentStatus } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MIN_REFUND_KOBO } from './monnify.js';

const person = { select: { name: true, email: true } } as const;

/** Everything a manager sees about a payment, including its full audit log. */
export const managerPaymentSelect = {
  id: true,
  method: true,
  provider: true,
  status: true,
  amountKobo: true,
  paymentReference: true,
  providerRef: true,
  posReceiptRef: true,
  expiresAt: true,
  failureReason: true,
  needsReview: true,
  reviewNote: true,
  reviewedAt: true,
  reviewedBy: person,
  confirmedAt: true,
  confirmedBy: person,
  createdAt: true,
  events: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      type: true,
      amountKobo: true,
      posReceiptRef: true,
      note: true,
      createdAt: true,
      actor: person,
    },
  },
} satisfies Prisma.PaymentSelect;

/** Kitchen and dispatch only need to know whether it is paid. */
export const staffPaymentSelect = {
  id: true,
  method: true,
  status: true,
  createdAt: true,
} satisfies Prisma.PaymentSelect;

const REFUND_EVENTS = new Set<PaymentEventType>(['REFUND_REQUESTED', 'REFUND_FAILED', 'REFUNDED']);

/**
 * Why this payment can't be refunded from admin, or null if it can. Only card payments that
 * arrived late (order cancelled, or already paid another way) are refunded here (PAY-10).
 */
export function refundBlocker(
  payment: {
    provider: string;
    status: PaymentStatus;
    amountKobo: number;
    events: { type: PaymentEventType }[];
  },
  orderStatus: OrderStatus,
): string | null {
  if (payment.provider !== 'MONNIFY') return 'Only card payments can be refunded here';
  if (payment.status === 'REFUNDED') return 'Already refunded';
  if (payment.status !== 'SUCCEEDED') return 'Nothing was paid';
  const late = payment.events.some((e) => e.type === 'LATE_PAYMENT');
  if (!late && orderStatus !== 'CANCELLED') {
    return 'This payment paid for the order. Only late or extra payments are refunded here';
  }
  const lastRefundStep = payment.events.filter((e) => REFUND_EVENTS.has(e.type)).at(-1);
  if (lastRefundStep?.type === 'REFUND_REQUESTED') return 'A refund is already in progress';
  if (payment.amountKobo < MIN_REFUND_KOBO) return 'Monnify does not refund less than ₦100';
  return null;
}
