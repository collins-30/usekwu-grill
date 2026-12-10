import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL } from './tests/test-db.js';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    setupFiles: ['tests/setup.ts'],
    // Test files share one database, so run them one at a time
    fileParallelism: false,
    env: { DATABASE_URL: TEST_DATABASE_URL },
  },
});
