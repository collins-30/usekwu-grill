'use client';

import { useState } from 'react';
import {
  Badge,
  Button,
  ErrorBox,
  Field,
  Input,
  PageHeader,
  Spinner,
  Toggle,
} from '@/components/ui';
import { apiFetch, describeError } from '@/lib/api';
import { formatNaira, koboToInput, parseNairaToKobo } from '@/lib/money';
import type { DeliveryZone } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

interface Draft {
  name: string;
  fee: string;
  sortOrder: string;
}

const emptyDraft: Draft = { name: '', fee: '', sortOrder: '0' };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const inUse = (zone: DeliveryZone) => zone.orderCount > 0 || zone.addressCount > 0;
const usage = (zone: DeliveryZone) =>
  'Used by ' +
  [
    zone.orderCount > 0 && plural(zone.orderCount, 'order'),
    zone.addressCount > 0 && plural(zone.addressCount, 'saved address'),
  ]
    .filter(Boolean)
    .join(' and ');

function toPayload(draft: Draft) {
  const feeKobo = parseNairaToKobo(draft.fee);
  if (feeKobo === null) throw new Error('Enter the delivery fee in naira, e.g. 1500');
  return {
    name: draft.name.trim(),
    feeKobo,
    sortOrder: Number.parseInt(draft.sortOrder, 10) || 0,
  };
}

function ZoneForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: Draft;
  submitLabel: string;
  onSubmit: (draft: Draft) => Promise<void>;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit(draft);
      setDraft(initial);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[3fr_2fr_6rem]">
        <Field label="Area name">
          <Input
            required
            maxLength={100}
            placeholder="e.g. Rumuola"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </Field>
        <Field label="Delivery fee (₦)">
          <Input
            required
            inputMode="decimal"
            placeholder="e.g. 1500"
            value={draft.fee}
            onChange={(e) => setDraft({ ...draft, fee: e.target.value })}
          />
        </Field>
        <Field label="Order" hint="Lower first">
          <Input
            type="number"
            min={0}
            value={draft.sortOrder}
            onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })}
          />
        </Field>
      </div>
      <ErrorBox message={error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || !draft.name.trim() || !draft.fee.trim()}>
          {saving ? 'Saving…' : submitLabel}
        </Button>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export default function ZonesPage() {
  const { data, error, loading, reload } = useLoad(() =>
    apiFetch<{ zones: DeliveryZone[] }>('/admin/delivery-zones').then((r) => r.zones),
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function run(id: string, action: () => Promise<unknown>) {
    setBusyId(id);
    setActionError(null);
    try {
      await action();
      reload();
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      setBusyId(null);
    }
  }

  function remove(zone: DeliveryZone) {
    if (!window.confirm(`Delete the zone "${zone.name}"?`)) return;
    void run(zone.id, () => apiFetch(`/admin/delivery-zones/${zone.id}`, 'DELETE'));
  }

  const freeActive = data?.filter((z) => z.isActive && z.feeKobo === 0) ?? [];
  const activeCount = data?.filter((z) => z.isActive).length ?? 0;

  return (
    <>
      <PageHeader title="Delivery zones" />
      <p className="-mt-4 mb-6 text-sm text-stone-600">
        Port Harcourt areas customers can choose at checkout. Only <strong>active</strong> zones are
        offered, and each charges its own delivery fee.
      </p>

      <section className="mb-8 rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="mb-3 font-medium">Add a zone</h2>
        <ZoneForm
          initial={emptyDraft}
          submitLabel="Add zone"
          onSubmit={async (draft) => {
            await apiFetch('/admin/delivery-zones', 'POST', toPayload(draft));
            reload();
          }}
        />
        <p className="mt-2 text-xs text-stone-500">
          New zones start active. Switch a zone off to stop offering it.
        </p>
      </section>

      {freeActive.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {freeActive.length === 1 ? '1 active zone has' : `${freeActive.length} active zones have`}{' '}
          a ₦0 delivery fee, so customers there pay nothing for delivery. Set a fee or switch the
          zone off.
        </div>
      )}

      <ErrorBox message={error ?? actionError} />
      {loading && !data && <Spinner />}

      {data && data.length === 0 && (
        <p className="text-sm text-stone-500">No delivery zones yet. Add your first one above.</p>
      )}

      {data && data.length > 0 && (
        <>
          <p className="mb-2 text-sm text-stone-500">
            {activeCount} of {data.length} zones active
          </p>
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-left text-stone-600">
                <tr>
                  <th className="px-4 py-2 font-medium">Area</th>
                  <th className="px-4 py-2 font-medium">Fee</th>
                  <th className="px-4 py-2 font-medium">Order</th>
                  <th className="px-4 py-2 font-medium">Active</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {data.map((zone) =>
                  editingId === zone.id ? (
                    <tr key={zone.id}>
                      <td colSpan={5} className="p-4">
                        <ZoneForm
                          initial={{
                            name: zone.name,
                            fee: koboToInput(zone.feeKobo),
                            sortOrder: String(zone.sortOrder),
                          }}
                          submitLabel="Save"
                          onCancel={() => setEditingId(null)}
                          onSubmit={async (draft) => {
                            await apiFetch(
                              `/admin/delivery-zones/${zone.id}`,
                              'PATCH',
                              toPayload(draft),
                            );
                            setEditingId(null);
                            reload();
                          }}
                        />
                      </td>
                    </tr>
                  ) : (
                    <tr key={zone.id} className={zone.isActive ? '' : 'text-stone-500'}>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{zone.name}</span>
                          {zone.isActive && zone.feeKobo === 0 && (
                            <Badge tone="amber">₦0 fee</Badge>
                          )}
                          {!zone.isActive && <Badge tone="stone">Inactive</Badge>}
                        </div>
                        {inUse(zone) && <p className="text-xs text-stone-500">{usage(zone)}</p>}
                      </td>
                      <td className="px-4 py-3 tabular-nums">{formatNaira(zone.feeKobo)}</td>
                      <td className="px-4 py-3 tabular-nums">{zone.sortOrder}</td>
                      <td className="px-4 py-3">
                        <Toggle
                          label={zone.isActive ? 'Deactivate zone' : 'Activate zone'}
                          checked={zone.isActive}
                          disabled={busyId === zone.id}
                          onChange={(isActive) =>
                            void run(zone.id, () =>
                              apiFetch(`/admin/delivery-zones/${zone.id}`, 'PATCH', { isActive }),
                            )
                          }
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <Button variant="secondary" onClick={() => setEditingId(zone.id)}>
                            Edit
                          </Button>
                          <Button
                            variant="danger"
                            disabled={busyId === zone.id || inUse(zone)}
                            title={
                              inUse(zone) ? 'In use: deactivate it instead' : 'Delete this zone'
                            }
                            onClick={() => remove(zone)}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
