import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.js';
import type { PrismaClient } from '../db.js';
import { HttpError, notFound, parse } from '../http/errors.js';
import { requireRole } from '../plugins/auth.js';

/**
 * Menu photos, stored in the database.
 *
 * The admin shrinks a photo in the browser before uploading (to about 1600px, a few hundred KB),
 * so this limit is only a safety net.
 */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

/** Photos uploaded but never saved on a product are deleted after this long. */
const ORPHAN_AFTER_HOURS = 24;

const IdParams = z.object({ id: z.string().regex(/^[a-z0-9]{1,40}$/i, 'Invalid image id') });

/**
 * What the file really is, from its first bytes. The Content-Type header is not trusted: only
 * real JPEG, PNG and WebP files are stored (never SVG or HTML, which could run scripts).
 */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
  const starts = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  // "RIFF" <size> "WEBP"
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}

/** The public address of an image, e.g. https://api.example.com/images/abc123. */
function imageUrl(config: Config, request: FastifyRequest, id: string) {
  const base = config.PUBLIC_API_URL ?? `${request.protocol}://${request.host}`;
  return `${base}/images/${id}`;
}

/** Public: anyone can load a menu photo (the customer app shows them without signing in). */
export const imageRoutes: FastifyPluginAsync<{ prisma: PrismaClient }> = async (
  app,
  { prisma },
) => {
  app.get('/images/:id', async (request, reply) => {
    const { id } = parse(IdParams, request.params);
    const image = await prisma.image.findUnique({
      where: { id },
      select: { mimeType: true, data: true },
    });
    if (!image) throw notFound('Image');

    return reply
      .header('Content-Type', image.mimeType)
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Cross-Origin-Resource-Policy', 'cross-origin')
      .send(Buffer.from(image.data));
  });
};

/** Manager-only upload. Registered under the /admin prefix. */
export const adminImageRoutes: FastifyPluginAsync<{
  prisma: PrismaClient;
  config: Config;
}> = async (app, { prisma, config }) => {
  app.addHook('onRequest', app.authenticate);
  app.addHook('onRequest', requireRole('MANAGER'));

  // The photo is sent as the raw request body (Content-Type: image/jpeg, image/png or
  // image/webp). Only routes in this plugin accept these types.
  app.addContentTypeParser(
    [...IMAGE_TYPES],
    { parseAs: 'buffer', bodyLimit: MAX_IMAGE_BYTES },
    (_request, body, done) => done(null, body),
  );

  app.post('/images', async (request, reply) => {
    const bytes = request.body;
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
      throw new HttpError(400, 'Choose a photo to upload');
    }
    const mimeType = sniffImageType(bytes);
    if (!mimeType) {
      throw new HttpError(415, 'Only JPEG, PNG or WebP photos can be uploaded');
    }

    const image = await prisma.image.create({
      data: { mimeType, sizeBytes: bytes.length, data: new Uint8Array(bytes) },
      select: { id: true, mimeType: true, sizeBytes: true },
    });

    // Tidy up photos that were uploaded but never saved on a product (e.g. the form was
    // cancelled). Best effort: a failure here must not fail the upload.
    try {
      await prisma.$executeRaw`
        DELETE FROM "Image" AS i
        WHERE i."createdAt" < now() - make_interval(hours => ${ORPHAN_AFTER_HOURS})
          AND NOT EXISTS (
            SELECT 1 FROM "Product" AS p WHERE p."imageUrl" LIKE '%/images/' || i."id"
          )`;
    } catch (err) {
      request.log.warn({ err }, 'images: orphan cleanup failed');
    }

    return reply.code(201).send({
      image: { ...image, url: imageUrl(config, request, image.id) },
    });
  });
};
