'use client';

import { ArrowLeft, MessageSquareText } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { PaymentSection } from '@/components/payment-section';
import {
  Badge,
  Button,
  ErrorBox,
  GlassCard,
  PageHeader,
  Skeleton,
  WarningNote,
} from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { formatNaira } from '@/lib/money';
import {
  customerName,
  formatDateTime,
  ORDER_STATUS_LABELS,
  orderStatusTone,
  orderZone,
} from '@/lib/orders';
import type { OrderDetail } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

/** Order details. Managers can also confirm bank transfers and deal with payment problems. */
export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const {
    data: order,
    error,
    reload,
  } = useLoad(
    () =>
      apiFetch<{ order: OrderDetail }>(`/admin/orders/${encodeURIComponent(id)}`).then(
        (r) => r.order,
      ),
    [id],
  );

  return (
    <>
      <PageHeader
        title={order ? `Order #${order.number}` : 'Order'}
        actions={
          <Button
            variant="secondary"
            // Back keeps the list's filter; a detail page opened directly has no history
            onClick={() => (window.history.length > 1 ? router.back() : router.push('/orders'))}
          >
            <ArrowLeft aria-hidden className="h-4 w-4" />
            Back to orders
          </Button>
        }
      />
      <ErrorBox message={error} />
      {!order && !error && (
        <div className="space-y-4">
          <GlassCard variant="strong" className="space-y-3 p-5">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-24 w-full" />
          </GlassCard>
        </div>
      )}
      {order && <OrderView order={order} onChanged={reload} />}
    </>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <GlassCard variant="strong" className="p-5">
      <h2 className="mb-3 text-base font-bold">{title}</h2>
      {children}
    </GlassCard>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="whitespace-pre-line break-words">{children}</dd>
    </div>
  );
}

function OrderView({ order, onChanged }: { order: OrderDetail; onChanged: () => void }) {
  return (
    <div className="space-y-4 text-sm">
      <div className="on-green flex flex-wrap items-center gap-3 text-cream/90">
        <Badge tone={orderStatusTone(order.status)}>{ORDER_STATUS_LABELS[order.status]}</Badge>
        <span>Placed {formatDateTime(order.createdAt)}</span>
      </div>

      {order.notes && (
        <WarningNote className="flex gap-2 whitespace-pre-line">
          <MessageSquareText aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>Customer note:</strong> {order.notes}
          </div>
        </WarningNote>
      )}

      <PaymentSection order={order} onChanged={onChanged} />

      <Card title="Items">
        <ul className="divide-y divide-forest-900/10">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-4 py-3 first:pt-0">
              <div>
                <p className="font-semibold">
                  {item.quantity} × {item.productName} ({item.variantName})
                </p>
                <p className="text-ink-muted">{formatNaira(item.unitPriceKobo)} each</p>
                {item.addOns.map((addOn) => (
                  <p key={addOn.id} className="text-ink-muted">
                    + {addOn.name} ({formatNaira(addOn.priceKobo)} each)
                  </p>
                ))}
              </div>
              <span>{formatNaira(item.lineTotalKobo)}</span>
            </li>
          ))}
        </ul>
        <dl className="panel-tint mt-2 space-y-1 p-3">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd>{formatNaira(order.subtotalKobo)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Delivery fee</dt>
            <dd>{formatNaira(order.deliveryFeeKobo)}</dd>
          </div>
          <div className="flex justify-between border-t border-forest-900/10 pt-1 text-base font-bold">
            <dt>Total</dt>
            <dd>{formatNaira(order.totalKobo)}</dd>
          </div>
        </dl>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Customer and delivery">
          <dl className="space-y-3">
            <Detail label="Customer">{customerName(order.customer)}</Detail>
            <Detail label="Phone for the rider">
              <a
                href={`tel:${order.contactPhone}`}
                className="font-semibold text-forest-700 underline"
              >
                {order.contactPhone}
              </a>
            </Detail>
            <Detail label="Zone">{orderZone(order)}</Detail>
            {order.deliveryAddress && <Detail label="Address">{order.deliveryAddress}</Detail>}
            {order.deliveryLandmark && <Detail label="Landmark">{order.deliveryLandmark}</Detail>}
          </dl>
        </Card>

        <Card title="History">
          {/* Vertical timeline, oldest first; the newest step has a filled dot */}
          <ol className="relative ml-1.5 space-y-4 border-l-2 border-forest-900/15 pl-5">
            {order.statusHistory.map((entry, index) => {
              const last = index === order.statusHistory.length - 1;
              return (
                <li key={entry.id} className="relative">
                  <span
                    aria-hidden
                    className={`absolute top-1 -left-[27px] h-3 w-3 rounded-full border-2 ${
                      last ? 'border-forest-700 bg-forest-500' : 'border-forest-900/30 bg-white'
                    }`}
                  />
                  <p className="font-semibold">{ORDER_STATUS_LABELS[entry.toStatus]}</p>
                  <p className="text-ink-muted">{formatDateTime(entry.createdAt)}</p>
                  {entry.note && <p className="text-ink-muted">{entry.note}</p>}
                </li>
              );
            })}
          </ol>
        </Card>
      </div>
    </div>
  );
}
