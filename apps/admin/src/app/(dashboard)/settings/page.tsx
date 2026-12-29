'use client';

import { CheckCircle2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import {
  Button,
  ConfirmDialog,
  ErrorBox,
  Field,
  GlassCard,
  Input,
  PageHeader,
  Skeleton,
  WarningNote,
} from '@/components/ui';
import { apiFetch, describeError } from '@/lib/api';
import type { TransferAccount } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

/** The POS bank account customers transfer to. Shown in the app exactly as saved here. */
export default function SettingsPage() {
  const { data, error } = useLoad(() =>
    apiFetch<{ account: TransferAccount | null }>('/admin/payment-settings/transfer'),
  );

  return (
    <>
      <PageHeader title="Settings" />
      <ErrorBox message={error} />
      {!data && !error && (
        <GlassCard variant="strong" className="max-w-lg space-y-4 p-5">
          <Skeleton className="h-6 w-56" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </GlassCard>
      )}
      {data && <AccountForm key={JSON.stringify(data.account)} saved={data.account} />}
    </>
  );
}

function AccountForm({ saved }: { saved: TransferAccount | null }) {
  const [form, setForm] = useState<TransferAccount>(
    saved ?? { bankName: '', accountName: '', accountNumber: '' },
  );
  const [current, setCurrent] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const set = (field: keyof TransferAccount) => (e: { target: { value: string } }) => {
    setDone(false);
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    // Changing an account that is already live needs a second look first
    if (current) setConfirming(true);
    else void save();
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const { account } = await apiFetch<{ account: TransferAccount }>(
        '/admin/payment-settings/transfer',
        'PUT',
        form,
      );
      setCurrent(account);
      setForm(account);
      setDone(true);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <GlassCard variant="strong" className="max-w-lg p-5">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <h2 className="text-base font-bold">Bank transfer account (POS)</h2>
          <p className="text-sm text-ink-muted">
            Customers who choose bank transfer see these details in the app. Double-check them:
            money sent to a wrong account is hard to get back.
          </p>
        </div>
        {!current && (
          <WarningNote>
            Not set yet: customers can only pay by card until you save these.
          </WarningNote>
        )}
        <ErrorBox message={error} />
        <Field label="Bank name">
          <Input value={form.bankName} onChange={set('bankName')} placeholder="Moniepoint MFB" />
        </Field>
        <Field label="Account name">
          <Input value={form.accountName} onChange={set('accountName')} />
        </Field>
        <Field label="Account number" hint="10 digits">
          <Input
            value={form.accountNumber}
            onChange={set('accountNumber')}
            inputMode="numeric"
            maxLength={13}
          />
        </Field>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
          {done && (
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-success-ink">
              <CheckCircle2 aria-hidden className="h-4 w-4" /> Saved
            </span>
          )}
        </div>
      </form>
      {confirming && (
        <ConfirmDialog
          title="Customers will be told to send money to the new account. Save?"
          confirmLabel="Save"
          busy={busy}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void save()}
        >
          {null}
        </ConfirmDialog>
      )}
    </GlassCard>
  );
}
