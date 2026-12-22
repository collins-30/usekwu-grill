import { describe, expect, it } from 'vitest';
import { maskSecret, redactSecrets } from '../src/lib/secrets.js';

describe('maskSecret', () => {
  it('keeps only the last 4 characters', () => {
    expect(maskSecret('MK_TEST_ABCD1234')).toBe('************1234');
  });

  it('hides short values completely and handles missing ones', () => {
    expect(maskSecret('abc12345')).toBe('********');
    expect(maskSecret('')).toBe('(not set)');
    expect(maskSecret(undefined)).toBe('(not set)');
  });
});

describe('redactSecrets', () => {
  it('replaces every occurrence of each secret', () => {
    const text = 'key=MK_TEST_ABCD1234 again MK_TEST_ABCD1234 secret=S3CR3TVALUE99';
    const result = redactSecrets(text, ['MK_TEST_ABCD1234', 'S3CR3TVALUE99', undefined]);
    expect(result).not.toContain('MK_TEST_ABCD1234');
    expect(result).not.toContain('S3CR3TVALUE99');
    expect(result).toContain('************1234');
  });
});
