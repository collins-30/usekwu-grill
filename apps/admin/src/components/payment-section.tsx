'use client';

import { type FormEvent, useState } from 'react';
import { Badge, Button, ConfirmDialog, ErrorBox, Field, GlassCard, Input } from '@/components/ui';
import { apiFetch, describeError } from '@/lib/api';
import { formatNaira, parseNairaToKobo } from '@/lib/money';
import { formatDateTime } from '@/lib/orders';
import {
  PAYMENT_EVENT_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  paymentStatusTone,
  personName,
  PROBLEM_EVENTS,
} from '@/lib/payments';
import {
  isManagerPayment,
  type ManagerPayment,
  type OrderDetail,
  type StaffPayment,
} from '@/lib/types';

/** Payment card on the order page. Kitchen and dispatch see it read-only. */
export function PaymentSection({
  order,
  onChanged,
}: {
  order: OrderDetail;
  onChanged: () => void;
}) {
  const payments = order.payments;
  const managerView = payments.length > 0 && payments.every(isManagerPayment);
  const pendingTransfer =
    order.status === 'PENDING_PAYMENT' &&
    payments.some((p) => p.method === 'TRANSFER' && p.status === 'PENDING');

  return (
    <GlassCard variant="strong" className="space-y-4 p-5">
      <h2 className="text-base font-bold">Payment</h2>
      {payments.length === 0 && <p className="text-ink-muted">The customer has not paid yet.</p>}
      {managerView ? (
        <>
          {pendingTransfer && <ConfirmTransferForm order={order} onDone={onChanged} />}
          <ul className="space-y-4">
            {[...(payments as ManagerPayment[])].reverse().map((payment) => (
              <li key={payment.id}>
                <ManagerPaymentView payment={payment} onChanged={onChanged} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <ul className="space-y-2">
          {[...(payments as StaffPayment[])].reverse().map((payment) => (
            <li key={payment.id} className="flex flex-wrap items-center gap-2">
              <span>{PAYMENT_METHOD_LABELS[payment.method]}</span>
              <Badge tone={paymentStatusTone(payment.status)}>
                {PAYMENT_STATUS_LABELS[payment.status]}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-ink-muted">{label}:</dt>
      <dd className="break-all font-mono text-xs leading-5">{value}</dd>
    </div>
  );
}

/** One payment attempt with its references, problems, actions and full log. */
export function ManagerPaymentView({
  payment,
  onChanged,
}: {
  payment: ManagerPayment;
  onChanged: () => void;
}) {
  return (
    <div className="panel-tint space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{PAYMENT_METHOD_LABELS[payment.method]}</span>
        <Badge tone={paymentStatusTone(payment.status)}>
          {PAYMENT_STATUS_LABELS[payment.status]}
        </Badge>
        {payment.needsReview && <Badge tone="red">Needs review</Badge>}
        <span className="ml-auto font-semibold">{formatNaira(payment.amountKobo)}</span>
      </div>

      <dl className="space-y-1">
        <Row label="Our reference" value={payment.paymentReference} />
        <Row label="Monnify reference" value={payment.providerRef} />
        <Row label="POS receipt" value={payment.posReceiptRef} />
        {payment.confirmedAt && (
          <p className="text-ink-muted">
            Confirmed {formatDateTime(payment.confirmedAt)}
            {payment.confirmedBy && ` by ${personName(payment.confirmedBy)}`}
          </p>
        )}
        {payment.failureReason && <p className="text-danger-ink">{payment.failureReason}</p>}
        {payment.reviewNote && (
          <p className="text-ink-muted">
            Review note ({personName(payment.reviewedBy)}
            {payment.reviewedAt && `, ${formatDateTime(payment.reviewedAt)}`}): {payment.reviewNote}
          </p>
        )}
      </dl>

      <PaymentActions payment={payment} onChanged={onChanged} />

      <details>
        <summary className="cursor-pointer font-semibold text-forest-700">
          Payment log ({payment.events.length})
        </summary>
        <ol className="mt-2 space-y-2 border-l-2 border-forest-900/15 pl-3">
          {payment.events.map((event) => (
            <li key={event.id}>
              <p
                className={
                  PROBLEM_EVENTS.has(event.type) ? 'font-medium text-danger-ink' : 'font-medium'
                }
              >
                {PAYMENT_EVENT_LABELS[event.type]}
                {event.amountKobo !== null && ` · ${formatNaira(event.amountKobo)}`}
                {event.posReceiptRef && ` · receipt ${event.posReceiptRef}`}
              </p>
              <p className="text-xs text-ink-muted">
                {formatDateTime(event.createdAt)} · {personName(event.actor)}
              </p>
              {event.note && <p className="text-ink-muted">{event.note}</p>}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

/** "Mark reviewed" with a note, and "Refund" for late card payments. Managers only. */
export function PaymentActions({
  payment,
  onChanged,
}: {
  payment: ManagerPayment;
  onChanged: () => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRefund, setConfirmRefund] = useState(false);
  const canRefund = payment.refundBlockedBecause === null;
  if (!payment.needsReview && !canRefund) return null;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
      setConfirmRefund(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-forest-900/10 bg-white p-3">
      <ErrorBox message={error} />
      {payment.needsReview && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void run(() =>
              apiFetch(`/admin/payments/${payment.id}/review`, 'POST', { note: note.trim() }),
            );
          }}
        >
          <div className="min-w-56 flex-1">
            <Field
              label="What did you do?"
              hint="Kept with the payment, e.g. “Called customer, refunded”"
            >
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            </Field>
          </div>
          <Button type="submit" variant="secondary" disabled={busy || note.trim().length < 3}>
            Mark reviewed
          </Button>
        </form>
      )}
      {canRefund && (
        <Button variant="danger" disabled={busy} onClick={() => setConfirmRefund(true)}>
          Refund {formatNaira(payment.amountKobo)} to the customer
        </Button>
      )}
      {confirmRefund && (
        <ConfirmDialog
          title="Refund this card payment?"
          confirmLabel="Yes, refund"
          busy={busy}
          onCancel={() => setConfirmRefund(false)}
          onConfirm={() =>
            void run(() => apiFetch(`/admin/payments/${payment.id}/refund`, 'POST', {}))
          }
        >
          <p>
            <strong>{formatNaira(payment.amountKobo)}</strong> goes back to the customer’s card
            through Monnify. This can’t be undone.
          </p>
          <p className="font-mono text-xs">{payment.providerRef}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

/** PAY-02: the manager types what is on the POS receipt; a dialog repeats it before saving. */
function ConfirmTransferForm({ order, onDone }: { order: OrderDetail; onDone: () => void }) {
  const [ref, setRef] = useState('');
  const [amount, setAmount] = useState('');
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountKobo = parseNairaToKobo(amount);
  const cleanRef = ref.replace(/\s+/g, '').toUpperCase();

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/admin/orders/${order.id}/confirm-transfer`, 'POST', {
        posReceiptRef: cleanRef,
        amountKobo,
      });
      onDone();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
      setChecking(false);
    }
  }

  return (
    <form
      className="space-y-3 rounded-2xl border border-warning/60 bg-[#fcf3dc] p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setChecking(true);
      }}
    >
      <p className="font-semibold text-warning-ink">
        Waiting for a bank transfer of {formatNaira(order.totalKobo)}. Confirm it only when the POS
        shows the money has arrived.
      </p>
      <ErrorBox message={error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="POS receipt reference" hint="Exactly as printed on the receipt">
          <Input value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Amount on the receipt (₦)">
          <Input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
          />
        </Field>
      </div>
      {amount && amountKobo === null && (
        <p className="text-danger-ink">Enter an amount like 2500</p>
      )}
      <Button type="submit" disabled={busy || cleanRef.length < 4 || amountKobo === null}>
        Confirm transfer
      </Button>
      {checking && amountKobo !== null && (
        <ConfirmDialog
          title={`Confirm payment for order #${order.number}?`}
          confirmLabel="Yes, confirm"
          busy={busy}
          onCancel={() => setChecking(false)}
          onConfirm={() => void confirm()}
        >
          <p>Check these against the POS receipt:</p>
          <dl className="panel-tint space-y-1 p-3">
            <div className="flex justify-between gap-4">
              <dt>Receipt reference</dt>
              <dd className="font-mono font-semibold">{cleanRef}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Amount</dt>
              <dd className="font-semibold tabular-nums">{formatNaira(amountKobo)}</dd>
            </div>
          </dl>
          {amountKobo !== order.totalKobo && (
            <p className="text-danger-ink">
              This is not the order total ({formatNaira(order.totalKobo)}). The order will not be
              confirmed.
            </p>
          )}
          <p>The order goes to the kitchen. A receipt can only be used once.</p>
        </ConfirmDialog>
      )}
    </form>
  );
}
