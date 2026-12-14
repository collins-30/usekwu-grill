import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, buildTestApp, createUser, prisma, resetDb } from './helpers.js';

describe('admin menu management', () => {
  let app: FastifyInstance;
  const asManager = bearer('boss');

  const req = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
    headers = asManager,
  ) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) });

  const createCategory = async (name = 'Grills') =>
    (await req('POST', '/admin/categories', { name })).json().category as { id: string };

  const createProduct = async (categoryId: string) =>
    (
      await req('POST', '/admin/products', {
        categoryId,
        name: 'Beef Suya',
        variants: [
          { name: 'Small', priceKobo: 200000 },
          { name: 'Large', priceKobo: 350000 },
        ],
        addOns: [{ name: 'Extra yaji', priceKobo: 20000 }],
      })
    ).json().product as {
      id: string;
      variants: { id: string; name: string }[];
      addOns: { id: string }[];
    };

  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    await createUser('boss', 'MANAGER');
    await createUser('chef', 'KITCHEN');
  });

  describe('access control', () => {
    it('returns 401 without a token', async () => {
      const res = await app.inject({ method: 'GET', url: '/admin/categories' });
      expect(res.statusCode).toBe(401);
    });

    it('returns 403 for customers and non-manager staff', async () => {
      for (const uid of ['someone', 'chef']) {
        const res = await req('POST', '/admin/categories', { name: 'X' }, bearer(uid));
        expect(res.statusCode, uid).toBe(403);
      }
      expect(await prisma.category.count()).toBe(0);
    });
  });

  describe('categories', () => {
    it('creates, lists, updates and deletes a category', async () => {
      const created = await req('POST', '/admin/categories', {
        name: ' Grills ',
        description: 'Hot',
        sortOrder: 2,
      });
      expect(created.statusCode).toBe(201);
      const { id } = created.json().category;
      expect(created.json().category).toMatchObject({ name: 'Grills', isAvailable: true });

      const list = await req('GET', '/admin/categories');
      expect(list.json().categories).toEqual([
        expect.objectContaining({ id, name: 'Grills', productCount: 0 }),
      ]);

      const updated = await req('PATCH', `/admin/categories/${id}`, { isAvailable: false });
      expect(updated.json().category.isAvailable).toBe(false);

      const deleted = await req('DELETE', `/admin/categories/${id}`);
      expect(deleted.statusCode).toBe(204);
      expect(await prisma.category.count()).toBe(0);
    });

    it('rejects a duplicate name with 409', async () => {
      await createCategory('Drinks');
      const res = await req('POST', '/admin/categories', { name: 'Drinks' });
      expect(res.statusCode).toBe(409);
    });

    it('refuses to delete a category that still has products', async () => {
      const category = await createCategory();
      await createProduct(category.id);
      const res = await req('DELETE', `/admin/categories/${category.id}`);
      expect(res.statusCode).toBe(409);
    });

    it('returns 404 for an unknown id', async () => {
      expect((await req('PATCH', '/admin/categories/nope', { name: 'X' })).statusCode).toBe(404);
      expect((await req('DELETE', '/admin/categories/nope')).statusCode).toBe(404);
    });

    it('validates input', async () => {
      expect((await req('POST', '/admin/categories', { name: '' })).statusCode).toBe(400);
      expect((await req('POST', '/admin/categories', { name: 'A', bogus: 1 })).statusCode).toBe(
        400,
      );
    });
  });

  describe('products', () => {
    it('creates a product with variants and add-ons', async () => {
      const category = await createCategory();
      const res = await req('POST', '/admin/products', {
        categoryId: category.id,
        name: 'Beef Suya',
        description: 'Spicy',
        variants: [
          { name: 'Small', priceKobo: 200000 },
          { name: 'Large', priceKobo: 350000 },
        ],
      });
      expect(res.statusCode).toBe(201);
      const { product } = res.json();
      expect(product).toMatchObject({
        name: 'Beef Suya',
        category: { id: category.id, name: 'Grills' },
        addOns: [],
      });
      expect(product.variants.map((v: { name: string }) => v.name)).toEqual(['Small', 'Large']);
    });

    it.each([
      ['no variants', { variants: [] }],
      ['negative price', { variants: [{ name: 'R', priceKobo: -1 }] }],
      ['fractional kobo', { variants: [{ name: 'R', priceKobo: 10.5 }] }],
      [
        'duplicate variant names',
        {
          variants: [
            { name: 'R', priceKobo: 1 },
            { name: 'r', priceKobo: 2 },
          ],
        },
      ],
      ['bad image URL', { imageUrl: 'javascript:alert(1)' }],
    ])('rejects %s', async (_label, override) => {
      const category = await createCategory();
      const res = await req('POST', '/admin/products', {
        categoryId: category.id,
        name: 'X',
        variants: [{ name: 'Regular', priceKobo: 100 }],
        ...override,
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects an unknown category with 400', async () => {
      const res = await req('POST', '/admin/products', {
        categoryId: 'nope',
        name: 'X',
        variants: [{ name: 'Regular', priceKobo: 100 }],
      });
      expect(res.statusCode).toBe(400);
    });

    it('toggles availability, which hides the product from the public menu', async () => {
      const category = await createCategory();
      const product = await createProduct(category.id);
      const menuNames = async () =>
        (await app.inject({ method: 'GET', url: '/menu' }))
          .json()
          .categories.flatMap((c: { products: { name: string }[] }) =>
            c.products.map((p) => p.name),
          );

      expect(await menuNames()).toEqual(['Beef Suya']);
      await req('PATCH', `/admin/products/${product.id}`, { isAvailable: false });
      expect(await menuNames()).toEqual([]);
      await req('PATCH', `/admin/products/${product.id}`, { isAvailable: true });
      expect(await menuNames()).toEqual(['Beef Suya']);
    });

    it('syncs variants: updates by id, creates new, deletes missing', async () => {
      const category = await createCategory();
      const product = await createProduct(category.id);
      const small = product.variants.find((v) => v.name === 'Small')!;

      const res = await req('PATCH', `/admin/products/${product.id}`, {
        name: 'Suya',
        variants: [
          { id: small.id, name: 'Small', priceKobo: 250000 }, // price change
          { name: 'Jumbo', priceKobo: 600000 }, // new
        ], // "Large" omitted -> deleted
        addOns: [], // remove all add-ons
      });
      expect(res.statusCode).toBe(200);
      const updated = res.json().product;
      expect(updated.name).toBe('Suya');
      expect(updated.variants).toEqual([
        expect.objectContaining({ id: small.id, name: 'Small', priceKobo: 250000 }),
        expect.objectContaining({ name: 'Jumbo', priceKobo: 600000 }),
      ]);
      expect(updated.addOns).toEqual([]);
      expect(await prisma.variant.count()).toBe(2);
    });

    it('rejects a variant id that belongs to another product', async () => {
      const category = await createCategory();
      const a = await createProduct(category.id);
      const b = (
        await req('POST', '/admin/products', {
          categoryId: category.id,
          name: 'Other',
          variants: [{ name: 'Regular', priceKobo: 100 }],
        })
      ).json().product;

      const res = await req('PATCH', `/admin/products/${b.id}`, {
        variants: [{ id: a.variants[0]!.id, name: 'Hijack', priceKobo: 1 }],
      });
      expect(res.statusCode).toBe(400);
      // nothing changed (transaction rolled back)
      expect(await prisma.variant.count({ where: { productId: b.id } })).toBe(1);
    });

    it('lists, filters by category, gets and deletes products', async () => {
      const grills = await createCategory('Grills');
      const drinks = await createCategory('Drinks');
      const suya = await createProduct(grills.id);
      await req('POST', '/admin/products', {
        categoryId: drinks.id,
        name: 'Zobo',
        isAvailable: false,
        variants: [{ name: '50cl', priceKobo: 70000 }],
      });

      expect((await req('GET', '/admin/products')).json().products).toHaveLength(2); // incl. unavailable
      const filtered = await req('GET', `/admin/products?categoryId=${grills.id}`);
      expect(filtered.json().products.map((p: { name: string }) => p.name)).toEqual(['Beef Suya']);

      expect((await req('GET', `/admin/products/${suya.id}`)).json().product.id).toBe(suya.id);
      expect((await req('DELETE', `/admin/products/${suya.id}`)).statusCode).toBe(204);
      expect((await req('GET', `/admin/products/${suya.id}`)).statusCode).toBe(404);
      expect(await prisma.variant.count({ where: { productId: suya.id } })).toBe(0); // cascaded
    });
  });
});
