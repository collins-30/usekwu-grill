import type { FastifyPluginAsync } from 'fastify';
import type { PrismaClient } from '../db.js';

/**
 * Public menu: categories > products > variants / add-ons, available items only.
 * A product is shown only if it has at least one available variant (something to buy);
 * a category is shown only if it has at least one visible product.
 */
export const menuRoutes: FastifyPluginAsync<{ prisma: PrismaClient }> = async (app, { prisma }) => {
  app.get('/menu', async () => {
    const categories = await prisma.category.findMany({
      where: { isAvailable: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        description: true,
        products: {
          where: { isAvailable: true, variants: { some: { isAvailable: true } } },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: {
            id: true,
            name: true,
            description: true,
            imageUrl: true,
            variants: {
              where: { isAvailable: true },
              orderBy: [{ sortOrder: 'asc' }, { priceKobo: 'asc' }],
              select: { id: true, name: true, priceKobo: true },
            },
            addOns: {
              where: { isAvailable: true },
              orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
              select: { id: true, name: true, priceKobo: true },
            },
          },
        },
      },
    });

    return { categories: categories.filter((category) => category.products.length > 0) };
  });
};
