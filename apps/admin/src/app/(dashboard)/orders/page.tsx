'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import {
  Badge,
  Button,
  buttonClass,
  EmptyState,
  ErrorBox,
  GlassCard,
  PageHeader,
  Skeleton,
  Spinner,
} from '@/components/ui';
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
    <Suspense fallback={<Spinner onDark />}>
      <OrdersList />
    </Suspense>
  );
}

function ordersHref(status: string, before?: number) {
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (before) query.set('before', String(before));
  return query.size > 0 ? `/orders?${query}` : '/orders';
}

/** One tab per status, plus "All statuses". The filter lives in the URL (?status=). */
function StatusTabs({ status }: { status: string }) {
  const tabs = [{ value: '', label: 'All statuses' }].concat(
    ORDER_STATUSES.map((value) => ({ value, label: ORDER_STATUS_LABELS[value] })),
  );
  return (
    <nav aria-label="Filter by status" className="on-green -mx-1 mb-4 overflow-x-auto px-1 pb-1">
      <ul className="flex w-max gap-1.5">
        {tabs.map((tab) => {
          const active = status === tab.value;
          return (
            <li key={tab.value || 'all'}>
              <Link
                href={ordersHref(tab.value)}
                aria-current={active ? 'page' : undefined}
                className={`block whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-cream text-forest-900 shadow-sm'
                    : 'border border-cream/25 text-cream/90 hover:bg-cream/10 hover:text-cream'
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function PaymentCell({ order }: { order: OrderSummary }) {
  if (!order.payment) return <span className="text-stone-400">-</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {order.payment.method === 'CARD' ? 'Card' : 'Transfer'}
      <Badge tone={paymentStatusTone(order.payment.status)}>
        {PAYMENT_STATUS_LABELS[order.payment.status]}
      </Badge>
      {order.needsReview && <Badge tone="red">Review</Badge>}
    </span>
  );
}

/** The filter and page live in the URL, so Back from an order returns to the same list. */
function OrdersList() {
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

      <StatusTabs status={status} />

      <ErrorBox message={error} />
      {loading && !data && (
        <GlassCard variant="strong" className="space-y-3 p-5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </GlassCard>
      )}

      {data && data.orders.length === 0 && (
        <EmptyState>{status ? 'No orders with this status.' : 'No orders yet.'}</EmptyState>
      )}

      {data && data.orders.length > 0 && (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          {/* Desktop: table */}
          <GlassCard variant="strong" className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="border-b border-forest-900/10 text-left text-ink-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Order</th>
                    <th className="px-4 py-3 font-semibold">Placed</th>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Zone</th>
                    <th className="px-4 py-3 text-right font-semibold">Total</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-forest-900/10">
                  {data.orders.map((order) => (
                    <tr key={order.id} className="hover:bg-forest-900/[0.03]">
                      <td className="px-4 py-3">
                        <Link
                          href={`/orders/${order.id}`}
                          className="font-semibold text-forest-700 underline"
                        >
                          #{order.number}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {formatDateTime(order.createdAt)}
                      </td>
                      <td className="px-4 py-3">{customerName(order.customer)}</td>
                      <td className="px-4 py-3">{orderZone(order)}</td>
                      <td className="px-4 py-3 text-right">{formatNaira(order.totalKobo)}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge tone={orderStatusTone(order.status)}>
                          {ORDER_STATUS_LABELS[order.status]}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <PaymentCell order={order} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>

          {/* Mobile: one card per order */}
          <ul className="space-y-3 md:hidden">
            {data.orders.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/orders/${order.id}`}
                  className="glass-card glass-card--strong lift block p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-forest-700 underline">#{order.number}</p>
                      <p className="truncate text-sm">{customerName(order.customer)}</p>
                      <p className="text-xs text-ink-muted">
                        {formatDateTime(order.createdAt)} · {orderZone(order)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 font-semibold">
                      {formatNaira(order.totalKobo)}
                      <ChevronRight aria-hidden className="h-4 w-4 text-ink-muted" />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <Badge tone={orderStatusTone(order.status)}>
                      {ORDER_STATUS_LABELS[order.status]}
                    </Badge>
                    <PaymentCell order={order} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data && (before || data.nextBefore) && (
        <div className="mt-4 flex gap-2">
          {before && (
            <Link href={ordersHref(status)} className={buttonClass('secondary')}>
              Newest orders
            </Link>
          )}
          {data.nextBefore && (
            <Link href={ordersHref(status, data.nextBefore)} className={buttonClass('secondary')}>
              Older orders
            </Link>
          )}
        </div>
      )}
    </>
  );
}
