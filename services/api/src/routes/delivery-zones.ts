import type { FastifyPluginAsync } from 'fastify';
import type { PrismaClient } from '../db.js';

/**
 * Public list of delivery zones customers can choose from (Port Harcourt areas).
 * Only active zones; fees are set by the owner in the admin dashboard.
 */
export const deliveryZoneRoutes: FastifyPluginAsync<{ prisma: PrismaClient }> = async (
  app,
  { prisma },
) => {
  app.get('/delivery-zones', async () => {
    const zones = await prisma.deliveryZone.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, feeKobo: true },
    });
    return { zones };
  });
};
