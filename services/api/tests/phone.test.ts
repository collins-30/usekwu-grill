import { describe, expect, it } from 'vitest';
import { normalizeNigerianPhone } from '../src/lib/phone.js';

describe('normalizeNigerianPhone', () => {
  it.each([
    ['08031234567', '+2348031234567'],
    ['0803 123 4567', '+2348031234567'],
    ['+234 803 123 4567', '+2348031234567'],
    ['2348031234567', '+2348031234567'],
    ['803-123-4567', '+2348031234567'],
    ['07012345678', '+2347012345678'],
    ['09151234567', '+2349151234567'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeNigerianPhone(input)).toBe(expected);
  });

  it.each(['', '12345', '0803123456', '080312345678', '06031234567', '+1 415 555 0100', 'abc'])(
    'rejects %j',
    (input) => {
      expect(normalizeNigerianPhone(input)).toBeNull();
    },
  );
});
