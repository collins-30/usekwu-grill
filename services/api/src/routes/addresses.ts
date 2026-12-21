import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { PrismaClient } from '../db.js';
import type { Prisma } from '../generated/prisma/client.js';
import { HttpError, notFound, parse } from '../http/errors.js';
import { requireActiveZone } from '../lib/delivery-zones.js';
import { currentUser } from '../plugins/auth.js';

export const MAX_ADDRESSES = 20;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

const AddressBody = z.strictObject({
  label: z.string().trim().min(1).max(40),
  addressLine: z.string().trim().min(3).max(300),
  landmark: optionalText(200),
  deliveryZoneId: z.string().min(1),
  isDefault: z.boolean().optional(),
});
// Defaults change through POST /me/addresses/:id/default, so PATCH leaves it out.
const AddressPatch = AddressBody.omit({ isDefault: true })
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });
const IdParams = z.object({ id: z.string().min(1) });

export const addressSelect = {
  id: true,
  label: true,
  addressLine: true,
  landmark: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
  // isActive lets the app flag a saved address whose area is no longer served
  deliveryZone: { select: { id: true, name: true, feeKobo: true, isActive: true } },
} satisfies Prisma.AddressSelect;

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Loads one of the user's own addresses. Someone else's address is reported as "not found"
 * (never 403), so nothing reveals that it exists (acceptance test AUTH-03).
 */
async function findOwnAddress(db: Db, userId: string, id: string) {
  const address = await db.address.findFirst({ where: { id, userId }, select: { id: true } });
  if (!address) throw notFound('Address');
  return address;
}

async function makeDefault(tx: Prisma.TransactionClient, userId: string, id: string) {
  await tx.address.updateMany({
    where: { userId, isDefault: true, NOT: { id } },
    data: { isDefault: false },
  });
  await tx.address.update({ where: { id }, data: { isDefault: true } });
}

/** A customer's own saved delivery addresses: /me/addresses. */
export const addressRoutes: FastifyPluginAsync<{ prisma: PrismaClient }> = async (
  app,
  { prisma },
) => {
  app.addHook('onRequest', app.authenticate);

  app.get('/me/addresses', async (request) => {
    const addresses = await prisma.address.findMany({
      where: { userId: currentUser(request).id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: addressSelect,
    });
    return { addresses };
  });

  app.get('/me/addresses/:id', async (request) => {
    const { id } = parse(IdParams, request.params);
    const address = await prisma.address.findFirst({
      where: { id, userId: currentUser(request).id },
      select: addressSelect,
    });
    if (!address) throw notFound('Address');
    return { address };
  });

  app.post('/me/addresses', async (request, reply) => {
    const userId = currentUser(request).id;
    const { isDefault, ...data } = parse(AddressBody, request.body);
    await requireActiveZone(prisma, data.deliveryZoneId);

    const address = await prisma.$transaction(async (tx) => {
      const count = await tx.address.count({ where: { userId } });
      if (count >= MAX_ADDRESSES) {
        throw new HttpError(409, `You can save up to ${MAX_ADDRESSES} addresses.`);
      }
      const created = await tx.address.create({ data: { ...data, userId }, select: { id: true } });
      // The first address is always the default.
      if (isDefault || count === 0) await makeDefault(tx, userId, created.id);
      return tx.address.findUniqueOrThrow({ where: { id: created.id }, select: addressSelect });
    });
    return reply.code(201).send({ address });
  });

  app.patch('/me/addresses/:id', async (request) => {
    const userId = currentUser(request).id;
    const { id } = parse(IdParams, request.params);
    const data = parse(AddressPatch, request.body);
    await findOwnAddress(prisma, userId, id);
    // Only a newly chosen zone must be active; editing the label of an address whose
    // zone was later switched off is still allowed.
    if (data.deliveryZoneId) await requireActiveZone(prisma, data.deliveryZoneId);

    const address = await prisma.address.update({ where: { id }, data, select: addressSelect });
    return { address };
  });

  app.post('/me/addresses/:id/default', async (request) => {
    const userId = currentUser(request).id;
    const { id } = parse(IdParams, request.params);
    const address = await prisma.$transaction(async (tx) => {
      await findOwnAddress(tx, userId, id);
      await makeDefault(tx, userId, id);
      return tx.address.findUniqueOrThrow({ where: { id }, select: addressSelect });
    });
    return { address };
  });

  app.delete('/me/addresses/:id', async (request, reply) => {
    const userId = currentUser(request).id;
    const { id } = parse(IdParams, request.params);
    await prisma.$transaction(async (tx) => {
      await findOwnAddress(tx, userId, id);
      const deleted = await tx.address.delete({ where: { id }, select: { isDefault: true } });
      if (!deleted.isDefault) return;
      // Deleting the default makes the newest remaining address the default.
      const next = await tx.address.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (next) await makeDefault(tx, userId, next.id);
    });
    return reply.code(204).send();
  });
};
