import { defineConfig } from 'prisma/config';

// Prisma 7 no longer reads .env by itself. Real env vars win over the file.
try {
  process.loadEnvFile('.env');
} catch {
  // no .env (CI / Docker): fine
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Optional here so `prisma generate` works without a database (Docker build, CI).
    url: process.env['DATABASE_URL'],
  },
});
