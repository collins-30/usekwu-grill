import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES, sniffImageType } from '../src/routes/images.js';
import { bearer, buildTestApp, createUser, prisma, resetDb } from './helpers.js';

// Smallest valid headers for each format, padded with zeros (enough to be recognised).
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(100),
]);
const webp = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x10, 0, 0, 0]),
  Buffer.from('WEBP'),
  Buffer.alloc(100),
]);

describe('sniffImageType', () => {
  it('recognises JPEG, PNG and WebP by their first bytes', () => {
    expect(sniffImageType(jpeg)).toBe('image/jpeg');
    expect(sniffImageType(png)).toBe('image/png');
    expect(sniffImageType(webp)).toBe('image/webp');
  });

  it('rejects everything else, including SVG and HTML', () => {
    expect(sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImageType(Buffer.from('<html><script>alert(1)</script>'))).toBeNull();
    expect(sniffImageType(Buffer.from('GIF89a'))).toBeNull();
    expect(sniffImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe('menu photo upload', () => {
  let app: FastifyInstance;

  const upload = (body: Buffer, contentType = 'image/jpeg', uid = 'boss') =>
    app.inject({
      method: 'POST',
      url: '/admin/images',
      headers: { ...bearer(uid), 'content-type': contentType },
      payload: body,
    });

  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    await createUser('boss', 'MANAGER');
    await createUser('chef', 'KITCHEN');
  });

  it('a manager uploads a photo and gets a public link that serves it', async () => {
    const res = await upload(jpeg);
    expect(res.statusCode).toBe(201);
    const { image } = res.json() as {
      image: { id: string; url: string; mimeType: string; sizeBytes: number };
    };
    expect(image.mimeType).toBe('image/jpeg');
    expect(image.sizeBytes).toBe(jpeg.length);
    expect(image.url).toMatch(new RegExp(`^https?://[^/]+/images/${image.id}$`));

    // Anyone can load it: no sign-in needed.
    const get = await app.inject({ method: 'GET', url: `/images/${image.id}` });
    expect(get.statusCode).toBe(200);
    expect(get.headers['content-type']).toBe('image/jpeg');
    expect(get.headers['cache-control']).toContain('immutable');
    expect(get.headers['x-content-type-options']).toBe('nosniff');
    expect(get.rawPayload.equals(jpeg)).toBe(true);
  });

  it('the stored type comes from the file itself, not the header', async () => {
    const res = await upload(png, 'image/jpeg');
    expect(res.statusCode).toBe(201);
    const { image } = res.json() as { image: { id: string; mimeType: string } };
    expect(image.mimeType).toBe('image/png');
    const get = await app.inject({ method: 'GET', url: `/images/${image.id}` });
    expect(get.headers['content-type']).toBe('image/png');
  });

  it('accepts WebP', async () => {
    expect((await upload(webp, 'image/webp')).statusCode).toBe(201);
  });

  it('refuses a file that is not a real photo', async () => {
    const res = await upload(Buffer.from('<svg onload="alert(1)"/>'), 'image/png');
    expect(res.statusCode).toBe(415);
    expect(res.json().message).toBe('Only JPEG, PNG or WebP photos can be uploaded');
    expect(await prisma.image.count()).toBe(0);
  });

  it('refuses other content types', async () => {
    const res = await upload(jpeg, 'image/svg+xml');
    expect(res.statusCode).toBe(415);
    expect(await prisma.image.count()).toBe(0);
  });

  it('refuses an empty upload', async () => {
    const res = await upload(Buffer.alloc(0));
    expect(res.statusCode).toBe(400);
  });

  it('refuses a photo over the size limit', async () => {
    const big = Buffer.concat([jpeg, Buffer.alloc(MAX_IMAGE_BYTES)]);
    const res = await upload(big);
    expect(res.statusCode).toBe(413);
    expect(await prisma.image.count()).toBe(0);
  });

  it('only managers can upload', async () => {
    expect((await upload(jpeg, 'image/jpeg', 'chef')).statusCode).toBe(403);
    const anonymous = await app.inject({
      method: 'POST',
      url: '/admin/images',
      headers: { 'content-type': 'image/jpeg' },
      payload: jpeg,
    });
    expect(anonymous.statusCode).toBe(401);
    expect(await prisma.image.count()).toBe(0);
  });

  it('an unknown or malformed id is a 404 / 400', async () => {
    expect((await app.inject({ method: 'GET', url: '/images/doesnotexist' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/images/..%2Fetc' })).statusCode).toBe(400);
  });

  it('old photos never saved on a product are cleaned up; used ones are kept', async () => {
    const category = await prisma.category.create({ data: { name: 'Grills' } });
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const used = await prisma.image.create({
      data: { mimeType: 'image/jpeg', sizeBytes: 4, data: new Uint8Array(jpeg), createdAt: old },
    });
    const orphan = await prisma.image.create({
      data: { mimeType: 'image/jpeg', sizeBytes: 4, data: new Uint8Array(jpeg), createdAt: old },
    });
    await prisma.product.create({
      data: {
        categoryId: category.id,
        name: 'Suya',
        imageUrl: `https://api.example.com/images/${used.id}`,
        variants: { create: [{ name: 'Regular', priceKobo: 100000 }] },
      },
    });

    // Cleanup runs on the next upload.
    const fresh = (await upload(jpeg)).json().image as { id: string };

    const left = (await prisma.image.findMany({ select: { id: true } })).map((i) => i.id);
    expect(left).toContain(used.id);
    expect(left).toContain(fresh.id);
    expect(left).not.toContain(orphan.id);
  });

  it('a product can be saved with the uploaded link', async () => {
    const category = await prisma.category.create({ data: { name: 'Grills' } });
    const { image } = (await upload(jpeg)).json() as { image: { url: string } };
    const res = await app.inject({
      method: 'POST',
      url: '/admin/products',
      headers: bearer('boss'),
      payload: {
        categoryId: category.id,
        name: 'Suya',
        imageUrl: image.url,
        variants: [{ name: 'Regular', priceKobo: 100000 }],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().product.imageUrl).toBe(image.url);
  });
});
