import {
  type InitTransactionInput,
  type MonnifyClient,
  MonnifyError,
  type RefundInput,
  signMonnifyBody,
  type TransactionStatus,
  verifyMonnifySignature,
} from '../../src/payments/monnify.js';

export const FAKE_MONNIFY_SECRET = 'fake-monnify-secret-for-tests';

/** Signs a webhook body the way Monnify does, for tests that post signed webhooks. */
export const signWebhook = (rawBody: string) => signMonnifyBody(rawBody, FAKE_MONNIFY_SECRET);

/**
 * In-memory Monnify for tests: no network. Tests decide what Monnify "says" with
 * `setStatus` / `markPaid`, and can make the next call fail with `failNext`.
 */
export class FakeMonnify implements MonnifyClient {
  readonly inits: InitTransactionInput[] = [];
  readonly refunds: RefundInput[] = [];
  readonly statusChecks: string[] = [];
  private readonly transactions = new Map<string, TransactionStatus>();
  /** While true, every call fails as if Monnify were unreachable. */
  down = false;
  /** What initiateRefund reports (Monnify usually answers PENDING, then sends a webhook). */
  refundStatus = 'PENDING';
  private nextError: MonnifyError | null = null;
  private counter = 0;

  /** Makes the next API call throw (default: a retryable network-style error). */
  failNext(error = new MonnifyError('Monnify request failed', undefined, undefined, true)) {
    this.nextError = error;
  }

  /** Changes what Monnify reports for a transaction. */
  setStatus(transactionReference: string, patch: Partial<TransactionStatus>) {
    const current = this.transactions.get(transactionReference);
    if (!current) throw new Error(`FakeMonnify: unknown transaction ${transactionReference}`);
    this.transactions.set(transactionReference, { ...current, ...patch });
  }

  /** Customer paid the full amount by card. */
  markPaid(transactionReference: string) {
    const current = this.transactions.get(transactionReference);
    if (!current) throw new Error(`FakeMonnify: unknown transaction ${transactionReference}`);
    this.setStatus(transactionReference, {
      paymentStatus: 'PAID',
      amountPaidKobo: current.totalPayableKobo ?? 0,
      paymentMethod: 'CARD',
      paidOn: new Date().toISOString(),
    });
  }

  private takeError() {
    if (this.down) throw new MonnifyError('Monnify request failed', undefined, undefined, true);
    const error = this.nextError;
    this.nextError = null;
    if (error) throw error;
  }

  async initTransaction(input: InitTransactionInput) {
    this.takeError();
    this.inits.push(input);
    this.counter += 1;
    const transactionReference = `MNFY|FAKE|${this.counter}`;
    this.transactions.set(transactionReference, {
      transactionReference,
      paymentReference: input.paymentReference,
      paymentStatus: 'PENDING',
      amountPaidKobo: 0,
      totalPayableKobo: input.amountKobo,
      currency: 'NGN',
      paymentMethod: null,
      paidOn: null,
    });
    return {
      transactionReference,
      paymentReference: input.paymentReference,
      checkoutUrl: `https://sandbox.monnify.test/checkout/${this.counter}`,
    };
  }

  async getTransactionStatus(transactionReference: string) {
    this.takeError();
    this.statusChecks.push(transactionReference);
    const status = this.transactions.get(transactionReference);
    if (!status) throw new MonnifyError('Monnify: transaction not found', 404);
    return { ...status };
  }

  async findTransactionByPaymentReference(paymentReference: string) {
    this.takeError();
    const status = [...this.transactions.values()].find(
      (t) => t.paymentReference === paymentReference,
    );
    if (!status) throw new MonnifyError('Monnify: transaction not found', 404);
    this.statusChecks.push(status.transactionReference);
    return { ...status };
  }

  async initiateRefund(input: RefundInput) {
    this.takeError();
    this.refunds.push(input);
    return { refundReference: input.refundReference, refundStatus: this.refundStatus };
  }

  verifySignature(rawBody: string | Buffer, signature: unknown) {
    return verifyMonnifySignature(rawBody, signature, FAKE_MONNIFY_SECRET);
  }
}
