import { buildApp } from './app.js';
import { firebaseTokenVerifier, initFirebase } from './auth/firebase.js';
import { loadConfig } from './config.js';
import { createPrisma } from './db.js';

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

const app = await buildApp({ config, prisma, verifyToken: firebaseTokenVerifier(firebase) });
app.addHook('onClose', () => prisma.$disconnect());

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
