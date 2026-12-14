const ngn = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** 150000 -> "₦1,500" */
export const formatNaira = (kobo: number) => ngn.format(kobo / 100);

/** Kobo -> plain naira string for an input field: 150050 -> "1500.5" */
export const koboToInput = (kobo: number) => String(kobo / 100);

/**
 * Parses a naira amount typed by a person ("1,500", "₦1500.50", " 800 ") into kobo.
 * Returns null if it isn't a valid non-negative amount with at most 2 decimals.
 */
export function parseNairaToKobo(input: string): number | null {
  const cleaned = input.replace(/[₦,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}
