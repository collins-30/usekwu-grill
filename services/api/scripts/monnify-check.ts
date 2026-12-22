/**
 * Sandbox check for the Monnify client: confirms the real API's field names match what the
 * code expects. Prints field NAMES and a few safe values only (never keys, tokens or card data).
 *
 *   npm run monnify:check -w services/api                 # start a ₦100 test payment
 *   npm run monnify:check -w services/api -- CHECK-...    # status of that payment (after paying)
 */
import { loadConfig } from '../src/config.js';
import { checkPaid, createMonnifyClient, monnifySettingsFrom } from '../src/payments/monnify.js';

try {
  process.loadEnvFile('.env');
} catch {
  // use real environment variables
}

const config = loadConfig();
const settings = monnifySettingsFrom(config);
if (!settings.baseUrl.includes('sandbox')) {
  console.error('Refusing to run: MONNIFY_BASE_URL is not the sandbox.');
  process.exit(1);
}

const SAFE_VALUES = new Set([
  'paymentStatus',
  'amountPaid',
  'totalPayable',
  'amount',
  'currency',
  'currencyCode',
  'paymentMethod',
  'paymentReference',
  'transactionReference',
  'paidOn',
  'completedOn',
  'expiresIn',
]);

/** Remembers the field names of each Monnify response (and values only for safe fields). */
const seen: { path: string; fields: string[]; values: Record<string, unknown> }[] = [];
const recordingFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  const copy = res.clone();
  try {
    const json = (await copy.json()) as { responseBody?: unknown };
    const body = json.responseBody;
    const path = new URL(String(input)).pathname;
    if (body && typeof body === 'object') {
      const entries = Object.entries(body as Record<string, unknown>);
      seen.push({
        path,
        fields: entries.map(([k, v]) => (v && typeof v === 'object' ? `${k}{…}` : k)),
        values: Object.fromEntries(entries.filter(([k]) => SAFE_VALUES.has(k))),
      });
    }
  } catch {
    // not JSON
  }
  return res;
};

const client = createMonnifyClient(settings, { fetch: recordingFetch });

function report() {
  for (const { path, fields, values } of seen) {
    console.log(`\n${path}`);
    console.log(`  fields: ${fields.join(', ')}`);
    if (Object.keys(values).length) console.log(`  values: ${JSON.stringify(values)}`);
  }
}

const reference = process.argv[2];
try {
  if (!reference) {
    const paymentReference = `CHECK-${Date.now()}`;
    const result = await client.initTransaction({
      amountKobo: 10_000,
      customerName: 'Sandbox Check',
      customerEmail: 'sandbox-check@example.com',
      paymentReference,
      paymentDescription: 'Usekwu Grill sandbox check',
      redirectUrl: 'https://example.com/usekwu-check',
    });
    const status = await client.getTransactionStatus(result.transactionReference);
    await client.findTransactionByPaymentReference(paymentReference);
    report();
    console.log(`\nStatus now: ${status.paymentStatus}`);
    console.log(
      `\n1. Open this link and pay with test card 4111 1111 1111 1111 (10/27, CVV 123, PIN 1234):`,
    );
    // "|" in the link breaks clickable links in terminals, so print it encoded.
    console.log(`   ${result.checkoutUrl.replaceAll('|', '%7C')}`);
    console.log('2. After paying, note the address the browser ends on (example.com/...?...).');
    console.log(`3. Then run: npm run monnify:check -w services/api -- ${paymentReference}`);
  } else {
    const status = await client.findTransactionByPaymentReference(reference);
    const byTx = await client.getTransactionStatus(status.transactionReference);
    report();
    const verdict = checkPaid(byTx, {
      paymentReference: reference,
      transactionReference: status.transactionReference,
      amountKobo: 10_000,
    });
    console.log(`\nRead by our code: ${JSON.stringify(byTx)}`);
    console.log(`checkPaid: ${JSON.stringify(verdict)}`);
  }
} catch (error) {
  report();
  console.error(`\nFailed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
