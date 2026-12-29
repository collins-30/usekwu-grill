'use client';

import {
  ArrowRight,
  Bike,
  CheckCircle2,
  Clock,
  CreditCard,
  Landmark,
  MapPin,
  Percent,
  Plus,
  ReceiptText,
  RefreshCw,
  ShieldAlert,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { CountUp, Reveal } from '@/components/motion';
import { Badge, Button, ErrorBox, GlassCard, PageHeader, Skeleton } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { countLabel, loadStatus, loadToday } from '@/lib/dashboard';
import { formatNaira } from '@/lib/money';
import { customerName, formatDateTime, ORDER_STATUS_LABELS, orderStatusTone } from '@/lib/orders';
import { PAYMENT_STATUS_LABELS, paymentStatusTone } from '@/lib/payments';
import type { OrderSummary, ReviewPayment } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

const REFRESH_MS = 30_000;

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos',
  hour: '2-digit',
  minute: '2-digit',
});

/** Wraps a loader so we know when its data was fetched. */
const stamped =
  <T,>(load: () => Promise<T>) =>
  () =>
    load().then((value) => ({ value, at: Date.now() }));

/**
 * The manager's overview. Every number comes from the API; widgets load (and fail) on their own,
 * and old numbers stay on screen while a refresh is running.
 */
export default function DashboardPage() {
  const [tick, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);

  // Every 30 seconds while the tab is visible, and straight away when it becomes visible again.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') setTick((t) => t + 1);
    }, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') setTick((t) => t + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const today = useLoad(
    stamped(() => loadToday()),
    [tick],
  );
  const awaiting = useLoad(
    stamped(() => loadStatus('PENDING_PAYMENT')),
    [tick],
  );
  const confirmed = useLoad(
    stamped(() => loadStatus('CONFIRMED')),
    [tick],
  );
  const review = useLoad(
    stamped(() =>
      apiFetch<{ payments: ReviewPayment[] }>('/admin/payments/review').then(
        (r) => r.payments.length,
      ),
    ),
    [tick],
  );

  const all = [today, awaiting, confirmed, review];
  const refreshing = all.some((w) => w.loading);
  const stamps = all.flatMap((w) => (w.data ? [w.data.at] : []));
  // The oldest data on screen, so "Updated" never claims more than is true
  const updatedAt = stamps.length ? Math.min(...stamps) : null;

  return (
    <>
      <PageHeader
        title="Dashboard"
        actions={
          <div className="on-green flex items-center gap-3">
            {updatedAt && (
              <span className="text-sm text-cream/85">Updated {timeFormat.format(updatedAt)}</span>
            )}
            <Button variant="secondary" disabled={refreshing} onClick={refresh}>
              <RefreshCw
                aria-hidden
                className={`h-4 w-4 motion-reduce:animate-none ${refreshing ? 'animate-spin' : ''}`}
              />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </Button>
          </div>
        }
      />

      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <Reveal index={0} className="h-full">
            <TodayHero state={today} />
          </Reveal>
          <Reveal index={1} className="h-full">
            <QuickActions />
          </Reveal>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Reveal index={2} className="h-full">
            <StatCard
              label="Awaiting payment"
              hint="All open orders"
              href="/orders?status=PENDING_PAYMENT"
              icon={Clock}
              count={
                awaiting.data && {
                  n: awaiting.data.value.orders.length,
                  more: awaiting.data.value.more,
                }
              }
              error={awaiting.error}
            />
          </Reveal>
          <Reveal index={3} className="h-full">
            <StatCard
              label="Confirmed"
              hint="All open orders"
              href="/orders?status=CONFIRMED"
              icon={CheckCircle2}
              count={
                confirmed.data && {
                  n: confirmed.data.value.orders.length,
                  more: confirmed.data.value.more,
                }
              }
              error={confirmed.error}
            />
          </Reveal>
          <Reveal index={4} className="h-full">
            <StatCard
              label="Needs review"
              hint="Payments to deal with"
              href="/review"
              icon={ShieldAlert}
              count={review.data && { n: review.data.value, more: false }}
              error={review.error}
            />
          </Reveal>
        </div>

        <Reveal index={5}>
          <TodayKpis state={today} />
        </Reveal>

        <div className="grid gap-6 lg:grid-cols-2">
          <Reveal index={6} className="h-full">
            <AwaitingList state={awaiting} />
          </Reveal>
          <Reveal index={7} className="h-full">
            <LatestOrders state={today} />
          </Reveal>
        </div>
      </div>
    </>
  );
}

type Loaded<T> = { data: { value: T; at: number } | null; error: string | null };

// ── 1. Today ──

function TodayHero({ state }: { state: Loaded<Awaited<ReturnType<typeof loadToday>>> }) {
  const t = state.data?.value;
  return (
    <GlassCard variant="green" className="flex h-full flex-col justify-between gap-6 p-6">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-cream/80">Today · Port Harcourt time</p>
        {t ? (
          <p className="text-5xl font-bold tracking-tight">
            <CountUp value={t.count} format={(n) => countLabel(Math.round(n), t.capped)} />
            <span className="ml-2 text-lg font-semibold text-cream/80">
              {t.count === 1 && !t.capped ? 'order placed' : 'orders placed'}
            </span>
          </p>
        ) : (
          !state.error && <Skeleton className="h-12 w-40" />
        )}
      </div>

      {state.error && (
        <div className="rounded-xl bg-cream p-0.5">
          <ErrorBox message={state.error} />
        </div>
      )}

      {t && (
        <div className="panel-tint p-4">
          <p className="text-sm font-semibold text-cream/80">Paid orders placed today</p>
          {t.paidKobo !== null ? (
            <p className="text-2xl font-bold">
              <CountUp value={t.paidKobo} format={(k) => formatNaira(Math.round(k / 100) * 100)} />
              <span className="ml-2 text-sm font-medium text-cream/80">
                from {t.paidCount} {t.paidCount === 1 ? 'order' : 'orders'}
              </span>
            </p>
          ) : (
            <p className="text-sm text-cream/90">
              More than {t.count} orders today, too many to total here. See Orders for the full
              list.
            </p>
          )}
        </div>
      )}
      {!t && !state.error && <Skeleton className="h-20 w-full" />}

      <div>
        <Link
          href="/orders"
          className="inline-flex items-center gap-2 rounded-xl bg-cream px-4 py-2 text-sm font-semibold text-forest-900 hover:bg-cream-50"
        >
          View orders <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      </div>
    </GlassCard>
  );
}

// ── 2. Stat cards ──

function StatCard({
  label,
  hint,
  href,
  icon: Icon,
  count,
  error,
}: {
  label: string;
  hint: string;
  href: string;
  icon: LucideIcon;
  /** n orders; more = another page exists, shown as "n+" */
  count: { n: number; more: boolean } | null;
  error: string | null;
}) {
  return (
    <Link href={href} className="glass-card lift block h-full p-5 hover:bg-white/90">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-ink-muted">{label}</p>
          {count !== null ? (
            <p className="text-3xl font-bold tracking-tight">
              <CountUp value={count.n} format={(n) => countLabel(Math.round(n), count.more)} />
            </p>
          ) : error ? (
            <p className="text-sm text-danger-ink">Couldn&apos;t load: {error}</p>
          ) : (
            <Skeleton className="h-9 w-16" />
          )}
          <p className="text-xs text-ink-muted">{hint}</p>
        </div>
        <span className="rounded-xl bg-forest-900/8 p-2 text-forest-700">
          <Icon aria-hidden className="h-5 w-5" />
        </span>
      </div>
    </Link>
  );
}

// ── 3. Today at a glance ──

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function TodayKpis({ state }: { state: Loaded<Awaited<ReturnType<typeof loadToday>>> }) {
  const t = state.data?.value;
  const b = t?.breakdown;
  return (
    <GlassCard variant="strong" className="p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">Today at a glance</h2>
        <p className="text-xs text-ink-muted">
          Orders placed today · paid means the payment went through
        </p>
      </div>

      <ErrorBox message={state.error} />
      {!t && !state.error && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      )}
      {t && !b && (
        <p className="text-sm text-ink-muted">
          More than {t.count} orders today, too many to work these out here. See Orders for the full
          list.
        </p>
      )}
      {t && b && t.paidKobo !== null && t.paidCount !== null && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Kpi
            icon={ReceiptText}
            label="Average paid order"
            value={
              t.paidCount > 0 ? (
                <CountUp
                  value={Math.round(t.paidKobo / t.paidCount)}
                  format={(k) => formatNaira(Math.round(k))}
                />
              ) : (
                '—'
              )
            }
            hint={
              t.paidCount > 0
                ? `Across ${plural(t.paidCount, 'paid order', 'paid orders')}`
                : 'No paid orders yet'
            }
          />
          <Kpi
            icon={Percent}
            label="Paid"
            value={t.count > 0 ? `${Math.round((t.paidCount / t.count) * 100)}%` : '—'}
            hint={
              t.count > 0
                ? `${t.paidCount} of ${plural(t.count, 'order', 'orders')}`
                : 'No orders yet'
            }
          />
          <Kpi
            icon={CreditCard}
            label="Card (Monnify)"
            value={<CountUp value={b.card.kobo} format={(k) => formatNaira(Math.round(k))} />}
            hint={plural(b.card.count, 'paid order', 'paid orders')}
          />
          <Kpi
            icon={Landmark}
            label="Bank transfer"
            value={<CountUp value={b.transfer.kobo} format={(k) => formatNaira(Math.round(k))} />}
            hint={plural(b.transfer.count, 'paid order', 'paid orders')}
          />
          <Kpi
            icon={Bike}
            label="Delivery / pickup"
            value={`${b.delivery} / ${b.pickup}`}
            hint="Orders by how they get to the customer"
          />
          <Kpi
            icon={XCircle}
            label="Cancelled"
            value={String(b.cancelled)}
            hint={
              t.count > 0
                ? `Of ${plural(t.count, 'order', 'orders')} placed today`
                : 'No orders yet'
            }
          />
        </dl>
      )}
    </GlassCard>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  hint: string;
}) {
  return (
    <div className="panel-tint flex min-w-0 flex-col gap-1 p-4">
      <dt className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
        <Icon aria-hidden className="h-4 w-4 shrink-0 text-forest-700" />
        <span className="truncate">{label}</span>
      </dt>
      <dd className="text-xl font-bold tracking-tight break-words sm:text-2xl">{value}</dd>
      <dd className="text-xs text-ink-muted">{hint}</dd>
    </div>
  );
}

// ── 4. Awaiting payment ──

function PaymentMethodTag({ order }: { order: OrderSummary }) {
  if (order.payment?.method === 'TRANSFER') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-warning/25 px-2 py-0.5 text-xs font-semibold text-warning-ink">
        <Landmark aria-hidden className="h-3.5 w-3.5" /> Bank transfer
      </span>
    );
  }
  if (order.payment?.method === 'CARD') {
    return <span className="text-xs font-medium text-ink-muted">Card</span>;
  }
  return <span className="text-xs text-ink-muted">No payment chosen yet</span>;
}

function WidgetCard({
  title,
  footer,
  children,
}: {
  title: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <GlassCard variant="strong" className="flex h-full flex-col p-5">
      <h2 className="mb-3 text-base font-bold">{title}</h2>
      <div className="flex-1">{children}</div>
      {footer && <div className="mt-3 border-t border-forest-900/10 pt-3">{footer}</div>}
    </GlassCard>
  );
}

function RowsSkeleton() {
  return (
    <div className="space-y-2">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

function AwaitingList({ state }: { state: Loaded<Awaited<ReturnType<typeof loadStatus>>> }) {
  const s = state.data?.value;
  const shown = s?.orders.slice(0, 6) ?? [];
  return (
    <WidgetCard
      title="Awaiting payment"
      footer={
        s && s.orders.length > 0 ? (
          <Link
            href="/orders?status=PENDING_PAYMENT"
            className="inline-flex items-center gap-1 text-sm font-semibold text-forest-700 underline"
          >
            View all awaiting payment <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        ) : undefined
      }
    >
      <ErrorBox message={state.error} />
      {!s && !state.error && <RowsSkeleton />}
      {s && s.orders.length === 0 && (
        <p className="text-sm text-ink-muted">Nothing is awaiting payment.</p>
      )}
      {shown.length > 0 && (
        <ul className="divide-y divide-forest-900/10">
          {shown.map((order) => (
            <li key={order.id}>
              <Link
                href={`/orders/${order.id}`}
                className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-forest-900/5"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-sm font-semibold">
                    #{order.number} · {customerName(order.customer)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <PaymentMethodTag order={order} />
                    <span className="text-xs text-ink-muted">
                      {formatDateTime(order.createdAt)}
                    </span>
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold">
                  {formatNaira(order.totalKobo)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

// ── 5. Latest orders ──

function LatestOrders({ state }: { state: Loaded<Awaited<ReturnType<typeof loadToday>>> }) {
  const latest = state.data?.value.latest;
  return (
    <WidgetCard
      title="Latest orders"
      footer={
        latest && latest.length > 0 ? (
          <Link
            href="/orders"
            className="inline-flex items-center gap-1 text-sm font-semibold text-forest-700 underline"
          >
            All orders <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        ) : undefined
      }
    >
      <ErrorBox message={state.error} />
      {!latest && !state.error && <RowsSkeleton />}
      {latest && latest.length === 0 && <p className="text-sm text-ink-muted">No orders yet.</p>}
      {latest && latest.length > 0 && (
        <ul className="divide-y divide-forest-900/10">
          {latest.map((order) => (
            <li key={order.id}>
              <Link
                href={`/orders/${order.id}`}
                className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-forest-900/5"
              >
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-semibold">
                    #{order.number} · {customerName(order.customer)}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={orderStatusTone(order.status)}>
                      {ORDER_STATUS_LABELS[order.status]}
                    </Badge>
                    {order.payment && (
                      <Badge tone={paymentStatusTone(order.payment.status)}>
                        {order.payment.method === 'CARD' ? 'Card' : 'Transfer'}:{' '}
                        {PAYMENT_STATUS_LABELS[order.payment.status]}
                      </Badge>
                    )}
                    {order.needsReview && <Badge tone="red">Review</Badge>}
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold">
                  {formatNaira(order.totalKobo)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

// ── 6. Quick actions ──

const ACTIONS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/products/new', label: 'Add product', icon: Plus },
  { href: '/zones', label: 'Delivery zones', icon: MapPin },
  { href: '/review', label: 'Needs review', icon: ShieldAlert },
  { href: '/settings', label: 'Bank transfer account', icon: Landmark },
];

function QuickActions() {
  return (
    <GlassCard className="h-full p-5">
      <h2 className="mb-3 text-base font-bold">Quick actions</h2>
      <ul className="grid grid-cols-2 gap-3">
        {ACTIONS.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="panel-tint lift flex h-full flex-col items-start gap-2 p-4 text-sm font-semibold hover:bg-forest-900/8"
            >
              <span className="rounded-xl bg-forest-900 p-2 text-cream">
                <Icon aria-hidden className="h-4 w-4" />
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}
