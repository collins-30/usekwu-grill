/**
 * Grant a role to a Firebase user (e.g. make the first manager).
 *
 *   npm run set-role -s -w services/api you@example.com MANAGER
 *
 * The user must already exist in Firebase Auth (signed up once). Creates the DB row if needed.
 */
import { getAuth } from 'firebase-admin/auth';
import { initFirebase } from '../src/auth/firebase.js';
import { ROLES, type Role } from '../src/auth/roles.js';
import { loadConfig } from '../src/config.js';
import { createPrisma } from '../src/db.js';

try {
  process.loadEnvFile('.env');
} catch {
  // ignore
}

const [email, roleArg] = process.argv.slice(2);
const role = roleArg?.toUpperCase() as Role | undefined;

if (!email || !role || !ROLES.includes(role)) {
  console.error(`Usage: npm run set-role -s -w services/api <email> <${ROLES.join('|')}>`);
  process.exit(1);
}

const config = loadConfig();
const firebaseUser = await getAuth(initFirebase(config))
  .getUserByEmail(email)
  .catch((err: { code?: string }) => {
    console.error(
      err.code === 'auth/user-not-found'
        ? `No Firebase user with email ${email}. Sign up first.`
        : `Firebase lookup failed: ${String(err)}`,
    );
    process.exit(1);
  });

const prisma = createPrisma(config.DATABASE_URL);
try {
  const user = await prisma.user.upsert({
    where: { firebaseUid: firebaseUser.uid },
    create: { firebaseUid: firebaseUser.uid, email: firebaseUser.email ?? email, role },
    update: { role },
    select: { id: true, email: true, role: true },
  });
  console.log(`OK: ${user.email} is now ${user.role} (user id ${user.id})`);
} finally {
  await prisma.$disconnect();
}
