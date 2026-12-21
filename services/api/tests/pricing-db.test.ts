import { beforeEach, describe, expect, it } from 'vitest';
import { quoteCart } from '../src/checkout/pricing.js';
import { HttpError } from '../src/http/errors.js';
import { prisma, resetDb } from './helpers.js';

/** quoteCart against the real database: the engine always uses CURRENT stored prices. */
describe('quoteCart (database prices)', () => {
  const zone = { id: 'z', name: 'Woji', feeKobo: 150000 };
  let chicken: { id: string; variants: { id: string; name: string }[]; addOns: { id: string }[] };

  beforeEach(async () => {
    await resetDb();
    const category = await prisma.category.create({ data: { name: 'Grills' } });
    chicken = await prisma.product.create({
      data: {
        categoryId: category.id,
        name: 'Grilled Chicken',
        variants: {
          create: [
            { name: 'Small', priceKobo: 500000 },
            { name: 'Large', priceKobo: 700000 },
          ],
        },
        addOns: { create: [{ name: 'Extra Chips', priceKobo: 50000 }] },
      },
      include: { variants: { orderBy: { priceKobo: 'asc' } }, addOns: true },
    });
  });

  const largeWithChips = () => [
    {
      productId: chicken.id,
      variantId: chicken.variants[1]!.id,
      addOnIds: [chicken.addOns[0]!.id],
      quantity: 2,
    },
  ];

  it('prices with the stored prices', async () => {
    const quote = await quoteCart(prisma, largeWithChips(), zone);
    expect(quote.lines[0]).toMatchObject({ variantName: 'Large', lineTotalKobo: 1500000 });
    expect(quote.totalKobo).toBe(1650000);
  });

  it('picks up a price change made after the item was added (SHOP-03 basis)', async () => {
    const before = await quoteCart(prisma, largeWithChips(), zone);
    await prisma.variant.update({
      where: { id: chicken.variants[1]!.id },
      data: { priceKobo: 800000 },
    });

    const after = await quoteCart(prisma, largeWithChips(), zone);

    expect(after.totalKobo).toBe(before.totalKobo + 2 * 100000);
  });

  it('rejects an item made unavailable after it was added (SHOP-06)', async () => {
    await prisma.product.update({ where: { id: chicken.id }, data: { isAvailable: false } });

    const error = await quoteCart(prisma, largeWithChips(), zone).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ statusCode: 422, code: 'CART_INVALID' });
  });

  it('treats a product in a hidden category as unavailable', async () => {
    await prisma.category.updateMany({ data: { isAvailable: false } });
    const error = await quoteCart(prisma, largeWithChips(), zone).catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: 'CART_INVALID',
      details: [
        expect.objectContaining({
          problems: [expect.objectContaining({ code: 'PRODUCT_UNAVAILABLE' })],
        }),
      ],
    });
  });
});
