import type { BadgeTone } from '@/components/ui';
import type { PaymentEventType, PaymentMethod, PaymentStatus } from './types';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CARD: 'Card (Monnify)',
  TRANSFER: 'Bank transfer (POS)',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Waiting',
  SUCCEEDED: 'Paid',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
};

export function paymentStatusTone(status: PaymentStatus): BadgeTone {
  if (status === 'SUCCEEDED') return 'green';
  if (status === 'PENDING') return 'amber';
  return status === 'FAILED' ? 'red' : 'stone';
}

export const PAYMENT_EVENT_LABELS: Record<PaymentEventType, string> = {
  CREATED: 'Started',
  CONFIRMED: 'Transfer confirmed',
  REJECTED: 'Confirmation refused',
  PROVIDER_SUCCEEDED: 'Card payment verified',
  PROVIDER_FAILED: 'Card payment failed',
  REFUNDED: 'Refunded',
  LATE_PAYMENT: 'Paid too late',
  AMOUNT_MISMATCH: 'Wrong amount',
  WEBHOOK_REJECTED: 'Forged notice rejected',
  REVIEWED: 'Reviewed',
  REFUND_REQUESTED: 'Refund requested',
  REFUND_FAILED: 'Refund failed',
};

/** Events that need a manager's eye are shown in red. */
export const PROBLEM_EVENTS = new Set<PaymentEventType>([
  'REJECTED',
  'LATE_PAYMENT',
  'AMOUNT_MISMATCH',
  'REFUND_FAILED',
  'PROVIDER_FAILED',
]);

export const personName = (p: { name: string | null; email: string | null } | null) =>
  p ? (p.name ?? p.email ?? 'a staff member') : 'the system';
