import type { PrismaClient } from '../db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { HttpError } from '../http/errors.js';

export const ZONE_UNAVAILABLE = 'ZONE_UNAVAILABLE';

/** 422 for an address outside the zones we currently deliver to (acceptance test SHOP-04). */
export const zoneUnavailable = () =>
  new HttpError(
    422,
    "We don't deliver to that area at the moment. Please choose another delivery zone.",
    undefined,
    ZONE_UNAVAILABLE,
  );

/** Loads a delivery zone, failing with 422 ZONE_UNAVAILABLE if it is missing or inactive. */
export async function requireActiveZone(db: PrismaClient | Prisma.TransactionClient, id: string) {
  const zone = await db.deliveryZone.findUnique({
    where: { id },
    select: { id: true, name: true, feeKobo: true, isActive: true },
  });
  if (!zone || !zone.isActive) throw zoneUnavailable();
  return zone;
}
