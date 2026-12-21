import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { PrismaClient } from '../db.js';
import { HttpError, parse } from '../http/errors.js';
import { requireRole } from '../plugins/auth.js';

const ZoneBody = z.strictObject({
  name: z.string().trim().min(1).max(100),
  feeKobo: z.number().int().min(0).max(10_000_000), // up to ₦100,000
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
});
const ZonePatch = ZoneBody.partial().refine((b) => Object.keys(b).length > 0, {
  message: 'Nothing to update',
});
const IdParams = z.object({ id: z.string().min(1) });

/** How many orders and saved addresses use a zone. A zone in use is deactivated, never deleted. */
async function zoneUsage(prisma: PrismaClient, deliveryZoneId: string) {
  const [orderCount, addressCount] = await Promise.all([
    prisma.order.count({ where: { deliveryZoneId } }),
    prisma.address.count({ where: { deliveryZoneId } }),
  ]);
  return { orderCount, addressCount };
}

/** Manager-only delivery zone management. Registered under the /admin prefix. */
export const adminZoneRoutes: FastifyPluginAsync<{ prisma: PrismaClient }> = async (
  app,
  { prisma },
) => {
  app.addHook('onRequest', app.authenticate);
  app.addHook('onRequest', requireRole('MANAGER'));

  app.get('/delivery-zones', async () => {
    const zones = await prisma.deliveryZone.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { orders: true, addresses: true } } },
    });
    return {
      zones: zones.map(({ _count, ...zone }) => ({
        ...zone,
        orderCount: _count.orders,
        addressCount: _count.addresses,
      })),
    };
  });

  app.post('/delivery-zones', async (request, reply) => {
    const data = parse(ZoneBody, request.body);
    const zone = await prisma.deliveryZone.create({ data });
    return reply.code(201).send({ zone });
  });

  app.patch('/delivery-zones/:id', async (request) => {
    const { id } = parse(IdParams, request.params);
    const data = parse(ZonePatch, request.body);
    const zone = await prisma.deliveryZone.update({ where: { id }, data });
    return { zone };
  });

  app.delete('/delivery-zones/:id', async (request, reply) => {
    const { id } = parse(IdParams, request.params);
    const { orderCount, addressCount } = await zoneUsage(prisma, id);
    if (orderCount > 0 || addressCount > 0) {
      throw new HttpError(
        409,
        `This zone is used by ${orderCount} order(s) and ${addressCount} saved address(es). Deactivate it instead of deleting it.`,
      );
    }
    await prisma.deliveryZone.delete({ where: { id } });
    return reply.code(204).send();
  });
};
