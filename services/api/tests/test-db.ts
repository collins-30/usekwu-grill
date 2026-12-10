/**
 * Tests run against a separate database (never your dev data). Default: `usekwu_test` on the
 * Docker Postgres. Override with TEST_DATABASE_URL.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://usekwu:usekwu@localhost:5433/usekwu_test';
