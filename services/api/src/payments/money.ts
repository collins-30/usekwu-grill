/**
 * The ONLY place money is converted for Monnify. We store integer KOBO everywhere;
 * Monnify's API speaks NAIRA (e.g. 1500.50).
 */

/** Kobo -> naira for sending to Monnify: 150050 -> 1500.5 */
export function koboToNaira(kobo: number): number {
  if (!Number.isSafeInteger(kobo) || kobo < 0) {
    throw new RangeError(`Amount must be a whole, non-negative number of kobo (got ${kobo})`);
  }
  return kobo / 100;
}

/**
 * Naira from Monnify -> kobo: 1500.5 -> 150050. Monnify sometimes sends amounts as strings
 * ("1500.50"), so both are accepted. Rounds away floating-point noise (19.99 * 100 = 1998.99...).
 */
export function nairaToKobo(naira: number | string): number {
  const value = typeof naira === 'string' ? Number(naira.trim()) : naira;
  if (typeof naira === 'string' && naira.trim() === '') {
    throw new RangeError('Amount is empty');
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`Not a valid naira amount: ${String(naira)}`);
  }
  return Math.round(value * 100);
}
