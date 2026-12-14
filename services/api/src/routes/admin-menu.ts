import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { PrismaClient } from '../db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { HttpError, notFound, parse } from '../http/errors.js';
import { requireRole } from '../plugins/auth.js';

// ───────────────────────────── Validation ─────────────────────────────

const name = z.string().trim().min(1).max(100);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();
const priceKobo = z.number().int().min(0).max(100_000_000); // up to ₦1,000,000
const sortOrder = z.number().int().min(0).max(10_000);
const IdParams = z.object({ id: z.string().min(1) });

const uniqueNames = (items: { name: string }[]) =>
  new Set(items.map((item) => item.name.toLowerCase())).size === items.length;

const CategoryBody = z.strictObject({
  name,
  description: optionalText(500),
  sortOrder: sortOrder.optional(),
  isAvailable: z.boolean().optional(),
});
const CategoryPatch = CategoryBody.partial().refine((b) => Object.keys(b).length > 0, {
  message: 'Nothing to update',
});

const OptionInput = z.strictObject({
  /** Present = update that existing variant/add-on; absent = create a new one */
  id: z.string().min(1).optional(),
  name,
  priceKobo,
  sortOrder: sortOrder.optional(),
  isAvailable: z.boolean().optional(),
});
const NewOption = OptionInput.omit({ id: true });

const VARIANT_MIN = 'A product needs at least one variant (e.g. "Regular")';
const variantList = <T extends z.ZodType<{ name: string }>>(item: T) =>
  z.array(item).min(1, VARIANT_MIN).max(20).refine(uniqueNames, 'Variant names must be unique');
const addOnList = <T extends z.ZodType<{ name: string }>>(item: T) =>
  z.array(item).max(30).refine(uniqueNames, 'Add-on names must be unique');

const categoryId = z.string().min(1);
const description = optionalText(1000);
const imageUrl = z
  .url({ protocol: /^https?$/ })
  .nullable()
  .optional();

const ProductCreate = z.strictObject({
  categoryId,
  name,
  description,
  imageUrl,
  sortOrder: sortOrder.optional(),
  isAvailable: z.boolean().optional(),
  variants: variantList(NewOption),
  addOns: addOnList(NewOption).optional(),
});

/**
 * PATCH semantics for `variants` / `addOns`: when sent, the list REPLACES the current one.
 * Items with an `id` are updated, items without are created, and missing ones are deleted.
 */
const ProductPatch = z
  .strictObject({
    categoryId: categoryId.optional(),
    name: name.optional(),
    description,
    imageUrl,
    sortOrder: sortOrder.optional(),
    isAvailable: z.boolean().optional(),
    variants: variantList(OptionInput).optional(),
    addOns: addOnList(OptionInput).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

const ProductListQuery = z.object({ categoryId: z.string().min(1).optional() });

// ───────────────────────────── Helpers ─────────────────────────────

const productInclude = {
  category: { select: { id: true, name: true } },
  variants: { orderBy: [{ sortOrder: 'asc' }, { priceKobo: 'asc' }] },
  addOns: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
} satisfies Prisma.ProductInclude;

type OptionInputT = z.output<typeof OptionInput>;

async function assertCategoryExists(db: Prisma.TransactionClient | PrismaClient, id: string) {
  const category = await db.category.findUnique({ where: { id }, select: { id: true } });
  if (!category) throw new HttpError(400, 'Category does not exist');
}

function checkIds(kind: string, items: OptionInputT[], existing: { id: string }[]) {
  const known = new Set(existing.map((e) => e.id));
  const unknown = items.filter((i) => i.id && !known.has(i.id)).map((i) => i.id);
  if (unknown.length) {
    throw new HttpError(400, `${kind} id(s) not found on this product: ${unknown.join(', ')}`);
  }
  return items.flatMap((i) => (i.id ? [i.id] : []));
}

async function syncVariants(
  tx: Prisma.TransactionClient,
  productId: string,
  items: OptionInputT[],
) {
  const existing = await tx.variant.findMany({ where: { productId }, select: { id: true } });
  const keep = checkIds('Variant', items, existing);
  await tx.variant.deleteMany({ where: { productId, id: { notIn: keep } } });
  for (const { id, ...data } of items) {
    if (id) await tx.variant.update({ where: { id }, data });
    else await tx.variant.create({ data: { ...data, productId } });
  }
}

async function syncAddOns(tx: Prisma.TransactionClient, productId: string, items: OptionInputT[]) {
  const existing = await tx.addOn.findMany({ where: { productId }, select: { id: true } });
  const keep = checkIds('Add-on', items, existing);
  await tx.addOn.deleteMany({ where: { productId, id: { notIn: keep } } });
  for (const { id, ...data } of items) {
    if (id) await tx.addOn.update({ where: { id }, data });
    else await tx.addOn.create({ data: { ...data, productId } });
  }
}

// ───────────────────────────── Routes ─────────────────────────────

/** Manager-only menu management. Registered under the /admin prefix. */
export const adminMenuRoutes: FastifyPluginAsync<{ prisma: PrismaClient }> = async (
  app,
  { prisma },
) => {
  app.addHook('onRequest', app.authenticate);
  app.addHook('onRequest', requireRole('MANAGER'));

  // ── Categories ──

  app.get('/categories', async () => {
    const categories = await prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: true } } },
    });
    return {
      categories: categories.map(({ _count, ...category }) => ({
        ...category,
        productCount: _count.products,
      })),
    };
  });

  app.post('/categories', async (request, reply) => {
    const data = parse(CategoryBody, request.body);
    const category = await prisma.category.create({ data });
    return reply.code(201).send({ category });
  });

  app.patch('/categories/:id', async (request) => {
    const { id } = parse(IdParams, request.params);
    const data = parse(CategoryPatch, request.body);
    const category = await prisma.category.update({ where: { id }, data });
    return { category };
  });

  app.delete('/categories/:id', async (request, reply) => {
    const { id } = parse(IdParams, request.params);
    const productCount = await prisma.product.count({ where: { categoryId: id } });
    if (productCount > 0) {
      throw new HttpError(
        409,
        `This category still has ${productCount} product(s). Move or delete them first.`,
      );
    }
    await prisma.category.delete({ where: { id } });
    return reply.code(204).send();
  });

  // ── Products ──

  app.get('/products', async (request) => {
    const { categoryId } = parse(ProductListQuery, request.query);
    const products = await prisma.product.findMany({
      where: categoryId ? { categoryId } : undefined,
      orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }],
      include: productInclude,
    });
    return { products };
  });

  app.get('/products/:id', async (request) => {
    const { id } = parse(IdParams, request.params);
    const product = await prisma.product.findUnique({ where: { id }, include: productInclude });
    if (!product) throw notFound('Product');
    return { product };
  });

  app.post('/products', async (request, reply) => {
    const { variants, addOns = [], ...fields } = parse(ProductCreate, request.body);
    await assertCategoryExists(prisma, fields.categoryId);
    const product = await prisma.product.create({
      data: {
        ...fields,
        variants: { create: variants },
        addOns: { create: addOns },
      },
      include: productInclude,
    });
    return reply.code(201).send({ product });
  });

  app.patch('/products/:id', async (request) => {
    const { id } = parse(IdParams, request.params);
    const { variants, addOns, ...fields } = parse(ProductPatch, request.body);

    const product = await prisma.$transaction(async (tx) => {
      const exists = await tx.product.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw notFound('Product');
      if (fields.categoryId) await assertCategoryExists(tx, fields.categoryId);

      if (Object.keys(fields).length > 0) await tx.product.update({ where: { id }, data: fields });
      if (variants) await syncVariants(tx, id, variants);
      if (addOns) await syncAddOns(tx, id, addOns);

      return tx.product.findUniqueOrThrow({ where: { id }, include: productInclude });
    });
    return { product };
  });

  app.delete('/products/:id', async (request, reply) => {
    const { id } = parse(IdParams, request.params);
    // Variants/add-ons cascade; past order items keep their snapshot (product link set to null)
    await prisma.product.delete({ where: { id } });
    return reply.code(204).send();
  });
};
