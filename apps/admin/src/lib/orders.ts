import type { OrderStatus, OrderSummary } from './types';

/** Every status in the order it normally happens, with the label staff see. */
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  CONFIRMED: 'Confirmed',
  PREPARING: 'Preparing',
  READY: 'Ready',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};
export const ORDER_STATUSES = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];

export function orderStatusTone(status: OrderStatus): 'green' | 'stone' | 'amber' | 'red' {
  if (status === 'PENDING_PAYMENT') return 'amber';
  return status === 'CANCELLED' ? 'stone' : 'green';
}

export const customerName = (customer: OrderSummary['customer']) =>
  customer.name ?? customer.email ?? 'Unknown customer';

export const orderZone = (order: Pick<OrderSummary, 'fulfilment' | 'deliveryZoneName'>) =>
  order.fulfilment === 'PICKUP' ? 'Pickup' : (order.deliveryZoneName ?? '-');

// Always the restaurant's time, wherever the browser is
const dateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos',
  dateStyle: 'medium',
  timeStyle: 'short',
});
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
