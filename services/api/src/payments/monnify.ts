import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Config } from '../config.js';
import { redactSecrets } from '../lib/secrets.js';
import { koboToNaira, nairaToKobo } from './money.js';

/**
 * Monnify API client (card payments). Routes receive a `MonnifyClient`, so tests inject a fake.
 *
 * Docs: https://developers.monnify.com — every response is wrapped as
 * { requestSuccessful, responseMessage, responseCode, responseBody }. Amounts are NAIRA.
 */

export interface MonnifySettings {
  baseUrl: string;
  apiKey: string;
  secretKey: string;
  contractCode: string;
}

export interface InitTransactionInput {
  amountKobo: number;
  customerName: string;
  customerEmail: string;
  /** Our unique reference for this attempt */
  paymentReference: string;
  paymentDescription: string;
  /** Where Monnify sends the customer after paying */
  redirectUrl: string;
}

export interface InitTransactionResult {
  transactionReference: string;
  paymentReference: string;
  checkoutUrl: string;
}

/** Monnify's paymentStatus values (others may appear; treat anything but PAID as not paid). */
export type MonnifyPaymentStatus =
  | 'PAID'
  | 'PENDING'
  | 'PARTIALLY_PAID'
  | 'OVERPAID'
  | 'FAILED'
  | 'REVERSED'
  | 'EXPIRED'
  | (string & {});

/** A transaction as reported by Monnify's status API, with money already converted to kobo. */
export interface TransactionStatus {
  transactionReference: string;
  paymentReference: string | null;
  paymentStatus: MonnifyPaymentStatus;
  amountPaidKobo: number;
  totalPayableKobo: number | null;
  currency: string | null;
  paymentMethod: string | null;
  paidOn: string | null;
}

export interface RefundInput {
  transactionReference: string;
  /** Our unique reference for this refund */
  refundReference: string;
  amountKobo: number;
  reason: string;
  customerNote?: string;
}

export interface RefundResult {
  refundReference: string;
  refundStatus: string;
}

export interface MonnifyClient {
  initTransaction(input: InitTransactionInput): Promise<InitTransactionResult>;
  getTransactionStatus(transactionReference: string): Promise<TransactionStatus>;
  findTransactionByPaymentReference(paymentReference: string): Promise<TransactionStatus>;
  initiateRefund(input: RefundInput): Promise<RefundResult>;
  /** True only if `signature` is the HMAC-SHA512 (hex) of the RAW body with our secret key. */
  verifySignature(rawBody: string | Buffer, signature: unknown): boolean;
}

/** Monnify refuses refunds below ₦100. */
export const MIN_REFUND_KOBO = 10_000;
const REFUND_REASON_MAX = 64;
const CUSTOMER_NOTE_MAX = 16;

export class MonnifyError extends Error {
  override name = 'MonnifyError';
  constructor(
    message: string,
    /** HTTP status from Monnify, if we got a response */
    readonly status?: number,
    /** Monnify's responseCode, if any */
    readonly responseCode?: string,
    /** True for timeouts, network errors, 429 and 5xx: worth trying again later */
    readonly retryable = false,
  ) {
    super(message);
  }
}

// ───────────────────────────── Pure helpers ─────────────────────────────

/** HMAC-SHA512 (hex) of the raw request body, keyed with the client secret. */
export function signMonnifyBody(rawBody: string | Buffer, secretKey: string): string {
  return createHmac('sha512', secretKey).update(rawBody).digest('hex');
}

export function verifyMonnifySignature(
  rawBody: string | Buffer,
  signature: unknown,
  secretKey: string,
): boolean {
  if (typeof signature !== 'string') return false;
  const given = signature.trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(given)) return false;
  const expected = Buffer.from(signMonnifyBody(rawBody, secretKey), 'hex');
  return timingSafeEqual(expected, Buffer.from(given, 'hex'));
}

export type PaymentCheck =
  | { ok: true }
  | {
      ok: false;
      reason: 'NOT_PAID' | 'WRONG_REFERENCE' | 'WRONG_CURRENCY' | 'WRONG_AMOUNT';
      detail: string;
    };

/**
 * The ONE rule for "this card payment is really paid": status PAID, currency NGN, the
 * reference is ours, and the amount paid is EXACTLY the amount we expect.
 */
export function checkPaid(
  status: TransactionStatus,
  expected: { paymentReference: string; transactionReference?: string | null; amountKobo: number },
): PaymentCheck {
  if (status.paymentStatus !== 'PAID') {
    return { ok: false, reason: 'NOT_PAID', detail: `Monnify status is ${status.paymentStatus}` };
  }
  // Prefer our own paymentReference; if Monnify leaves it out, its transactionReference must match.
  const referenceMatches = status.paymentReference
    ? status.paymentReference === expected.paymentReference
    : Boolean(expected.transactionReference) &&
      status.transactionReference === expected.transactionReference;
  if (!referenceMatches) {
    return {
      ok: false,
      reason: 'WRONG_REFERENCE',
      detail: `Reference ${status.paymentReference ?? status.transactionReference} does not match ${expected.paymentReference}`,
    };
  }
  if (status.currency !== 'NGN') {
    return {
      ok: false,
      reason: 'WRONG_CURRENCY',
      detail: `Currency is ${status.currency ?? 'missing'}, expected NGN`,
    };
  }
  if (status.amountPaidKobo !== expected.amountKobo) {
    return {
      ok: false,
      reason: 'WRONG_AMOUNT',
      detail: `Paid ${status.amountPaidKobo} kobo, expected ${expected.amountKobo} kobo`,
    };
  }
  return { ok: true };
}

/** Settings from config; throws (naming the variable, never its value) if any is missing. */
export function monnifySettingsFrom(
  config: Pick<
    Config,
    'MONNIFY_BASE_URL' | 'MONNIFY_API_KEY' | 'MONNIFY_SECRET_KEY' | 'MONNIFY_CONTRACT_CODE'
  >,
): MonnifySettings {
  const { MONNIFY_BASE_URL, MONNIFY_API_KEY, MONNIFY_SECRET_KEY, MONNIFY_CONTRACT_CODE } = config;
  if (!MONNIFY_BASE_URL || !MONNIFY_API_KEY || !MONNIFY_SECRET_KEY || !MONNIFY_CONTRACT_CODE) {
    throw new Error('Monnify is not configured: set the MONNIFY_* variables (see .env.example)');
  }
  return {
    baseUrl: MONNIFY_BASE_URL,
    apiKey: MONNIFY_API_KEY,
    secretKey: MONNIFY_SECRET_KEY,
    contractCode: MONNIFY_CONTRACT_CODE,
  };
}

// ───────────────────────────── HTTP client ─────────────────────────────

export interface MonnifyClientOptions {
  fetch?: typeof fetch;
  /** Clock (ms), injectable for tests */
  now?: () => number;
  /** Per-request timeout */
  timeoutMs?: number;
  /** Get a new token this long before the old one expires */
  refreshMarginMs?: number;
}

interface Envelope {
  requestSuccessful?: boolean;
  responseMessage?: string;
  responseCode?: string;
  responseBody?: unknown;
}

type Json = Record<string, unknown>;

const asRecord = (value: unknown): Json =>
  value && typeof value === 'object' ? (value as Json) : {};
const asString = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

export function createMonnifyClient(
  settings: MonnifySettings,
  options: MonnifyClientOptions = {},
): MonnifyClient {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const refreshMarginMs = options.refreshMarginMs ?? 5 * 60_000;
  const secrets = [settings.apiKey, settings.secretKey];

  let token: { value: string; expiresAt: number } | null = null;
  let loginInFlight: Promise<string> | null = null;

  /** Never let a key or the secret reach an error message or log line. */
  const safe = (text: string) => redactSecrets(text, secrets);

  async function send(
    path: string,
    init: RequestInit,
  ): Promise<{ status: number; body: Envelope }> {
    let res: Response;
    try {
      res = await doFetch(`${settings.baseUrl}${path}`, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const why = error instanceof Error && error.name === 'TimeoutError' ? 'timed out' : 'failed';
      throw new MonnifyError(`Monnify request ${why}`, undefined, undefined, true);
    }
    let body: Envelope = {};
    try {
      body = asRecord(await res.json()) as Envelope;
    } catch {
      // not JSON (e.g. a gateway error page): handled by the status checks below
    }
    return { status: res.status, body };
  }

  function failure(status: number, body: Envelope): MonnifyError {
    const message = safe(body.responseMessage ?? `HTTP ${status}`);
    const retryable = status === 429 || status >= 500;
    return new MonnifyError(`Monnify: ${message}`, status, body.responseCode, retryable);
  }

  async function login(): Promise<string> {
    const basic = Buffer.from(`${settings.apiKey}:${settings.secretKey}`).toString('base64');
    const { status, body } = await send('/api/v1/auth/login', {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, Accept: 'application/json' },
    });
    if (status < 200 || status >= 300 || body.requestSuccessful === false) {
      throw failure(status, body);
    }
    const result = asRecord(body.responseBody);
    const accessToken = asString(result.accessToken);
    if (!accessToken) throw new MonnifyError('Monnify login returned no access token', status);
    const expiresInSec =
      typeof result.expiresIn === 'number' && result.expiresIn > 0 ? result.expiresIn : 3600;
    token = { value: accessToken, expiresAt: now() + expiresInSec * 1000 };
    return accessToken;
  }

  /** Cached token, refreshed shortly before it expires. Parallel callers share one login. */
  async function getToken(): Promise<string> {
    if (token && now() < token.expiresAt - refreshMarginMs) return token.value;
    loginInFlight ??= login().finally(() => {
      loginInFlight = null;
    });
    return loginInFlight;
  }

  async function call(method: 'GET' | 'POST', path: string, payload?: unknown): Promise<Json> {
    for (let attempt = 1; ; attempt++) {
      const accessToken = await getToken();
      const { status, body } = await send(path, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
          ...(payload !== undefined && { 'Content-Type': 'application/json' }),
        },
        ...(payload !== undefined && { body: JSON.stringify(payload) }),
      });
      // Token expired or revoked early: log in again and retry once.
      if (status === 401 && attempt === 1) {
        token = null;
        continue;
      }
      if (status < 200 || status >= 300 || body.requestSuccessful === false) {
        throw failure(status, body);
      }
      return asRecord(body.responseBody);
    }
  }

  function toStatus(body: Json, requestedTransactionRef?: string): TransactionStatus {
    const paymentStatus = asString(body.paymentStatus);
    const transactionReference = asString(body.transactionReference) ?? requestedTransactionRef;
    if (!paymentStatus || !transactionReference) {
      throw new MonnifyError('Monnify returned an unexpected transaction status');
    }
    let amountPaidKobo: number;
    let totalPayableKobo: number | null;
    try {
      amountPaidKobo =
        body.amountPaid === undefined || body.amountPaid === null
          ? 0
          : nairaToKobo(body.amountPaid as number | string);
      totalPayableKobo =
        body.totalPayable === undefined || body.totalPayable === null
          ? null
          : nairaToKobo(body.totalPayable as number | string);
    } catch {
      throw new MonnifyError('Monnify returned an unreadable amount');
    }
    return {
      transactionReference,
      paymentReference: asString(body.paymentReference),
      paymentStatus,
      amountPaidKobo,
      totalPayableKobo,
      // Field name differs between Monnify endpoints
      currency: asString(body.currencyCode) ?? asString(body.currency),
      paymentMethod: asString(body.paymentMethod),
      paidOn: asString(body.paidOn) ?? asString(body.completedOn),
    };
  }

  return {
    async initTransaction(input) {
      const body = await call('POST', '/api/v1/merchant/transactions/init-transaction', {
        amount: koboToNaira(input.amountKobo),
        customerName: input.customerName,
        customerEmail: input.customerEmail,
        paymentReference: input.paymentReference,
        paymentDescription: input.paymentDescription,
        currencyCode: 'NGN',
        contractCode: settings.contractCode,
        redirectUrl: input.redirectUrl,
        paymentMethods: ['CARD'],
      });
      const transactionReference = asString(body.transactionReference);
      const checkoutUrl = asString(body.checkoutUrl);
      if (!transactionReference || !checkoutUrl) {
        throw new MonnifyError('Monnify did not return a checkout link');
      }
      return {
        transactionReference,
        paymentReference: asString(body.paymentReference) ?? input.paymentReference,
        checkoutUrl,
      };
    },

    async getTransactionStatus(transactionReference) {
      const body = await call(
        'GET',
        `/api/v2/transactions/${encodeURIComponent(transactionReference)}`,
      );
      return toStatus(body, transactionReference);
    },

    async findTransactionByPaymentReference(paymentReference) {
      const query = new URLSearchParams({ paymentReference }).toString();
      const body = await call('GET', `/api/v2/merchant/transactions/query?${query}`);
      return toStatus(body);
    },

    async initiateRefund(input) {
      if (input.amountKobo < MIN_REFUND_KOBO) {
        throw new MonnifyError('Monnify does not refund less than ₦100');
      }
      const body = await call('POST', '/api/v1/refunds/initiate-refund', {
        transactionReference: input.transactionReference,
        refundReference: input.refundReference,
        refundAmount: koboToNaira(input.amountKobo),
        refundReason: input.reason.slice(0, REFUND_REASON_MAX),
        ...(input.customerNote && { customerNote: input.customerNote.slice(0, CUSTOMER_NOTE_MAX) }),
      });
      return {
        refundReference: asString(body.refundReference) ?? input.refundReference,
        refundStatus: asString(body.refundStatus) ?? 'PENDING',
      };
    },

    verifySignature(rawBody, signature) {
      return verifyMonnifySignature(rawBody, signature, settings.secretKey);
    },
  };
}
