import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, prisma, resetDb } from './helpers.js';

describe('GET /menu (public)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(() => app.close());

  beforeEach(async () => {
    await resetDb();
    // Visible category with a mix of available / unavailable things
    await prisma.category.create({
      data: {
        name: 'Grills',
        sortOrder: 1,
        products: {
          create: [
            {
              name: 'Beef Suya',
              sortOrder: 1,
              variants: {
                create: [
                  { name: 'Large', priceKobo: 350000, sortOrder: 2 },
                  { name: 'Small', priceKobo: 200000, sortOrder: 1 },
                  { name: 'Jumbo', priceKobo: 500000, isAvailable: false },
                ],
              },
              addOns: {
                create: [
                  { name: 'Extra yaji', priceKobo: 20000 },
                  { name: 'Sold-out add-on', priceKobo: 1, isAvailable: false },
                ],
              },
            },
            {
              name: 'Hidden Product',
              isAvailable: false,
              variants: { create: [{ name: 'Regular', priceKobo: 100 }] },
            },
            {
              name: 'No Sellable Variants',
              variants: { create: [{ name: 'Regular', priceKobo: 100, isAvailable: false }] },
            },
          ],
        },
      },
    });
    await prisma.category.create({
      data: {
        name: 'Drinks',
        sortOrder: 0,
        products: {
          create: [{ name: 'Zobo', variants: { create: [{ name: '50cl', priceKobo: 70000 }] } }],
        },
      },
    });
    await prisma.category.create({
      data: {
        name: 'Hidden Category',
        isAvailable: false,
        products: {
          create: [{ name: 'Secret', variants: { create: [{ name: 'R', priceKobo: 1 }] } }],
        },
      },
    });
    await prisma.category.create({ data: { name: 'Empty Category' } });
  });

  it('is public (no token needed)', async () => {
    const res = await app.inject({ method: 'GET', url: '/menu' });
    expect(res.statusCode).toBe(200);
  });

  it('returns only available items, in sort order', async () => {
    const { categories } = (await app.inject({ method: 'GET', url: '/menu' })).json();

    // Hidden + empty categories are excluded; Drinks (sortOrder 0) comes first
    expect(categories.map((c: { name: string }) => c.name)).toEqual(['Drinks', 'Grills']);

    const grills = categories[1];
    // Hidden product and product without sellable variants are excluded
    expect(grills.products.map((p: { name: string }) => p.name)).toEqual(['Beef Suya']);

    const suya = grills.products[0];
    expect(suya.variants).toEqual([
      { id: expect.any(String), name: 'Small', priceKobo: 200000 },
      { id: expect.any(String), name: 'Large', priceKobo: 350000 },
    ]);
    expect(suya.addOns).toEqual([{ id: expect.any(String), name: 'Extra yaji', priceKobo: 20000 }]);
  });

  it('does not leak admin-only fields', async () => {
    const { categories } = (await app.inject({ method: 'GET', url: '/menu' })).json();
    const product = categories[0].products[0];
    expect(Object.keys(product).sort()).toEqual(
      ['addOns', 'description', 'id', 'imageUrl', 'name', 'variants'].sort(),
    );
  });
});
