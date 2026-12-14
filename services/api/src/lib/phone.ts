import { z } from 'zod';

/**
 * Normalises a Nigerian mobile number to E.164 (+234XXXXXXXXXX).
 * Accepts 0803 123 4567, 08031234567, +2348031234567, 2348031234567, 803-123-4567.
 * Returns null if it isn't a valid Nigerian mobile number.
 */
export function normalizeNigerianPhone(input: string): string | null {
  const compact = input.replace(/[\s\-().]/g, '');
  const match = /^(?:\+?234|0)?([789][01]\d{8})$/.exec(compact);
  return match ? `+234${match[1]}` : null;
}

export const nigerianPhone = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizeNigerianPhone(value);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid Nigerian mobile number, e.g. 0803 123 4567',
      });
      return z.NEVER;
    }
    return normalized;
  });
