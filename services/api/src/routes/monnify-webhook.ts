import { createHash } from 'node:crypto';
import type { FastifyBaseLogger, FastifyPluginAsync } from 'fastify';
import type { Config } from '../config.js';
import { isUniqueViolation, type PrismaClient } from '../db.js';
import { HttpError } from '../http/errors.js';
import { settleCardPayment } from '../payments/card-settlement.js';
import { nairaToKobo } from '../payments/money.js';
import { type MonnifyClient, MonnifyError } from '../payments/monnify.js';

export const MONNIFY_WEBHOOK_PATH = '/webhooks/monnify';

/** Webhooks are small; anything bigger is not from Monnify. */
const BODY_LIMIT = 64 * 1024;
/** Cap on audit rows for rejected webhooks, so junk traffic can't flood the table. */
const MAX_REJECTIONS_LOGGED_PER_10_MIN = 100;

type Json = Record<string, unknown>;
const asRecord = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
const asString = (value: unknown): string | null =>
  typeof value === 'string' && value !== ''
    ? value
    : typeof value === 'number'
      ? String(value)
      : null;

export interface MonnifyWebhookOptions {
  prisma: PrismaClient;
  config: Pick<Config, 'MONNIFY_WEBHOOK_IPS'>;
  monnify?: MonnifyClient;
}

/**
 * POST /webhooks/monnify: no Firebase auth. Trust comes ONLY from the HMAC signature (and the
 * optional IP allow-list), and even then a payment is confirmed only after asking Monnify's
 * status API. The webhook body itself is never trusted for amounts or status.
 */
export const monnifyWebhookRoutes: FastifyPluginAsync<MonnifyWebhookOptions> = async (
  app,
  { prisma, config, monnify },
) => {
  // Raw bytes for THIS route only (the signature is over the exact body Monnify sent).
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: BODY_LIMIT }, (_req, body, done) =>
    done(null, body),
  );

  async function logRejection(note: string, log: FastifyBaseLogger) {
    log.warn({ note }, 'Monnify webhook rejected');
    const recent = await prisma.paymentEvent.count({
      where: { type: 'WEBHOOK_REJECTED', createdAt: { gte: new Date(Date.now() - 10 * 60_000) } },
    });
    if (recent >= MAX_REJECTIONS_LOGGED_PER_10_MIN) return;
    await prisma.paymentEvent.create({
      data: { type: 'WEBHOOK_REJECTED', note: note.slice(0, 500) },
    });
  }

  /** Records an event we won't act on (so Monnify's retries are ignored too). */
  async function remember(eventKey: string, eventType: string, paymentReference: string | null) {
    try {
      await prisma.processedWebhook.create({ data: { eventKey, eventType, paymentReference } });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  app.post(MONNIFY_WEBHOOK_PATH, async (request, reply) => {
    if (!monnify) throw new HttpError(503, 'Card payments are not set up');
    const raw = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);

    // 1. Optional IP allow-list (request.ip honours TRUST_PROXY_HOPS).
    if (config.MONNIFY_WEBHOOK_IPS.length > 0 && !config.MONNIFY_WEBHOOK_IPS.includes(request.ip)) {
      await logRejection(`IP ${request.ip} is not on MONNIFY_WEBHOOK_IPS`, request.log);
      throw new HttpError(403, 'Forbidden');
    }

    // 2. Signature over the RAW body, before anything is parsed (PAY-04).
    if (!monnify.verifySignature(raw, request.headers['monnify-signature'])) {
      const has = typeof request.headers['monnify-signature'] === 'string';
      await logRejection(
        `${has ? 'Invalid' : 'Missing'} monnify-signature from ${request.ip} (${raw.length} bytes)`,
        request.log,
      );
      throw new HttpError(401, 'Invalid signature');
    }

    // 3. Now it is safe to parse.
    let payload: Json;
    try {
      payload = asRecord(JSON.parse(raw.toString('utf8')));
    } catch {
      throw new HttpError(400, 'Body is not JSON');
    }
    const eventType = asString(payload.eventType) ?? 'UNKNOWN';
    const data = asRecord(payload.eventData);
    const paymentReference = asString(data.paymentReference);
    const transactionReference = asString(data.transactionReference);
    const log = request.log.child({ eventType, paymentReference, transactionReference });

    const ack = (result: string) => reply.code(200).send({ received: true, result });

    // ── Card payment completed ──
    if (eventType === 'SUCCESSFUL_TRANSACTION') {
      const eventKey = `${eventType}:${transactionReference ?? paymentReference}`;
      if (await prisma.processedWebhook.findUnique({ where: { eventKey } })) {
        return ack('duplicate'); // PAY-05
      }
      const payment = paymentReference
        ? await prisma.payment.findFirst({
            where: { paymentReference, provider: 'MONNIFY' },
            select: { id: true, providerRef: true },
          })
        : null;
      if (!payment) {
        log.warn('Monnify webhook for a payment we do not know');
        await remember(eventKey, eventType, paymentReference);
        return ack('unknown-payment');
      }

      // Never trust the webhook body: ask Monnify what really happened.
      let status;
      try {
        const ref = payment.providerRef ?? transactionReference;
        status = ref
          ? await monnify.getTransactionStatus(ref)
          : await monnify.findTransactionByPaymentReference(paymentReference!);
      } catch (error) {
        log.warn(
          { err: error instanceof MonnifyError ? error.message : String(error) },
          'Monnify status check failed; Monnify will retry the webhook',
        );
        // Not recorded: the retry (or the background check) settles it later.
        throw new HttpError(503, 'Could not verify the payment yet');
      }

      const outcome = await settleCardPayment(prisma, {
        paymentId: payment.id,
        status,
        source: 'webhook',
        eventKey,
        eventType,
      });
      log.info({ outcome, ip: request.ip }, 'Monnify webhook handled');
      return ack(outcome);
    }

    // ── Monnify refused an over/under-payment (and returns the money itself) ──
    if (eventType === 'REJECTED_PAYMENT') {
      const eventKey = `${eventType}:${transactionReference ?? paymentReference ?? hash(raw)}`;
      if (!(await remember(eventKey, eventType, paymentReference))) return ack('duplicate');
      const payment = paymentReference
        ? await prisma.payment.findFirst({ where: { paymentReference, provider: 'MONNIFY' } })
        : null;
      if (payment) {
        const paid = koboOrNull(data.amountPaid);
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            needsReview: true,
            events: {
              create: {
                type: 'AMOUNT_MISMATCH',
                amountKobo: paid,
                note: `Monnify rejected a payment of the wrong amount (${paid ?? '?'} kobo, expected ${payment.amountKobo}). Monnify returns it to the customer.`,
              },
            },
          },
        });
      }
      return ack(payment ? 'mismatch' : 'unknown-payment');
    }

    // ── Refunds (started by a manager for late payments, PAY-10) ──
    if (eventType === 'SUCCESSFUL_REFUND' || eventType === 'FAILED_REFUND') {
      const refundReference = asString(data.refundReference);
      const eventKey = `${eventType}:${refundReference ?? transactionReference ?? hash(raw)}`;
      if (!(await remember(eventKey, eventType, paymentReference))) return ack('duplicate');
      const payment = transactionReference
        ? await prisma.payment.findFirst({
            where: { providerRef: transactionReference, provider: 'MONNIFY' },
            select: { id: true, status: true, order: { select: { status: true } } },
          })
        : null;
      if (!payment) {
        log.warn('Monnify refund webhook for a payment we do not know');
        return ack('unknown-payment');
      }
      if (payment.status === 'REFUNDED' && eventType === 'SUCCESSFUL_REFUND') return ack('already');
      const amount = koboOrNull(data.refundAmount);
      if (eventType === 'FAILED_REFUND') {
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            needsReview: true,
            events: {
              create: {
                type: 'REFUND_FAILED',
                amountKobo: amount,
                note: `Monnify refund ${refundReference ?? ''} failed`.trim(),
              },
            },
          },
        });
        return ack('refund-failed');
      }
      // Marks the money as returned. The order is NOT changed (no re-fulfilment, no re-confirm).
      const activeOrder = !['CANCELLED', 'DELIVERED'].includes(payment.order.status);
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'REFUNDED',
          ...(activeOrder && { needsReview: true }),
          events: {
            create: {
              type: 'REFUNDED',
              amountKobo: amount,
              note:
                `Monnify refund ${refundReference ?? ''} completed` +
                (activeOrder ? ` while the order is ${payment.order.status}: check it` : ''),
            },
          },
        },
      });
      return ack('refunded');
    }

    // Anything else (e.g. settlement or disbursement notices): acknowledged and ignored.
    await remember(`${eventType}:${hash(raw)}`, eventType, paymentReference);
    log.info('Monnify webhook ignored');
    return ack('ignored');
  });
};

function hash(raw: Buffer) {
  return createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

function koboOrNull(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  try {
    return nairaToKobo(value);
  } catch {
    return null;
  }
}
