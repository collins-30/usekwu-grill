import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import type { TokenVerifier, UserResolver } from './auth/types.js';
import { prismaUserResolver } from './auth/user-resolver.js';
import type { Config } from './config.js';
import type { PrismaClient } from './db.js';
import { registerErrorHandler } from './http/errors.js';
import type { MonnifyClient } from './payments/monnify.js';
import { authPlugin } from './plugins/auth.js';
import { addressRoutes } from './routes/addresses.js';
import { adminMenuRoutes } from './routes/admin-menu.js';
import { adminOrderRoutes } from './routes/admin-orders.js';
import { adminPaymentRoutes } from './routes/admin-payments.js';
import { adminZoneRoutes } from './routes/admin-zones.js';
import { deliveryZoneRoutes } from './routes/delivery-zones.js';
import { healthRoutes } from './routes/health.js';
import { adminImageRoutes, imageRoutes } from './routes/images.js';
import { meRoutes } from './routes/me.js';
import { menuRoutes } from './routes/menu.js';
import { monnifyWebhookRoutes } from './routes/monnify-webhook.js';
import { orderRoutes } from './routes/orders.js';
import { paymentRoutes } from './routes/payments.js';

export interface AppDeps {
  config: Config;
  prisma: PrismaClient;
  verifyToken: TokenVerifier;
  /** Defaults to the Prisma-backed resolver; tests may inject a fake. */
  resolveUser?: UserResolver;
  /** Card payments. The server passes the real client; tests pass a fake (no network). */
  monnify?: MonnifyClient;
}

/** Builds the Fastify app. Dependencies are injected so tests can fake Firebase. */
export async function buildApp({
  config,
  prisma,
  verifyToken,
  resolveUser = prismaUserResolver(prisma),
  monnify,
}: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    // Hop count (not `true`) so a client can't fake its IP with its own X-Forwarded-For.
    trustProxy:
      config.TRUST_PROXY_HOPS > 0 ? (_address, hop) => hop < config.TRUST_PROXY_HOPS : false,
    logger: {
      level: config.LOG_LEVEL,
      // Never write tokens or webhook signatures to the logs, even if a header gets logged.
      redact: ['req.headers.authorization', 'req.headers["monnify-signature"]'],
      ...(config.NODE_ENV === 'development' && {
        transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss' } },
      }),
    },
  });

  registerErrorHandler(app);
  await app.register(cors, {
    origin: config.CORS_ORIGINS,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
  });
  await app.register(authPlugin, { verifyToken, resolveUser });

  await app.register(healthRoutes, { prisma });
  await app.register(menuRoutes, { prisma });
  await app.register(imageRoutes, { prisma });
  await app.register(deliveryZoneRoutes, { prisma });
  await app.register(meRoutes, { prisma });
  await app.register(addressRoutes, { prisma });
  await app.register(orderRoutes, { prisma, config });
  await app.register(paymentRoutes, { prisma, config, monnify });
  await app.register(monnifyWebhookRoutes, { prisma, config, monnify });
  await app.register(adminMenuRoutes, { prisma, prefix: '/admin' });
  await app.register(adminImageRoutes, { prisma, config, prefix: '/admin' });
  await app.register(adminZoneRoutes, { prisma, prefix: '/admin' });
  await app.register(adminOrderRoutes, { prisma, prefix: '/admin' });
  await app.register(adminPaymentRoutes, { prisma, monnify, prefix: '/admin' });

  return app;
}
