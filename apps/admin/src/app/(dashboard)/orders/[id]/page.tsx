'use client';

import { useParams, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { PaymentSection } from '@/components/payment-section';
import { Badge, Button, ErrorBox, PageHeader, Spinner } from '@/components/ui';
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
            Back to orders
          </Button>
        }
      />
      <ErrorBox message={error} />
      {!order && !error && <Spinner />}
      {order && <OrderView order={order} onChanged={reload} />}
    </>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="whitespace-pre-line break-words">{children}</dd>
    </div>
  );
}

function OrderView({ order, onChanged }: { order: OrderDetail; onChanged: () => void }) {
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-3 text-stone-600">
        <Badge tone={orderStatusTone(order.status)}>{ORDER_STATUS_LABELS[order.status]}</Badge>
        <span>Placed {formatDateTime(order.createdAt)}</span>
      </div>

      {order.notes && (
        <div className="whitespace-pre-line rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
          <strong>Customer note:</strong> {order.notes}
        </div>
      )}

      <PaymentSection order={order} onChanged={onChanged} />

      <Card title="Items">
        <ul className="divide-y divide-stone-200">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-4 py-3 first:pt-0">
              <div>
                <p className="font-medium">
                  {item.quantity} × {item.productName} ({item.variantName})
                </p>
                <p className="text-stone-500">{formatNaira(item.unitPriceKobo)} each</p>
                {item.addOns.map((addOn) => (
                  <p key={addOn.id} className="text-stone-500">
                    + {addOn.name} ({formatNaira(addOn.priceKobo)} each)
                  </p>
                ))}
              </div>
              <span className="tabular-nums">{formatNaira(item.lineTotalKobo)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 border-t border-stone-200 pt-3">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd className="tabular-nums">{formatNaira(order.subtotalKobo)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Delivery fee</dt>
            <dd className="tabular-nums">{formatNaira(order.deliveryFeeKobo)}</dd>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatNaira(order.totalKobo)}</dd>
          </div>
        </dl>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Customer and delivery">
          <dl className="space-y-3">
            <Detail label="Customer">{customerName(order.customer)}</Detail>
            <Detail label="Phone for the rider">
              <a href={`tel:${order.contactPhone}`} className="text-brand-600 underline">
                {order.contactPhone}
              </a>
            </Detail>
            <Detail label="Zone">{orderZone(order)}</Detail>
            {order.deliveryAddress && <Detail label="Address">{order.deliveryAddress}</Detail>}
            {order.deliveryLandmark && <Detail label="Landmark">{order.deliveryLandmark}</Detail>}
          </dl>
        </Card>

        <Card title="History">
          <ol className="space-y-3">
            {order.statusHistory.map((entry) => (
              <li key={entry.id}>
                <p className="font-medium">{ORDER_STATUS_LABELS[entry.toStatus]}</p>
                <p className="text-stone-500">{formatDateTime(entry.createdAt)}</p>
                {entry.note && <p className="text-stone-600">{entry.note}</p>}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}
