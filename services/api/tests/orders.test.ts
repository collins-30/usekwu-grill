import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, buildTestApp, prisma, resetDb, testConfig } from './helpers.js';

interface Ids {
  zone: string;
  category: string;
  chicken: string;
  chickenSmall: string;
  chickenLarge: string;
  chips: string;
  beef: string;
  beefSmall: string;
}

describe('checkout and orders', () => {
  let app: FastifyInstance;
  let ids: Ids;
  let addressId: string;

  const post = (
    url: string,
    payload: object,
    { uid = 'ada', key }: { uid?: string; key?: string } = {},
  ) =>
    app.inject({
      method: 'POST',
      url,
      headers: { ...bearer(uid), ...(key ? { 'idempotency-key': key } : {}) },
      payload,
    });
  const get = (url: string, uid = 'ada') =>
    app.inject({ method: 'GET', url, headers: bearer(uid) });

  /** 2 x Grilled Chicken Large + Extra Chips, 1 x Grilled Beef Small. */
  const cart = () => [
    { productId: ids.chicken, variantId: ids.chickenLarge, addOnIds: [ids.chips], quantity: 2 },
    { productId: ids.beef, variantId: ids.beefSmall, addOnIds: [], quantity: 1 },
  ];
  // (₦7,000 + ₦500) x 2 + ₦3,500 = ₦18,500, plus ₦1,500 delivery = ₦20,000
  const EXPECTED_TOTAL = 2_000_000;

  const placeOrder = (over: object = {}, opts: { uid?: string; key?: string } = {}) =>
    post(
      '/orders',
      { items: cart(), addressId, expectedTotalKobo: EXPECTED_TOTAL, ...over },
      { key: randomUUID(), ...opts },
    );

  async function addAddress(uid: string, zoneId = ids.zone) {
    const res = await post(
      '/me/addresses',
      {
        label: 'Home',
        addressLine: '12 Woji Road',
        landmark: 'Opposite the filling station',
        deliveryZoneId: zoneId,
      },
      { uid },
    );
    expect(res.statusCode, res.body).toBe(201);
    return res.json().address.id as string;
  }

  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    const zone = await prisma.deliveryZone.create({ data: { name: 'Woji', feeKobo: 150_000 } });
    const category = await prisma.category.create({ data: { name: 'Grills' } });
    const chicken = await prisma.product.create({
      data: {
        categoryId: category.id,
        name: 'Grilled Chicken',
        variants: {
          create: [
            { name: 'Small', priceKobo: 500_000, sortOrder: 0 },
            { name: 'Large', priceKobo: 700_000, sortOrder: 1 },
          ],
        },
        addOns: { create: [{ name: 'Extra Chips', priceKobo: 50_000 }] },
      },
      include: { variants: { orderBy: { sortOrder: 'asc' } }, addOns: true },
    });
    const beef = await prisma.product.create({
      data: {
        categoryId: category.id,
        name: 'Grilled Beef',
        variants: { create: [{ name: 'Small', priceKobo: 350_000 }] },
      },
      include: { variants: true },
    });
    ids = {
      zone: zone.id,
      category: category.id,
      chicken: chicken.id,
      chickenSmall: chicken.variants[0]!.id,
      chickenLarge: chicken.variants[1]!.id,
      chips: chicken.addOns[0]!.id,
      beef: beef.id,
      beefSmall: beef.variants[0]!.id,
    };
    // ada has a phone on her profile and one saved address
    await app.inject({
      method: 'PATCH',
      url: '/me',
      headers: bearer('ada'),
      payload: { phone: '0803 123 4567' },
    });
    addressId = await addAddress('ada');
  });

  it('requires sign-in', async () => {
    for (const [method, url] of [
      ['POST', '/checkout/quote'],
      ['POST', '/orders'],
      ['GET', '/orders'],
    ] as const) {
      const res = await app.inject({ method, url, payload: {} });
      expect(res.statusCode, url).toBe(401);
    }
  });

  describe('POST /checkout/quote', () => {
    it('SHOP-02: prices sizes and extras with the delivery fee', async () => {
      const res = await post('/checkout/quote', { items: cart(), addressId });

      expect(res.statusCode).toBe(200);
      const { quote } = res.json();
      expect(
        quote.lines.map(
          (l: { productName: string; variantName: string; lineTotalKobo: number }) => [
            l.productName,
            l.variantName,
            l.lineTotalKobo,
          ],
        ),
      ).toEqual([
        ['Grilled Chicken', 'Large', 1_500_000],
        ['Grilled Beef', 'Small', 350_000],
      ]);
      expect(quote).toMatchObject({
        subtotalKobo: 1_850_000,
        deliveryFeeKobo: 150_000,
        totalKobo: EXPECTED_TOTAL,
        deliveryZone: { id: ids.zone, name: 'Woji', feeKobo: 150_000 },
        address: {
          id: addressId,
          addressLine: '12 Woji Road',
          landmark: 'Opposite the filling station',
        },
      });
    });

    it('SHOP-05: ignores prices sent by the app', async () => {
      const tampered = cart().map((item) => ({ ...item, priceKobo: 1, unitPriceKobo: 1 }));
      const res = await post('/checkout/quote', { items: tampered, addressId, totalKobo: 100 });
      expect(res.statusCode).toBe(200);
      expect(res.json().quote.totalKobo).toBe(EXPECTED_TOTAL);
    });

    it('uses the current zone fee set by the owner', async () => {
      await prisma.deliveryZone.update({ where: { id: ids.zone }, data: { feeKobo: 250_000 } });
      const res = await post('/checkout/quote', { items: cart(), addressId });
      expect(res.json().quote).toMatchObject({ deliveryFeeKobo: 250_000, totalKobo: 2_100_000 });
    });

    it('SHOP-04: refuses an address whose zone is switched off', async () => {
      await prisma.deliveryZone.update({ where: { id: ids.zone }, data: { isActive: false } });
      const res = await post('/checkout/quote', { items: cart(), addressId });
      expect(res.statusCode).toBe(422);
      expect(res.json().code).toBe('ZONE_UNAVAILABLE');
    });

    it('SHOP-06: lists unavailable items', async () => {
      await prisma.product.update({ where: { id: ids.beef }, data: { isAvailable: false } });
      const res = await post('/checkout/quote', { items: cart(), addressId });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({
        code: 'CART_INVALID',
        details: [{ index: 1, productId: ids.beef, productName: 'Grilled Beef' }],
      });
    });

    it("AUTH-03: refuses another customer's address without revealing it", async () => {
      const bolasAddress = await addAddress('bola');
      const res = await post('/checkout/quote', { items: cart(), addressId: bolasAddress });
      expect(res.statusCode).toBe(404);
      expect(res.body).not.toContain('Woji Road');
    });
  });

  describe('POST /orders', () => {
    it('creates a PENDING_PAYMENT order with snapshots, totals and the first status-history row', async () => {
      const res = await placeOrder({ notes: '  Extra pepper please ' });

      expect(res.statusCode, res.body).toBe(201);
      const { order } = res.json();
      expect(order).toMatchObject({
        number: 1,
        status: 'PENDING_PAYMENT',
        fulfilment: 'DELIVERY',
        deliveryZoneName: 'Woji',
        deliveryAddress: '12 Woji Road',
        deliveryLandmark: 'Opposite the filling station',
        contactPhone: '+2348031234567', // defaulted from the profile
        notes: 'Extra pepper please',
        subtotalKobo: 1_850_000,
        deliveryFeeKobo: 150_000,
        totalKobo: EXPECTED_TOTAL,
      });
      expect(order.items).toEqual([
        expect.objectContaining({
          productName: 'Grilled Chicken',
          variantName: 'Large',
          unitPriceKobo: 700_000,
          addOns: [{ id: ids.chips, name: 'Extra Chips', priceKobo: 50_000 }],
          quantity: 2,
          lineTotalKobo: 1_500_000,
        }),
        expect.objectContaining({
          productName: 'Grilled Beef',
          quantity: 1,
          lineTotalKobo: 350_000,
        }),
      ]);

      const history = await prisma.orderStatusHistory.findMany({ where: { orderId: order.id } });
      expect(history).toEqual([
        expect.objectContaining({ fromStatus: null, toStatus: 'PENDING_PAYMENT' }),
      ]);
    });

    it('sets the payment deadline from the card payment window (30 minutes by default)', async () => {
      const before = Date.now();
      const res = await placeOrder();
      const after = Date.now();
      expect(res.statusCode, res.body).toBe(201);

      const dueAt = new Date(res.json().order.paymentDueAt).getTime();
      const windowMs = testConfig.PAYMENT_WINDOW_MINUTES * 60_000;
      expect(testConfig.PAYMENT_WINDOW_MINUTES).toBe(30);
      expect(dueAt).toBeGreaterThanOrEqual(before + windowMs - 1000);
      expect(dueAt).toBeLessThanOrEqual(after + windowMs + 1000);
    });

    it('keeps the snapshot when the menu, zone or address changes later', async () => {
      const { order } = (await placeOrder()).json();
      await prisma.variant.update({
        where: { id: ids.chickenLarge },
        data: { priceKobo: 900_000, name: 'XL' },
      });
      await prisma.deliveryZone.update({
        where: { id: ids.zone },
        data: { name: 'Woji Estate', feeKobo: 1 },
      });
      await prisma.address.update({
        where: { id: addressId },
        data: { addressLine: 'Somewhere else' },
      });

      const again = (await get(`/orders/${order.id}`)).json().order;

      expect(again).toMatchObject({
        totalKobo: EXPECTED_TOTAL,
        deliveryZoneName: 'Woji',
        deliveryAddress: '12 Woji Road',
      });
      expect(again.items[0]).toMatchObject({ variantName: 'Large', unitPriceKobo: 700_000 });
    });

    it('uses and normalises a contact phone given at checkout', async () => {
      const res = await placeOrder({ contactPhone: '0901-234-5678' });
      expect(res.json().order.contactPhone).toBe('+2349012345678');
    });

    it('rejects an invalid contact phone', async () => {
      const res = await placeOrder({ contactPhone: '12345' });
      expect(res.statusCode).toBe(400);
      expect(res.json().details[0]).toMatchObject({ path: 'contactPhone' });
      expect(await prisma.order.count()).toBe(0);
    });

    it('asks for a phone number when neither the checkout nor the profile has one', async () => {
      const bolasAddress = await addAddress('bola');
      const res = await placeOrder({ addressId: bolasAddress }, { uid: 'bola' });
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('PHONE_REQUIRED');
    });

    it('SHOP-03: a price change returns 409 PRICE_CHANGED with the new quote and creates no order', async () => {
      await prisma.variant.update({
        where: { id: ids.chickenLarge },
        data: { priceKobo: 800_000 },
      });

      const res = await placeOrder();

      expect(res.statusCode).toBe(409);
      const body = res.json();
      expect(body.code).toBe('PRICE_CHANGED');
      expect(body.details.quote.totalKobo).toBe(EXPECTED_TOTAL + 2 * 100_000);
      expect(await prisma.order.count()).toBe(0);

      // The customer confirms the new total: the order goes through.
      const confirmed = await placeOrder({ expectedTotalKobo: body.details.quote.totalKobo });
      expect(confirmed.statusCode).toBe(201);
      expect(confirmed.json().order.totalKobo).toBe(2_200_000);
    });

    it('SHOP-03: a delivery fee change also needs confirmation', async () => {
      await prisma.deliveryZone.update({ where: { id: ids.zone }, data: { feeKobo: 200_000 } });
      const res = await placeOrder();
      expect(res.statusCode).toBe(409);
      expect(res.json().details.quote.deliveryFeeKobo).toBe(200_000);
    });

    it('SHOP-04: refuses an address outside the enabled delivery zones and creates no order', async () => {
      await prisma.deliveryZone.update({ where: { id: ids.zone }, data: { isActive: false } });
      const res = await placeOrder();
      expect(res.statusCode).toBe(422);
      expect(res.json().code).toBe('ZONE_UNAVAILABLE');
      expect(await prisma.order.count()).toBe(0);
    });

    it('SHOP-05: ignores tampered prices and totals and charges the recalculated amount', async () => {
      const tampered = cart().map((item) => ({ ...item, unitPriceKobo: 1, lineTotalKobo: 1 }));
      const res = await placeOrder({
        items: tampered,
        totalKobo: 100,
        subtotalKobo: 100,
        deliveryFeeKobo: 0,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().order).toMatchObject({
        subtotalKobo: 1_850_000,
        deliveryFeeKobo: 150_000,
        totalKobo: EXPECTED_TOTAL,
      });
      expect(res.json().order.items[0].unitPriceKobo).toBe(700_000);
    });

    it('SHOP-05: a tampered expected total is not accepted as the price', async () => {
      const res = await placeOrder({ expectedTotalKobo: 100 });
      expect(res.statusCode).toBe(409);
      expect(res.json().details.quote.totalKobo).toBe(EXPECTED_TOTAL);
      expect(await prisma.order.count()).toBe(0);
    });

    it('SHOP-06: an unavailable item blocks the order until the cart is corrected', async () => {
      await prisma.product.update({ where: { id: ids.beef }, data: { isAvailable: false } });

      const res = await placeOrder();
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: 'CART_INVALID', details: [{ index: 1 }] });
      expect(await prisma.order.count()).toBe(0);

      // Remove the unavailable line: the corrected cart goes through.
      const fixed = await placeOrder({ items: [cart()[0]], expectedTotalKobo: 1_650_000 });
      expect(fixed.statusCode).toBe(201);
    });

    describe('Idempotency-Key', () => {
      it('the same key from the same customer returns the original order instead of a second one', async () => {
        const key = randomUUID();
        const first = await placeOrder({}, { key });
        const retry = await placeOrder({}, { key });

        expect(first.statusCode).toBe(201);
        expect(retry.statusCode).toBe(200);
        expect(retry.json().order.id).toBe(first.json().order.id);
        expect(await prisma.order.count()).toBe(1);
      });

      it('concurrent requests with the same key create one order', async () => {
        const key = randomUUID();
        const results = await Promise.all([
          placeOrder({}, { key }),
          placeOrder({}, { key }),
          placeOrder({}, { key }),
        ]);

        expect(results.map((r) => r.statusCode).sort()).toEqual([200, 200, 201]);
        expect(new Set(results.map((r) => r.json().order.id)).size).toBe(1);
        expect(await prisma.order.count()).toBe(1);
      });

      it('a new key creates a new order', async () => {
        await placeOrder();
        await placeOrder();
        expect(await prisma.order.count()).toBe(2);
      });

      it("another customer's key is independent and never returns someone else's order", async () => {
        const key = randomUUID();
        await placeOrder({}, { key });
        await app.inject({
          method: 'PATCH',
          url: '/me',
          headers: bearer('bola'),
          payload: { phone: '08051112222' },
        });
        const bolasAddress = await addAddress('bola');

        const res = await placeOrder({ addressId: bolasAddress }, { uid: 'bola', key });

        expect(res.statusCode).toBe(201);
        expect(res.json().order.contactPhone).toBe('+2348051112222');
        expect(await prisma.order.count()).toBe(2);
      });

      it('is required', async () => {
        const res = await post('/orders', {
          items: cart(),
          addressId,
          expectedTotalKobo: EXPECTED_TOTAL,
        });
        expect(res.statusCode).toBe(400);
        expect(res.json().message).toBe('Validation failed');
        expect(await prisma.order.count()).toBe(0);
      });
    });
  });

  describe('GET /orders', () => {
    it('lists my orders newest first', async () => {
      await placeOrder();
      await placeOrder({ items: [cart()[1]], expectedTotalKobo: 500_000 });

      const res = await get('/orders');

      expect(res.statusCode).toBe(200);
      expect(res.json().orders.map((o: { number: number }) => o.number)).toEqual([2, 1]);
    });

    it('shows what to tell the customer about payment', async () => {
      const placed = (await placeOrder()).json().order;
      const unpaid = await get(`/orders/${placed.id}`);
      expect(unpaid.json().order).toMatchObject({ paymentState: 'UNPAID', paymentMethod: null });
      expect(unpaid.json().order.payments).toBeUndefined();

      await prisma.payment.create({
        data: { orderId: placed.id, method: 'TRANSFER', provider: 'POS', amountKobo: 1 },
      });
      const list = (await get('/orders')).json().orders;
      expect(list[0]).toMatchObject({ paymentState: 'PENDING', paymentMethod: 'TRANSFER' });
    });

    it("AUTH-03: never shows another customer's orders", async () => {
      const { order } = (await placeOrder()).json();

      expect((await get('/orders', 'bola')).json().orders).toEqual([]);

      const res = await get(`/orders/${order.id}`, 'bola');
      expect(res.statusCode).toBe(404);
      expect(res.body).not.toContain('Woji Road');
      expect(res.body).not.toContain('+2348031234567');
    });

    it('returns 404 for an order that does not exist', async () => {
      expect((await get('/orders/nope')).statusCode).toBe(404);
    });
  });
});
