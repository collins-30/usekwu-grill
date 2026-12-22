'use client';

import Link from 'next/link';
import { ManagerPaymentView } from '@/components/payment-section';
import { Badge, Button, ErrorBox, PageHeader, Spinner } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { formatNaira } from '@/lib/money';
import { customerName, ORDER_STATUS_LABELS, orderStatusTone } from '@/lib/orders';
import type { ReviewPayment } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

/** Payments a manager must deal with: late payments, wrong amounts, failed refunds. */
export default function ReviewPage() {
  const { data, error, loading, reload } = useLoad(() =>
    apiFetch<{ payments: ReviewPayment[] }>('/admin/payments/review').then((r) => r.payments),
  );

  return (
    <>
      <PageHeader
        title="Needs review"
        actions={
          <Button variant="secondary" disabled={loading} onClick={reload}>
            {loading ? 'Loading…' : 'Refresh'}
          </Button>
        }
      />
      <p className="mb-4 max-w-2xl text-sm text-stone-600">
        Money that arrived but could not be used for its order: paid after the order was cancelled,
        paid twice, or the wrong amount. Refund late card payments here, or contact the customer,
        then note what you did.
      </p>
      <ErrorBox message={error} />
      {loading && !data && <Spinner />}
      {data?.length === 0 && <p className="text-sm text-stone-500">Nothing needs review.</p>}
      <ul className="space-y-4 text-sm">
        {data?.map((payment) => (
          <li
            key={payment.id}
            className="space-y-3 rounded-xl border border-stone-200 bg-white p-5"
          >
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/orders/${payment.order.id}`}
                className="font-semibold text-brand-600 underline"
              >
                Order #{payment.order.number}
              </Link>
              <Badge tone={orderStatusTone(payment.order.status)}>
                {ORDER_STATUS_LABELS[payment.order.status]}
              </Badge>
              <span>Total {formatNaira(payment.order.totalKobo)}</span>
              <span className="text-stone-600">
                {customerName(payment.order.customer)} ·{' '}
                <a href={`tel:${payment.order.contactPhone}`} className="underline">
                  {payment.order.contactPhone}
                </a>
              </span>
            </div>
            <ManagerPaymentView payment={payment} onChanged={reload} />
          </li>
        ))}
      </ul>
    </>
  );
}
