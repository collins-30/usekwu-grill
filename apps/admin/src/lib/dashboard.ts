import { apiFetch } from './api';
import type { OrderStatus, OrderSummary } from './types';

/**
 * Numbers for the manager's dashboard, worked out from GET /admin/orders (newest first, 50 per
 * page, `status` filter, `before` cursor). Nothing here is estimated: when the pages we read
 * can't give an exact answer, the result says so and the screen shows "50+" / "200+" instead.
 */

interface OrdersPage {
  orders: OrderSummary[];
  nextBefore: number | null;
}

/** How many pages we read back for "today" (4 × 50 = 200 orders). */
export const TODAY_MAX_PAGES = 4;

// "Today" is the calendar day in Port Harcourt, whatever the device's clock zone says.
const lagosDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Lagos',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const lagosDayKey = (date: Date) => lagosDay.format(date); // "2026-12-28"

const fetchPage = (query: URLSearchParams) =>
  apiFetch<OrdersPage>(`/admin/orders${query.size ? `?${query}` : ''}`);

export interface TodaySummary {
  /** Orders placed today; when `capped` it is at least this many. */
  count: number;
  /** More orders today than the pages we read: show "200+" and no money total. */
  capped: boolean;
  /** Sum of totals of today's orders whose latest payment SUCCEEDED (null when capped). */
  paidKobo: number | null;
  paidCount: number | null;
  /** The newest orders overall, for "Latest orders". */
  latest: OrderSummary[];
  /** How today went, worked out from every order placed today (null when capped). */
  breakdown: TodayBreakdown | null;
}

export interface MethodTotal {
  count: number;
  kobo: number;
}

export interface TodayBreakdown {
  /** Paid orders by how they were paid (the latest payment SUCCEEDED). */
  card: MethodTotal;
  transfer: MethodTotal;
  delivery: number;
  pickup: number;
  cancelled: number;
}

const total = (orders: OrderSummary[]): MethodTotal => ({
  count: orders.length,
  kobo: orders.reduce((sum, o) => sum + o.totalKobo, 0),
});

function breakdownOf(todays: OrderSummary[], paid: OrderSummary[]): TodayBreakdown {
  const count = (keep: (o: OrderSummary) => boolean) => todays.filter(keep).length;
  return {
    card: total(paid.filter((o) => o.payment?.method === 'CARD')),
    transfer: total(paid.filter((o) => o.payment?.method === 'TRANSFER')),
    delivery: count((o) => o.fulfilment === 'DELIVERY'),
    pickup: count((o) => o.fulfilment === 'PICKUP'),
    cancelled: count((o) => o.status === 'CANCELLED'),
  };
}

export async function loadToday(now = new Date()): Promise<TodaySummary> {
  const today = lagosDayKey(now);
  const todays: OrderSummary[] = [];
  let latest: OrderSummary[] = [];
  let before: number | null = null;
  let reachedOlder = false;

  for (let page = 0; page < TODAY_MAX_PAGES; page++) {
    const query = new URLSearchParams();
    if (before) query.set('before', String(before));
    const { orders, nextBefore } = await fetchPage(query);
    if (page === 0) latest = orders.slice(0, 8);

    for (const order of orders) {
      if (lagosDayKey(new Date(order.createdAt)) === today) todays.push(order);
      else reachedOlder = true;
    }
    // Newest first: once a page holds an older order, the rest of the list is older too.
    if (reachedOlder || nextBefore === null) {
      reachedOlder = true;
      break;
    }
    before = nextBefore;
  }

  const capped = !reachedOlder;
  const paid = todays.filter((o) => o.payment?.status === 'SUCCEEDED');
  return {
    count: todays.length,
    capped,
    paidKobo: capped ? null : paid.reduce((sum, o) => sum + o.totalKobo, 0),
    paidCount: capped ? null : paid.length,
    latest,
    breakdown: capped ? null : breakdownOf(todays, paid),
  };
}

export interface StatusSummary {
  /** Newest orders with this status (up to one page). */
  orders: OrderSummary[];
  /** There are more than one page: show "50+". */
  more: boolean;
}

/** All open orders with a status (not only today's), from the first page of the list. */
export async function loadStatus(status: OrderStatus): Promise<StatusSummary> {
  const { orders, nextBefore } = await fetchPage(new URLSearchParams({ status }));
  return { orders, more: nextBefore !== null };
}

export const countLabel = (count: number, more: boolean) => (more ? `${count}+` : String(count));
