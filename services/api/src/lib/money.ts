/** Convert whole naira to kobo: naira(1500) === 150000. */
export const naira = (amount: number): number => Math.round(amount * 100);
