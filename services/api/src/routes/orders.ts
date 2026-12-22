import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { MAX_LINES, type Quote, quoteCart } from '../checkout/pricing.js';
import type { Config } from '../config.js';
import { isUniqueViolation, type PrismaClient } from '../db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { HttpError, notFound, parse } from '../http/errors.js';
import { requireActiveZone } from '../lib/delivery-zones.js';
import { nigerianPhone } from '../lib/phone.js';
import { paymentState } from '../payments/payment-state.js';
import { currentUser } from '../plugins/auth.js';

export const PRICE_CHANGED = 'PRICE_CHANGED';
export const PHONE_REQUIRED = 'PHONE_REQUIRED';

// ───────────────────────────── Validation ─────────────────────────────

// z.object (not strictObject) on purpose: any price or total fields an app adds are
// dropped and never used. Everything is recalculated on the server (SHOP-05).
const CartItem = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1),
  addOnIds: z.array(z.string().min(1)).max(30).default([]),
  // Range checked by the pricing engine, so a bad quantity is reported per line (CART_INVALID)
  quantity: z.number(),
});
const Items = z.array(CartItem).max(MAX_LINES);

const QuoteBody = z.object({ items: Items, addressId: z.string().min(1) });

const OrderBody = z.object({
  items: Items,
  addressId: z.string().min(1),
  /** Defaults to the phone number on the customer's profile */
  contactPhone: nigerianPhone.optional(),
  notes: z
    .string()
    .trim()
    .max(500)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional(),
  /** The total the customer saw and agreed to. Only compared, never charged. */
  expectedTotalKobo: z.number().int().min(0),
});

const IdempotencyKey = z
  .string({ error: 'Send an Idempotency-Key header (a new UUID for each checkout attempt)' })
  .trim()
  .regex(/^[A-Za-z0-9_-]{8,100}$/, 'Idempotency-Key must be 8-100 letters, digits, - or _');

const IdParams = z.object({ id: z.string().min(1) });

// ───────────────────────────── Helpers ─────────────────────────────

export const orderSelect = {
  id: true,
  number: true,
  status: true,
  fulfilment: true,
  deliveryZoneName: true,
  deliveryAddress: true,
  deliveryLandmark: true,
  contactPhone: true,
  notes: true,
  subtotalKobo: true,
  deliveryFeeKobo: true,
  totalKobo: true,
  paymentDueAt: true,
  createdAt: true,
  updatedAt: true,
  items: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      productId: true,
      variantId: true,
      productName: true,
      variantName: true,
      unitPriceKobo: true,
      addOns: true,
      quantity: true,
      lineTotalKobo: true,
    },
  },
} satisfies Prisma.OrderSelect;

type Db = PrismaClient | Prisma.TransactionClient;

/** An order as the customer sees it, plus what to show about its payment. */
const customerOrderSelect = {
  ...orderSelect,
  payments: {
    orderBy: { createdAt: 'desc' },
    select: { method: true, status: true, needsReview: true },
  },
} satisfies Prisma.OrderSelect;

function withPaymentState({
  payments,
  ...order
}: Prisma.OrderGetPayload<{ select: typeof customerOrderSelect }>) {
  return {
    ...order,
    paymentState: paymentState(order.status, payments),
    paymentMethod: payments[0]?.method ?? null,
  };
}

/** The customer's own address (someone else's is "not found", AUTH-03) with an active zone. */
async function loadDeliveryAddress(db: Db, userId: string, addressId: string) {
  const address = await db.address.findFirst({
    where: { id: addressId, userId },
    select: { id: true, label: true, addressLine: true, landmark: true, deliveryZoneId: true },
  });
  if (!address) throw notFound('Address');
  const zone = await requireActiveZone(db, address.deliveryZoneId);
  return { address, zone };
}

function priceChanged(quote: Quote) {
  return new HttpError(
    409,
    'Prices have changed since you last checked. Please review the new total and confirm.',
    { quote },
    PRICE_CHANGED,
  );
}

function idempotencyKeyOf(request: FastifyRequest) {
  return parse(IdempotencyKey, request.headers['idempotency-key']);
}

// ───────────────────────────── Routes ─────────────────────────────

/**
 * Checkout and the customer's own orders. Payment is NOT taken here: a new order waits in
 * PENDING_PAYMENT (card payments via Monnify and POS transfers come in Phase 5).
 */
export const orderRoutes: FastifyPluginAsync<{
  prisma: PrismaClient;
  config: Pick<Config, 'PAYMENT_WINDOW_MINUTES'>;
}> = async (app, { prisma, config }) => {
  app.addHook('onRequest', app.authenticate);

  /** Prices a cart for a saved address. Never trusts prices sent by the app. */
  app.post('/checkout/quote', async (request) => {
    const userId = currentUser(request).id;
    const { items, addressId } = parse(QuoteBody, request.body);
    const { address, zone } = await loadDeliveryAddress(prisma, userId, addressId);
    const quote = await quoteCart(prisma, items, zone);
    return { quote: { ...quote, address } };
  });

  app.post('/orders', async (request, reply) => {
    const user = currentUser(request);
    const idempotencyKey = idempotencyKeyOf(request);

    // A retry of an attempt that already succeeded gets the original order back.
    const findExisting = () =>
      prisma.order.findUnique({
        where: { customerId_idempotencyKey: { customerId: user.id, idempotencyKey } },
        select: orderSelect,
      });
    const existing = await findExisting();
    if (existing) return reply.code(200).send({ order: existing });

    const body = parse(OrderBody, request.body);
    const { address, zone } = await loadDeliveryAddress(prisma, user.id, body.addressId);

    let contactPhone = body.contactPhone;
    if (!contactPhone) {
      const profile = await prisma.user.findUnique({
        where: { id: user.id },
        select: { phone: true },
      });
      contactPhone = profile?.phone ?? undefined;
    }
    if (!contactPhone) {
      throw new HttpError(
        400,
        'Add a phone number so your rider can reach you.',
        undefined,
        PHONE_REQUIRED,
      );
    }

    try {
      const order = await prisma.$transaction(async (tx) => {
        // Price inside the transaction so the order uses exactly the prices it was checked against.
        const quote = await quoteCart(tx, body.items, zone);
        if (quote.totalKobo !== body.expectedTotalKobo) throw priceChanged(quote);

        return tx.order.create({
          data: {
            customerId: user.id,
            idempotencyKey,
            paymentDueAt: new Date(Date.now() + config.PAYMENT_WINDOW_MINUTES * 60_000),
            status: 'PENDING_PAYMENT',
            fulfilment: 'DELIVERY',
            deliveryZoneId: zone.id,
            deliveryZoneName: zone.name,
            deliveryAddress: address.addressLine,
            deliveryLandmark: address.landmark,
            contactPhone,
            notes: body.notes ?? null,
            subtotalKobo: quote.subtotalKobo,
            deliveryFeeKobo: quote.deliveryFeeKobo,
            totalKobo: quote.totalKobo,
            items: {
              create: quote.lines.map((line) => ({
                productId: line.productId,
                variantId: line.variantId,
                productName: line.productName,
                variantName: line.variantName,
                unitPriceKobo: line.unitPriceKobo,
                addOns: line.addOns,
                quantity: line.quantity,
                lineTotalKobo: line.lineTotalKobo,
              })),
            },
            statusHistory: {
              create: {
                toStatus: 'PENDING_PAYMENT',
                changedById: user.id,
                note: 'Order placed, awaiting payment',
              },
            },
          },
          select: orderSelect,
        });
      });
      return reply.code(201).send({ order });
    } catch (error) {
      // Two requests with the same key at the same moment: the loser returns the winner's order.
      if (isUniqueViolation(error)) {
        const winner = await findExisting();
        if (winner) return reply.code(200).send({ order: winner });
      }
      throw error;
    }
  });

  app.get('/orders', async (request) => {
    const orders = await prisma.order.findMany({
      where: { customerId: currentUser(request).id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: customerOrderSelect,
    });
    return { orders: orders.map(withPaymentState) };
  });

  app.get('/orders/:id', async (request) => {
    const { id } = parse(IdParams, request.params);
    const order = await prisma.order.findFirst({
      where: { id, customerId: currentUser(request).id },
      select: customerOrderSelect,
    });
    if (!order) throw notFound('Order');
    return { order: withPaymentState(order) };
  });
};
