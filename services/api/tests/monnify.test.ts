import { describe, expect, it } from 'vitest';
import { koboToNaira, nairaToKobo } from '../src/payments/money.js';
import {
  checkPaid,
  createMonnifyClient,
  MonnifyError,
  monnifySettingsFrom,
  signMonnifyBody,
  type TransactionStatus,
  verifyMonnifySignature,
} from '../src/payments/monnify.js';
import { FakeMonnify, signWebhook } from './fakes/monnify.js';

const settings = {
  baseUrl: 'https://sandbox.monnify.test',
  apiKey: 'MK_TEST_APIKEY1234',
  secretKey: 'SECRETKEY_ABCDEFGH5678',
  contractCode: '7059707855',
};

// ───────────────────────────── Fake HTTP ─────────────────────────────

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

type Reply = { status?: number; json?: unknown } | Error;

/** fetch stand-in: records calls and answers from a queue (login answers come separately). */
function fakeHttp() {
  const calls: Call[] = [];
  const replies: Reply[] = [];
  const loginReplies: Reply[] = [];
  let tokenCounter = 0;
  let expiresIn = 3599;

  const fetchFn = (async (url: string | URL, init?: RequestInit) => {
    const headers = Object.fromEntries(
      Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [
        k.toLowerCase(),
        v,
      ]),
    );
    const call: Call = {
      method: init?.method ?? 'GET',
      url: String(url),
      headers,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);

    const isLogin = call.url.endsWith('/api/v1/auth/login');
    const reply: Reply = isLogin
      ? (loginReplies.shift() ?? {
          json: {
            requestSuccessful: true,
            responseMessage: 'success',
            responseCode: '0',
            responseBody: { accessToken: `token-${++tokenCounter}`, expiresIn },
          },
        })
      : (replies.shift() ?? { status: 500, json: { responseMessage: 'no reply queued' } });
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply.json ?? {}), { status: reply.status ?? 200 });
  }) as typeof fetch;

  return {
    fetch: fetchFn,
    calls,
    apiCalls: () => calls.filter((c) => !c.url.endsWith('/auth/login')),
    logins: () => calls.filter((c) => c.url.endsWith('/auth/login')),
    reply: (...r: Reply[]) => replies.push(...r),
    replyLogin: (...r: Reply[]) => loginReplies.push(...r),
    setExpiresIn: (seconds: number) => {
      expiresIn = seconds;
    },
  };
}

const ok = (responseBody: unknown): Reply => ({
  json: { requestSuccessful: true, responseMessage: 'success', responseCode: '0', responseBody },
});

const statusBody = (overrides: Record<string, unknown> = {}) => ({
  transactionReference: 'MNFY|20|20261221|000123',
  paymentReference: 'UG-1-abc',
  amountPaid: '25000.00',
  totalPayable: '25000.00',
  paymentStatus: 'PAID',
  currencyCode: 'NGN',
  paymentMethod: 'CARD',
  paidOn: '2026-12-21 10:00:00',
  ...overrides,
});

function setup(clockStart = 1_000_000) {
  const http = fakeHttp();
  let clock = clockStart;
  const client = createMonnifyClient(settings, { fetch: http.fetch, now: () => clock });
  return {
    http,
    client,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

// ───────────────────────────── Money ─────────────────────────────

describe('money conversion (kobo <-> naira)', () => {
  it('sends naira: kobo / 100', () => {
    expect(koboToNaira(150_050)).toBe(1500.5);
    expect(koboToNaira(2_500_000)).toBe(25_000);
    expect(koboToNaira(1)).toBe(0.01);
    expect(koboToNaira(0)).toBe(0);
  });

  it('reads naira: Math.round(naira * 100), numbers or strings', () => {
    expect(nairaToKobo(1500.5)).toBe(150_050);
    expect(nairaToKobo('25000.00')).toBe(2_500_000);
    expect(nairaToKobo(' 100 ')).toBe(10_000);
    // floating-point noise: 19.99 * 100 = 1998.9999999999998
    expect(nairaToKobo(19.99)).toBe(1999);
    expect(nairaToKobo(0.1 + 0.2)).toBe(30);
    expect(nairaToKobo(1.005)).toBe(100); // 1.005 is really 1.00499..., never 101
  });

  it('round-trips every kobo amount exactly', () => {
    for (let kobo = 0; kobo <= 300_000; kobo += 7) {
      expect(nairaToKobo(koboToNaira(kobo))).toBe(kobo);
      expect(nairaToKobo(koboToNaira(kobo).toFixed(2))).toBe(kobo);
    }
    expect(nairaToKobo(koboToNaira(987_654_321))).toBe(987_654_321);
  });

  it('rejects amounts that are not money', () => {
    expect(() => koboToNaira(10.5)).toThrow(RangeError);
    expect(() => koboToNaira(-1)).toThrow(RangeError);
    expect(() => koboToNaira(Number.NaN)).toThrow(RangeError);
    expect(() => nairaToKobo('abc')).toThrow(RangeError);
    expect(() => nairaToKobo('')).toThrow(RangeError);
    expect(() => nairaToKobo(-5)).toThrow(RangeError);
    expect(() => nairaToKobo(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

// ───────────────────────────── Signature ─────────────────────────────

describe('webhook signature (HMAC-SHA512 of the raw body, hex)', () => {
  const raw =
    '{"eventType":"SUCCESSFUL_TRANSACTION","eventData":{"paymentReference":"UG-1-abc","amountPaid":"250.00"}}';

  it('matches an independently computed HMAC-SHA512', async () => {
    const { createHmac } = await import('node:crypto');
    const expected = createHmac('sha512', settings.secretKey).update(raw).digest('hex');
    expect(signMonnifyBody(raw, settings.secretKey)).toBe(expected);
    expect(expected).toHaveLength(128);
  });

  it('accepts the correct signature (any letter case, string or Buffer body)', () => {
    const sig = signMonnifyBody(raw, settings.secretKey);
    const client = createMonnifyClient(settings, { fetch: fakeHttp().fetch });
    expect(client.verifySignature(raw, sig)).toBe(true);
    expect(client.verifySignature(Buffer.from(raw), sig.toUpperCase())).toBe(true);
  });

  it('rejects a changed body, a wrong secret, or a re-serialised body', () => {
    const sig = signMonnifyBody(raw, settings.secretKey);
    expect(verifyMonnifySignature(raw.replace('250.00', '25000.00'), sig, settings.secretKey)).toBe(
      false,
    );
    expect(
      verifyMonnifySignature(raw, signMonnifyBody(raw, 'other-secret'), settings.secretKey),
    ).toBe(false);
    // Same JSON, different bytes: must be checked against the RAW body, not a re-parsed one.
    const pretty = JSON.stringify(JSON.parse(raw), null, 2);
    expect(verifyMonnifySignature(pretty, sig, settings.secretKey)).toBe(false);
  });

  it('rejects missing or malformed signatures without throwing', () => {
    const sig = signMonnifyBody(raw, settings.secretKey);
    for (const bad of [undefined, null, '', 'abc', sig.slice(0, 64), `${sig}00`, ['x'], 42]) {
      expect(verifyMonnifySignature(raw, bad, settings.secretKey)).toBe(false);
    }
    expect(verifyMonnifySignature(raw, 'z'.repeat(128), settings.secretKey)).toBe(false);
  });

  it('the test fake uses the same algorithm', () => {
    expect(new FakeMonnify().verifySignature(raw, signWebhook(raw))).toBe(true);
    expect(new FakeMonnify().verifySignature(raw, signMonnifyBody(raw, 'nope'))).toBe(false);
  });
});

// ───────────────────────────── Token ─────────────────────────────

describe('access token', () => {
  it('logs in with Basic base64(apiKey:secretKey) and reuses the token', async () => {
    const { http, client } = setup();
    http.reply(ok(statusBody()), ok(statusBody()));
    await client.getTransactionStatus('MNFY|1');
    await client.getTransactionStatus('MNFY|1');

    expect(http.logins()).toHaveLength(1);
    const expected = Buffer.from(`${settings.apiKey}:${settings.secretKey}`).toString('base64');
    expect(http.logins()[0]).toMatchObject({
      method: 'POST',
      url: 'https://sandbox.monnify.test/api/v1/auth/login',
      headers: { authorization: `Basic ${expected}` },
    });
    expect(http.apiCalls().map((c) => c.headers.authorization)).toEqual([
      'Bearer token-1',
      'Bearer token-1',
    ]);
  });

  it('gets a new token shortly before the old one expires', async () => {
    const { http, client, advance } = setup();
    http.reply(ok(statusBody()), ok(statusBody()), ok(statusBody()));

    await client.getTransactionStatus('MNFY|1');
    advance(50 * 60_000); // 50 min: still more than 5 min left on a ~60 min token
    await client.getTransactionStatus('MNFY|1');
    advance(6 * 60_000); // 56 min: inside the 5-minute refresh margin
    await client.getTransactionStatus('MNFY|1');

    expect(http.logins()).toHaveLength(2);
    expect(http.apiCalls().map((c) => c.headers.authorization)).toEqual([
      'Bearer token-1',
      'Bearer token-1',
      'Bearer token-2',
    ]);
  });

  it('on 401, logs in again and retries the request once', async () => {
    const { http, client } = setup();
    http.reply(ok(statusBody()), { status: 401, json: {} }, ok(statusBody()));
    await client.getTransactionStatus('MNFY|1'); // token-1
    const status = await client.getTransactionStatus('MNFY|1'); // 401 -> token-2 -> ok

    expect(status.paymentStatus).toBe('PAID');
    expect(http.logins()).toHaveLength(2);
    expect(http.apiCalls().map((c) => c.headers.authorization)).toEqual([
      'Bearer token-1',
      'Bearer token-1',
      'Bearer token-2',
    ]);
  });

  it('gives up after a second 401 (no endless loop)', async () => {
    const { http, client } = setup();
    http.reply({ status: 401, json: {} }, { status: 401, json: { responseMessage: 'nope' } });
    await expect(client.getTransactionStatus('MNFY|1')).rejects.toMatchObject({
      name: 'MonnifyError',
      status: 401,
      retryable: false,
    });
    expect(http.apiCalls()).toHaveLength(2);
  });

  it('parallel requests share one login', async () => {
    const { http, client } = setup();
    http.reply(ok(statusBody()), ok(statusBody()), ok(statusBody()));
    await Promise.all([
      client.getTransactionStatus('MNFY|1'),
      client.getTransactionStatus('MNFY|2'),
      client.getTransactionStatus('MNFY|3'),
    ]);
    expect(http.logins()).toHaveLength(1);
  });

  it('a failed login never reveals the keys', async () => {
    const { http, client } = setup();
    http.replyLogin({
      status: 401,
      json: {
        requestSuccessful: false,
        responseMessage: `Invalid credentials ${settings.apiKey}:${settings.secretKey}`,
        responseCode: '99',
      },
    });
    const error = await client.getTransactionStatus('MNFY|1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MonnifyError);
    const text = `${(error as Error).message} ${JSON.stringify(error)}`;
    expect(text).not.toContain(settings.apiKey);
    expect(text).not.toContain(settings.secretKey);
    expect((error as Error).message).toContain('Invalid credentials');
  });
});

// ───────────────────────────── Requests ─────────────────────────────

describe('initTransaction', () => {
  const input = {
    amountKobo: 2_515_050,
    customerName: 'Ada Obi',
    customerEmail: 'ada@example.com',
    paymentReference: 'UG-12-xyz',
    paymentDescription: 'Usekwu Grill order #12',
    redirectUrl: 'https://api.usekwu.test/payments/monnify/return',
  };

  it('sends naira, NGN, our contract code and CARD only', async () => {
    const { http, client } = setup();
    http.reply(
      ok({
        transactionReference: 'MNFY|20|20261221|000999',
        paymentReference: 'UG-12-xyz',
        merchantName: 'Usekwu Grill',
        checkoutUrl: 'https://sandbox.sdk.monnify.com/checkout/MNFY|20|20261221|000999',
      }),
    );
    const result = await client.initTransaction(input);

    const [call] = http.apiCalls();
    expect(call).toMatchObject({
      method: 'POST',
      url: 'https://sandbox.monnify.test/api/v1/merchant/transactions/init-transaction',
      headers: { authorization: 'Bearer token-1', 'content-type': 'application/json' },
    });
    expect(call!.body).toEqual({
      amount: 25150.5,
      customerName: 'Ada Obi',
      customerEmail: 'ada@example.com',
      paymentReference: 'UG-12-xyz',
      paymentDescription: 'Usekwu Grill order #12',
      currencyCode: 'NGN',
      contractCode: settings.contractCode,
      redirectUrl: input.redirectUrl,
      paymentMethods: ['CARD'],
    });
    expect(result).toEqual({
      transactionReference: 'MNFY|20|20261221|000999',
      paymentReference: 'UG-12-xyz',
      checkoutUrl: 'https://sandbox.sdk.monnify.com/checkout/MNFY|20|20261221|000999',
    });
  });

  it('a refusal from Monnify is a clear, non-retryable error', async () => {
    const { http, client } = setup();
    http.reply({
      status: 400,
      json: {
        requestSuccessful: false,
        responseMessage: 'Duplicate payment reference',
        responseCode: '99',
      },
    });
    await expect(client.initTransaction(input)).rejects.toMatchObject({
      message: 'Monnify: Duplicate payment reference',
      status: 400,
      responseCode: '99',
      retryable: false,
    });
  });

  it('requestSuccessful=false is an error even with HTTP 200', async () => {
    const { http, client } = setup();
    http.reply({ json: { requestSuccessful: false, responseMessage: 'Invalid contract code' } });
    await expect(client.initTransaction(input)).rejects.toThrow('Invalid contract code');
  });

  it('a response without a checkout link is an error', async () => {
    const { http, client } = setup();
    http.reply(ok({ transactionReference: 'MNFY|1' }));
    await expect(client.initTransaction(input)).rejects.toThrow(/checkout link/);
  });
});

describe('transaction status', () => {
  it('URL-encodes the transaction reference and converts amounts to kobo', async () => {
    const { http, client } = setup();
    http.reply(ok(statusBody()));
    const status = await client.getTransactionStatus('MNFY|20|20261221|000123');

    expect(http.apiCalls()[0]!.url).toBe(
      'https://sandbox.monnify.test/api/v2/transactions/MNFY%7C20%7C20261221%7C000123',
    );
    expect(status).toEqual({
      transactionReference: 'MNFY|20|20261221|000123',
      paymentReference: 'UG-1-abc',
      paymentStatus: 'PAID',
      amountPaidKobo: 2_500_000,
      totalPayableKobo: 2_500_000,
      currency: 'NGN',
      paymentMethod: 'CARD',
      paidOn: '2026-12-21 10:00:00',
    });
  });

  it('accepts "currency" as well as "currencyCode", and numeric amounts', async () => {
    const { http, client } = setup();
    http.reply(ok(statusBody({ currencyCode: undefined, currency: 'NGN', amountPaid: 250.5 })));
    const status = await client.getTransactionStatus('MNFY|1');
    expect(status.currency).toBe('NGN');
    expect(status.amountPaidKobo).toBe(25_050);
  });

  it('looks up by our paymentReference', async () => {
    const { http, client } = setup();
    http.reply(ok(statusBody({ paymentReference: 'UG-5-a&b' })));
    const status = await client.findTransactionByPaymentReference('UG-5-a&b');
    expect(http.apiCalls()[0]!.url).toBe(
      'https://sandbox.monnify.test/api/v2/merchant/transactions/query?paymentReference=UG-5-a%26b',
    );
    expect(status.paymentReference).toBe('UG-5-a&b');
  });

  it('an unreadable amount is an error, never "paid"', async () => {
    const { http, client } = setup();
    http.reply(ok(statusBody({ amountPaid: 'lots' })));
    await expect(client.getTransactionStatus('MNFY|1')).rejects.toThrow(/unreadable amount/);
  });

  it('a pending payment with no amount yet reads as 0 kobo', async () => {
    const { http, client } = setup();
    http.reply(ok(statusBody({ paymentStatus: 'PENDING', amountPaid: null })));
    const status = await client.getTransactionStatus('MNFY|1');
    expect(status).toMatchObject({ paymentStatus: 'PENDING', amountPaidKobo: 0 });
  });
});

describe('network problems are retryable errors (callers never mark paid on an error)', () => {
  it('connection failure', async () => {
    const { http, client } = setup();
    http.reply(new TypeError('fetch failed'));
    await expect(client.getTransactionStatus('MNFY|1')).rejects.toMatchObject({
      message: 'Monnify request failed',
      retryable: true,
    });
  });

  it('5xx and 429', async () => {
    const { http, client } = setup();
    http.reply({ status: 502, json: {} }, { status: 429, json: {} });
    await expect(client.getTransactionStatus('MNFY|1')).rejects.toMatchObject({
      status: 502,
      retryable: true,
    });
    await expect(client.getTransactionStatus('MNFY|1')).rejects.toMatchObject({
      status: 429,
      retryable: true,
    });
  });

  it('non-JSON error page', async () => {
    const loginBody = {
      requestSuccessful: true,
      responseBody: { accessToken: 't', expiresIn: 3600 },
    };
    const client = createMonnifyClient(settings, {
      fetch: (async (url: string) =>
        String(url).endsWith('/auth/login')
          ? new Response(JSON.stringify(loginBody))
          : new Response('<html>Bad gateway</html>', { status: 502 })) as typeof fetch,
    });
    await expect(client.getTransactionStatus('MNFY|1')).rejects.toMatchObject({
      message: 'Monnify: HTTP 502',
      retryable: true,
    });
  });
});

describe('initiateRefund', () => {
  it('sends naira and trims the reason and note to Monnify limits', async () => {
    const { http, client } = setup();
    http.reply(ok({ refundReference: 'RF-1', refundStatus: 'PENDING' }));
    const result = await client.initiateRefund({
      transactionReference: 'MNFY|1',
      refundReference: 'RF-1',
      amountKobo: 2_500_050,
      reason: 'Payment arrived after the order was cancelled. '.repeat(3),
      customerNote: 'Usekwu Grill refund order 12',
    });

    const [call] = http.apiCalls();
    expect(call!.url).toBe('https://sandbox.monnify.test/api/v1/refunds/initiate-refund');
    expect(call!.body).toMatchObject({
      transactionReference: 'MNFY|1',
      refundReference: 'RF-1',
      refundAmount: 25000.5,
    });
    const body = call!.body as { refundReason: string; customerNote: string };
    expect(body.refundReason.length).toBeLessThanOrEqual(64);
    expect(body.customerNote.length).toBeLessThanOrEqual(16);
    expect(result).toEqual({ refundReference: 'RF-1', refundStatus: 'PENDING' });
  });

  it('refuses less than ₦100 without calling Monnify', async () => {
    const { http, client } = setup();
    await expect(
      client.initiateRefund({
        transactionReference: 'MNFY|1',
        refundReference: 'RF-2',
        amountKobo: 9_999,
        reason: 'test',
      }),
    ).rejects.toThrow(/less than ₦100/);
    expect(http.calls).toHaveLength(0);
  });
});

// ───────────────────────────── Paid check ─────────────────────────────

describe('checkPaid: the single rule for "really paid"', () => {
  const paid: TransactionStatus = {
    transactionReference: 'MNFY|1',
    paymentReference: 'UG-1-abc',
    paymentStatus: 'PAID',
    amountPaidKobo: 2_500_000,
    totalPayableKobo: 2_500_000,
    currency: 'NGN',
    paymentMethod: 'CARD',
    paidOn: null,
  };
  const expected = {
    paymentReference: 'UG-1-abc',
    transactionReference: 'MNFY|1',
    amountKobo: 2_500_000,
  };

  it('PAID, NGN, our reference and the exact amount: paid', () => {
    expect(checkPaid(paid, expected)).toEqual({ ok: true });
  });

  it.each(['PENDING', 'PARTIALLY_PAID', 'OVERPAID', 'FAILED', 'REVERSED', 'EXPIRED', 'paid'])(
    'status %s is not paid',
    (paymentStatus) => {
      expect(checkPaid({ ...paid, paymentStatus }, expected)).toMatchObject({
        ok: false,
        reason: 'NOT_PAID',
      });
    },
  );

  it('another payment reference is not ours', () => {
    expect(checkPaid({ ...paid, paymentReference: 'UG-2-zzz' }, expected)).toMatchObject({
      ok: false,
      reason: 'WRONG_REFERENCE',
    });
  });

  it('without a paymentReference, the transactionReference must match', () => {
    const noRef = { ...paid, paymentReference: null };
    expect(checkPaid(noRef, expected)).toEqual({ ok: true });
    expect(checkPaid({ ...noRef, transactionReference: 'MNFY|2' }, expected)).toMatchObject({
      reason: 'WRONG_REFERENCE',
    });
    expect(checkPaid(noRef, { ...expected, transactionReference: null })).toMatchObject({
      reason: 'WRONG_REFERENCE',
    });
  });

  it('currency must be NGN', () => {
    expect(checkPaid({ ...paid, currency: 'USD' }, expected)).toMatchObject({
      reason: 'WRONG_CURRENCY',
    });
    expect(checkPaid({ ...paid, currency: null }, expected)).toMatchObject({
      reason: 'WRONG_CURRENCY',
    });
  });

  it('amount must match exactly, not more and not less (1 kobo off fails)', () => {
    for (const amountPaidKobo of [2_499_999, 2_500_001, 0, 5_000_000]) {
      expect(checkPaid({ ...paid, amountPaidKobo }, expected)).toMatchObject({
        ok: false,
        reason: 'WRONG_AMOUNT',
      });
    }
  });
});

describe('monnifySettingsFrom', () => {
  it('needs all four settings and never shows their values', () => {
    const full = {
      MONNIFY_BASE_URL: settings.baseUrl,
      MONNIFY_API_KEY: settings.apiKey,
      MONNIFY_SECRET_KEY: settings.secretKey,
      MONNIFY_CONTRACT_CODE: settings.contractCode,
    };
    expect(monnifySettingsFrom(full)).toEqual(settings);
    const error = (() => {
      try {
        monnifySettingsFrom({ ...full, MONNIFY_CONTRACT_CODE: undefined });
      } catch (e) {
        return e as Error;
      }
    })();
    expect(error?.message).toMatch(/MONNIFY_/);
    expect(error?.message).not.toContain(settings.secretKey);
  });
});
