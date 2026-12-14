import type { FastifyPluginAsync } from 'fastify';
import type { PrismaClient } from '../db.js';

export const healthRoutes: FastifyPluginAsync<{ prisma: PrismaClient }> = async (
  app,
  { prisma },
) => {
  app.get('/', async () => ({ name: 'Usekwu Grill API', health: '/health' }));

  app.get('/health', async (request, reply) => {
    let database: 'ok' | 'unavailable' = 'ok';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (err) {
      request.log.error({ err }, 'health: database check failed');
      database = 'unavailable';
    }

    reply.code(database === 'ok' ? 200 : 503);
    return {
      status: database === 'ok' ? 'ok' : 'degraded',
      database,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  });
};
