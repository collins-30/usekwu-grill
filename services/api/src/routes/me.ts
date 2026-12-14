import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { PrismaClient } from '../db.js';
import { notFound, parse } from '../http/errors.js';
import { nigerianPhone } from '../lib/phone.js';
import { currentUser } from '../plugins/auth.js';

const profileSelect = {
  id: true,
  email: true,
  name: true,
  phone: true,
  role: true,
  createdAt: true,
} as const;

// strictObject: unknown keys (e.g. "role", "email") are rejected, not silently ignored
const UpdateProfile = z
  .strictObject({
    name: z.string().trim().min(1).max(100).nullable().optional(),
    phone: nigerianPhone.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'Nothing to update' });

export const meRoutes: FastifyPluginAsync<{ prisma: PrismaClient }> = async (app, { prisma }) => {
  app.addHook('onRequest', app.authenticate);

  app.get('/me', async (request) => {
    const user = await prisma.user.findUnique({
      where: { id: currentUser(request).id },
      select: profileSelect,
    });
    if (!user) throw notFound('User');
    return { user };
  });

  app.patch('/me', async (request) => {
    const data = parse(UpdateProfile, request.body);
    const user = await prisma.user.update({
      where: { id: currentUser(request).id },
      data,
      select: profileSelect,
    });
    return { user };
  });
};
