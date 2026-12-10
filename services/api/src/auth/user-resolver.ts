import { isUniqueViolation, type PrismaClient } from '../db.js';
import type { AuthUser, UserResolver } from './types.js';

const authUserSelect = { id: true, firebaseUid: true, email: true, role: true } as const;

/**
 * Resolves a verified Firebase identity to our User row:
 * - first request ever: creates the user as CUSTOMER
 * - later requests: returns the stored user (role always read fresh from the DB)
 * - keeps the email in sync if it changed in Firebase
 */
export function prismaUserResolver(prisma: PrismaClient): UserResolver {
  return async ({ uid, email }): Promise<AuthUser> => {
    const existing = await prisma.user.findUnique({
      where: { firebaseUid: uid },
      select: authUserSelect,
    });

    if (existing) {
      if (email && existing.email !== email) {
        return prisma.user.update({
          where: { id: existing.id },
          data: { email },
          select: authUserSelect,
        });
      }
      return existing;
    }

    try {
      return await prisma.user.create({
        data: { firebaseUid: uid, email },
        select: authUserSelect,
      });
    } catch (err) {
      // Two first requests raced; the other one created the row.
      if (isUniqueViolation(err)) {
        const created = await prisma.user.findUnique({
          where: { firebaseUid: uid },
          select: authUserSelect,
        });
        if (created) return created;
      }
      throw err;
    }
  };
}
