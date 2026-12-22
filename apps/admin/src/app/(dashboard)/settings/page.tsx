'use client';

import { type FormEvent, useState } from 'react';
import { Button, ErrorBox, Field, Input, PageHeader, Spinner } from '@/components/ui';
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
      {!data && !error && <Spinner />}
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
  const set = (field: keyof TransferAccount) => (e: { target: { value: string } }) => {
    setDone(false);
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (
      current &&
      !window.confirm('Customers will be told to send money to the new account. Save?')
    )
      return;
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
    }
  }

  return (
    <form
      onSubmit={save}
      className="max-w-lg space-y-4 rounded-xl border border-stone-200 bg-white p-5"
    >
      <div>
        <h2 className="font-semibold">Bank transfer account (POS)</h2>
        <p className="text-sm text-stone-600">
          Customers who choose bank transfer see these details in the app. Double-check them: money
          sent to a wrong account is hard to get back.
        </p>
      </div>
      {!current && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          Not set yet: customers can only pay by card until you save these.
        </p>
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
        {done && <span className="text-sm text-green-700">Saved</span>}
      </div>
    </form>
  );
}
