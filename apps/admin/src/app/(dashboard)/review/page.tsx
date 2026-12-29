'use client';

import Link from 'next/link';
import { ManagerPaymentView } from '@/components/payment-section';
import {
  Badge,
  Button,
  EmptyState,
  ErrorBox,
  GlassCard,
  PageHeader,
  PageIntro,
  Skeleton,
} from '@/components/ui';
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
      <PageIntro>
        Money that arrived but could not be used for its order: paid after the order was cancelled,
        paid twice, or the wrong amount. Refund late card payments here, or contact the customer,
        then note what you did.
      </PageIntro>
      <ErrorBox message={error} />
      {loading && !data && (
        <GlassCard variant="strong" className="space-y-3 p-5">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-28 w-full" />
        </GlassCard>
      )}
      {data?.length === 0 && <EmptyState>Nothing needs review.</EmptyState>}
      <ul className="space-y-4 text-sm">
        {data?.map((payment) => (
          <li key={payment.id}>
            <GlassCard variant="strong" className="space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={`/orders/${payment.order.id}`}
                  className="font-bold text-forest-700 underline"
                >
                  Order #{payment.order.number}
                </Link>
                <Badge tone={orderStatusTone(payment.order.status)}>
                  {ORDER_STATUS_LABELS[payment.order.status]}
                </Badge>
                <span>Total {formatNaira(payment.order.totalKobo)}</span>
                <span className="text-ink-muted">
                  {customerName(payment.order.customer)} ·{' '}
                  <a href={`tel:${payment.order.contactPhone}`} className="underline">
                    {payment.order.contactPhone}
                  </a>
                </span>
              </div>
              <ManagerPaymentView payment={payment} onChanged={reload} />
            </GlassCard>
          </li>
        ))}
      </ul>
    </>
  );
}
