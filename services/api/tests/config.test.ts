import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const monnify = {
  MONNIFY_BASE_URL: 'https://sandbox.monnify.com/',
  MONNIFY_API_KEY: 'MK_TEST_ABCDEFGH',
  MONNIFY_SECRET_KEY: 'SECRET1234567890',
  MONNIFY_CONTRACT_CODE: '1234567890',
};

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  FIREBASE_PROJECT_ID: 'p',
  GOOGLE_APPLICATION_CREDENTIALS: '/path/sa.json',
  ...monnify,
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

describe('loadConfig: payments', () => {
  it('payment defaults: 30 min card, 120 min transfer, no proxy, no IP allow-list', () => {
    const config = loadConfig(base);
    expect(config.PAYMENT_WINDOW_MINUTES).toBe(30);
    expect(config.TRANSFER_WINDOW_MINUTES).toBe(120);
    expect(config.TRUST_PROXY_HOPS).toBe(0);
    expect(config.MONNIFY_WEBHOOK_IPS).toEqual([]);
    expect(config.MONNIFY_BASE_URL).toBe('https://sandbox.monnify.com'); // trailing slash removed
  });

  it('parses the webhook IP list and windows', () => {
    const config = loadConfig({
      ...base,
      MONNIFY_WEBHOOK_IPS: ' 35.242.133.146 , 10.0.0.1,',
      PAYMENT_WINDOW_MINUTES: '45',
      TRANSFER_WINDOW_MINUTES: '180',
      TRUST_PROXY_HOPS: '1',
    });
    expect(config.MONNIFY_WEBHOOK_IPS).toEqual(['35.242.133.146', '10.0.0.1']);
    expect(config.PAYMENT_WINDOW_MINUTES).toBe(45);
    expect(config.TRANSFER_WINDOW_MINUTES).toBe(180);
    expect(config.TRUST_PROXY_HOPS).toBe(1);
  });

  it('requires every Monnify setting outside tests', () => {
    for (const key of Object.keys(monnify)) {
      expect(() => loadConfig({ ...base, [key]: '' })).toThrow(new RegExp(key));
      expect(() => loadConfig({ ...base, NODE_ENV: 'production', [key]: undefined })).toThrow(
        new RegExp(key),
      );
    }
  });

  it('does not need Monnify settings in tests (a fake client is used)', () => {
    const rest = { ...base, MONNIFY_API_KEY: undefined, MONNIFY_SECRET_KEY: undefined };
    expect(() => loadConfig({ ...rest, NODE_ENV: 'test' })).not.toThrow();
  });

  it('production needs an https PUBLIC_API_URL and https Monnify', () => {
    const prod = { ...base, NODE_ENV: 'production' };
    expect(() => loadConfig(prod)).toThrow(/PUBLIC_API_URL/);
    expect(() => loadConfig({ ...prod, PUBLIC_API_URL: 'http://api.test' })).toThrow(
      /PUBLIC_API_URL/,
    );
    expect(() =>
      loadConfig({
        ...prod,
        PUBLIC_API_URL: 'https://api.test',
        MONNIFY_BASE_URL: 'http://sandbox.monnify.com',
      }),
    ).toThrow(/MONNIFY_BASE_URL/);
    expect(loadConfig({ ...prod, PUBLIC_API_URL: 'https://api.test/' }).PUBLIC_API_URL).toBe(
      'https://api.test',
    );
  });

  it('rejects nonsense windows', () => {
    expect(() => loadConfig({ ...base, PAYMENT_WINDOW_MINUTES: '0' })).toThrow(
      /PAYMENT_WINDOW_MINUTES/,
    );
    expect(() => loadConfig({ ...base, TRANSFER_WINDOW_MINUTES: 'abc' })).toThrow(
      /TRANSFER_WINDOW_MINUTES/,
    );
  });

  it('never prints secret values in configuration errors', () => {
    let message = '';
    try {
      loadConfig({ ...base, MONNIFY_BASE_URL: 'not a url', PORT: 'abc' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/MONNIFY_BASE_URL/);
    expect(message).not.toContain(monnify.MONNIFY_SECRET_KEY);
    expect(message).not.toContain(monnify.MONNIFY_API_KEY);
  });
});
