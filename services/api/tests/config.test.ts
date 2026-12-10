import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  FIREBASE_PROJECT_ID: 'p',
  GOOGLE_APPLICATION_CREDENTIALS: '/path/sa.json',
};

describe('loadConfig', () => {
  it('applies defaults and parses CORS origins', () => {
    const config = loadConfig({ ...base, CORS_ORIGINS: 'http://a.test, http://b.test' });
    expect(config.PORT).toBe(3000);
    expect(config.NODE_ENV).toBe('development');
    expect(config.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
  });

  it('accepts inline Firebase credentials instead of a file', () => {
    expect(() =>
      loadConfig({
        ...base,
        GOOGLE_APPLICATION_CREDENTIALS: undefined,
        FIREBASE_CLIENT_EMAIL: 'sa@p.iam.gserviceaccount.com',
        FIREBASE_PRIVATE_KEY: 'key',
      }),
    ).not.toThrow();
  });

  it('rejects missing Firebase credentials (empty strings count as missing)', () => {
    expect(() => loadConfig({ ...base, GOOGLE_APPLICATION_CREDENTIALS: '' })).toThrow(
      /GOOGLE_APPLICATION_CREDENTIALS/,
    );
  });

  it('rejects an invalid PORT', () => {
    expect(() => loadConfig({ ...base, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('requires a postgres DATABASE_URL', () => {
    expect(() => loadConfig({ ...base, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ ...base, DATABASE_URL: 'mysql://x' })).toThrow(/DATABASE_URL/);
  });
});
