import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { PrismaClient } from '../db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { OrderStatus } from '../generated/prisma/enums.js';
import { notFound, parse } from '../http/errors.js';
import { managerPaymentSelect, refundBlocker, staffPaymentSelect } from '../payments/admin-view.js';
import { currentUser, requireRole } from '../plugins/auth.js';
import { orderSelect } from './orders.js';

export const ORDERS_PAGE_SIZE = 50;

type ManagerPayment = Prisma.PaymentGetPayload<{ select: typeof managerPaymentSelect }>;

const ListQuery = z.object({
  status: z.enum(OrderStatus).optional(),
  /** Only orders with a number below this one: the previous page's `nextBefore`. */
  before: z.coerce.number().int().min(1).max(2_147_483_647).optional(),
});
const IdParams = z.object({ id: z.string().min(1) });

/**
 * Read-only orders for staff (managers, kitchen, dispatchers). Registered under /admin.
 * Everyone sees whether an order is paid; only managers see payment references and the log.
 */
export const adminOrderRoutes: FastifyPluginAsync<{ prisma: PrismaClient }> = async (
  app,
  { prisma },
) => {
  app.addHook('onRequest', app.authenticate);
  app.addHook('onRequest', requireRole('MANAGER', 'KITCHEN', 'DISPATCHER'));

  app.get('/orders', async (request) => {
    const { status, before } = parse(ListQuery, request.query);
    // Order numbers only go up, so "highest number first" is "newest first". One extra row
    // tells us whether there is another page.
    const rows = await prisma.order.findMany({
      where: { status, number: before === undefined ? undefined : { lt: before } },
      orderBy: { number: 'desc' },
      take: ORDERS_PAGE_SIZE + 1,
      select: {
        id: true,
        number: true,
        status: true,
        fulfilment: true,
        deliveryZoneName: true,
        totalKobo: true,
        createdAt: true,
        customer: { select: { name: true, email: true } },
        payments: {
          orderBy: { createdAt: 'desc' },
          select: { method: true, status: true, needsReview: true },
        },
      },
    });
    const orders = rows.slice(0, ORDERS_PAGE_SIZE).map(({ payments, ...order }) => ({
      ...order,
      payment: payments[0] ? { method: payments[0].method, status: payments[0].status } : null,
      needsReview: payments.some((p) => p.needsReview),
    }));
    return {
      orders,
      nextBefore: rows.length > ORDERS_PAGE_SIZE ? orders[orders.length - 1]!.number : null,
    };
  });

  app.get('/orders/:id', async (request) => {
    const { id } = parse(IdParams, request.params);
    const isManager = currentUser(request).role === 'MANAGER';
    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        ...orderSelect,
        customer: { select: { name: true, email: true } },
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, fromStatus: true, toStatus: true, note: true, createdAt: true },
        },
        payments: {
          orderBy: { createdAt: 'asc' },
          select: isManager ? managerPaymentSelect : staffPaymentSelect,
        },
      },
    });
    if (!order) throw notFound('Order');
    if (!isManager) return { order };
    const payments = (order.payments as unknown as ManagerPayment[]).map((payment) => ({
      ...payment,
      refundBlockedBecause: refundBlocker(payment, order.status),
    }));
    return { order: { ...order, payments } };
  });
};
