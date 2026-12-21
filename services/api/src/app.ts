import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import type { TokenVerifier, UserResolver } from './auth/types.js';
import { prismaUserResolver } from './auth/user-resolver.js';
import type { Config } from './config.js';
import type { PrismaClient } from './db.js';
import { registerErrorHandler } from './http/errors.js';
import { authPlugin } from './plugins/auth.js';
import { addressRoutes } from './routes/addresses.js';
import { adminMenuRoutes } from './routes/admin-menu.js';
import { adminOrderRoutes } from './routes/admin-orders.js';
import { adminZoneRoutes } from './routes/admin-zones.js';
import { deliveryZoneRoutes } from './routes/delivery-zones.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';
import { menuRoutes } from './routes/menu.js';
import { orderRoutes } from './routes/orders.js';

export interface AppDeps {
  config: Config;
  prisma: PrismaClient;
  verifyToken: TokenVerifier;
  /** Defaults to the Prisma-backed resolver; tests may inject a fake. */
  resolveUser?: UserResolver;
}

/** Builds the Fastify app. Dependencies are injected so tests can fake Firebase. */
export async function buildApp({
  config,
  prisma,
  verifyToken,
  resolveUser = prismaUserResolver(prisma),
}: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      ...(config.NODE_ENV === 'development' && {
        transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss' } },
      }),
    },
  });

  registerErrorHandler(app);
  await app.register(cors, {
    origin: config.CORS_ORIGINS,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
  });
  await app.register(authPlugin, { verifyToken, resolveUser });

  await app.register(healthRoutes, { prisma });
  await app.register(menuRoutes, { prisma });
  await app.register(deliveryZoneRoutes, { prisma });
  await app.register(meRoutes, { prisma });
  await app.register(addressRoutes, { prisma });
  await app.register(orderRoutes, { prisma });
  await app.register(adminMenuRoutes, { prisma, prefix: '/admin' });
  await app.register(adminZoneRoutes, { prisma, prefix: '/admin' });
  await app.register(adminOrderRoutes, { prisma, prefix: '/admin' });

  return app;
}
