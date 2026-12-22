import { buildApp } from '../src/app.js';
import type { Role } from '../src/auth/roles.js';
import type { TokenVerifier, UserResolver } from '../src/auth/types.js';
import { loadConfig } from '../src/config.js';
import { createPrisma } from '../src/db.js';
import type { MonnifyClient } from '../src/payments/monnify.js';
import { FakeMonnify } from './fakes/monnify.js';

const databaseUrl = process.env.DATABASE_URL ?? '';
if (!new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error('Tests must use a *_test database');
}

export const prisma = createPrisma(databaseUrl);

export const testConfig = loadConfig({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: databaseUrl,
  FIREBASE_PROJECT_ID: 'test-project',
  GOOGLE_APPLICATION_CREDENTIALS: '/dev/null',
});

/** Empties every table (keeps the schema). Call in beforeEach for DB-backed tests. */
export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

/** Fake verifier: the token "valid:<uid>" is accepted, anything else is rejected. */
export const fakeVerifyToken: TokenVerifier = async (token) => {
  if (!token.startsWith('valid:')) throw new Error('invalid token');
  const uid = token.slice('valid:'.length);
  return { uid, email: `${uid}@example.com`, emailVerified: true };
};

/** In-memory resolver: role comes from the map, unknown users are customers. */
export function fakeResolveUser(roles: Record<string, Role> = {}): UserResolver {
  return async (identity) => ({
    id: `user-${identity.uid}`,
    firebaseUid: identity.uid,
    email: identity.email,
    role: roles[identity.uid] ?? 'CUSTOMER',
  });
}

interface TestAppOptions {
  /** Use the fake in-memory resolver with these roles. Omit to use the real DB resolver. */
  roles?: Record<string, Role>;
  verifyToken?: TokenVerifier;
  /** Fake Monnify (default: a fresh FakeMonnify). Pass your own to control what it reports. */
  monnify?: MonnifyClient;
}

export function buildTestApp({
  roles,
  verifyToken = fakeVerifyToken,
  monnify = new FakeMonnify(),
}: TestAppOptions = {}) {
  return buildApp({
    config: testConfig,
    prisma,
    verifyToken,
    resolveUser: roles ? fakeResolveUser(roles) : undefined,
    monnify,
  });
}

export const bearer = (uid: string) => ({ authorization: `Bearer valid:${uid}` });

/** Insert a user directly (e.g. a manager) so their first request already has that role. */
export function createUser(uid: string, role: Role = 'CUSTOMER') {
  return prisma.user.create({ data: { firebaseUid: uid, email: `${uid}@example.com`, role } });
}
