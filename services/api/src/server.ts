import { buildApp } from './app.js';
import { firebaseTokenVerifier, initFirebase } from './auth/firebase.js';
import { loadConfig } from './config.js';
import { createPrisma } from './db.js';
import { createMonnifyClient, monnifySettingsFrom } from './payments/monnify.js';
import { startReconciler } from './payments/reconciler.js';

// Load services/api/.env when present (local dev). In Docker/hosting, real env vars are used.
// Existing environment variables are not overridden.
try {
  process.loadEnvFile('.env');
} catch {
  // no .env file: fine
}

const config = loadConfig();
const firebase = initFirebase(config);
const prisma = createPrisma(config.DATABASE_URL);
const monnify = createMonnifyClient(monnifySettingsFrom(config));

const app = await buildApp({
  config,
  prisma,
  verifyToken: firebaseTokenVerifier(firebase),
  monnify,
});
let stopReconciler: (() => Promise<void>) | undefined;
app.addHook('onClose', async () => {
  await stopReconciler?.();
  await prisma.$disconnect();
});

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: config.HOST, port: config.PORT });
  // Follows up card payments whose webhook never came and cancels unpaid orders.
  stopReconciler = startReconciler(
    { prisma, monnify, log: app.log, config },
    config.PAYMENT_CHECK_INTERVAL_SECONDS * 1000,
  );
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
