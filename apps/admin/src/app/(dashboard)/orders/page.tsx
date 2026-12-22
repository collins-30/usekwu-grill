'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Badge, Button, ErrorBox, PageHeader, Spinner, inputClass } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { formatNaira } from '@/lib/money';
import {
  customerName,
  formatDateTime,
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  orderStatusTone,
  orderZone,
} from '@/lib/orders';
import { PAYMENT_STATUS_LABELS, paymentStatusTone } from '@/lib/payments';
import type { OrderSummary } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

// useSearchParams needs a Suspense boundary for the production build
export default function OrdersPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <OrdersList />
    </Suspense>
  );
}

const pageLink =
  'rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-100';

function ordersHref(status: string, before?: number) {
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (before) query.set('before', String(before));
  return query.size > 0 ? `/orders?${query}` : '/orders';
}

/** The filter and page live in the URL, so Back from an order returns to the same list. */
function OrdersList() {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get('status') ?? '';
  const before = params.get('before') ?? '';
  const query = params.toString();

  const { data, error, loading, reload } = useLoad(
    () =>
      apiFetch<{ orders: OrderSummary[]; nextBefore: number | null }>(
        `/admin/orders${query ? `?${query}` : ''}`,
      ),
    [query],
  );

  return (
    <>
      <PageHeader
        title="Orders"
        actions={
          <Button variant="secondary" disabled={loading} onClick={reload}>
            {loading ? 'Loading…' : 'Refresh'}
          </Button>
        }
      />

      <div className="mb-4 max-w-xs">
        <select
          aria-label="Filter by status"
          className={inputClass}
          value={status}
          onChange={(e) => router.push(ordersHref(e.target.value))}
        >
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((value) => (
            <option key={value} value={value}>
              {ORDER_STATUS_LABELS[value]}
            </option>
          ))}
        </select>
      </div>

      <ErrorBox message={error} />
      {loading && !data && <Spinner />}

      {data && data.orders.length === 0 && (
        <p className="text-sm text-stone-500">
          {status ? 'No orders with this status.' : 'No orders yet.'}
        </p>
      )}

      {data && data.orders.length > 0 && (
        <div
          className={`overflow-x-auto rounded-xl border border-stone-200 bg-white ${loading ? 'opacity-60' : ''}`}
        >
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-stone-50 text-left text-stone-600">
              <tr>
                <th className="px-4 py-3 font-medium">Order</th>
                <th className="px-4 py-3 font-medium">Placed</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Zone</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Payment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {data.orders.map((order) => (
                <tr key={order.id}>
                  <td className="px-4 py-3">
                    <Link
                      href={`/orders/${order.id}`}
                      className="font-medium text-brand-600 underline"
                    >
                      #{order.number}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{formatDateTime(order.createdAt)}</td>
                  <td className="px-4 py-3">{customerName(order.customer)}</td>
                  <td className="px-4 py-3">{orderZone(order)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatNaira(order.totalKobo)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <Badge tone={orderStatusTone(order.status)}>
                      {ORDER_STATUS_LABELS[order.status]}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {order.payment ? (
                      <span className="flex items-center gap-2">
                        {order.payment.method === 'CARD' ? 'Card' : 'Transfer'}
                        <Badge tone={paymentStatusTone(order.payment.status)}>
                          {PAYMENT_STATUS_LABELS[order.payment.status]}
                        </Badge>
                        {order.needsReview && <Badge tone="red">Review</Badge>}
                      </span>
                    ) : (
                      <span className="text-stone-400">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && (before || data.nextBefore) && (
        <div className="mt-4 flex gap-2">
          {before && (
            <Link href={ordersHref(status)} className={pageLink}>
              Newest orders
            </Link>
          )}
          {data.nextBefore && (
            <Link href={ordersHref(status, data.nextBefore)} className={pageLink}>
              Older orders
            </Link>
          )}
        </div>
      )}
    </>
  );
}
