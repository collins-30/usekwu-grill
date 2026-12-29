'use client';

import { useState } from 'react';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBox,
  Field,
  GlassCard,
  Input,
  PageHeader,
  PageIntro,
  Skeleton,
  Toggle,
  WarningNote,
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
  const [deleting, setDeleting] = useState<DeliveryZone | null>(null);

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
    void run(zone.id, () => apiFetch(`/admin/delivery-zones/${zone.id}`, 'DELETE')).finally(() =>
      setDeleting(null),
    );
  }

  const freeActive = data?.filter((z) => z.isActive && z.feeKobo === 0) ?? [];
  const activeCount = data?.filter((z) => z.isActive).length ?? 0;

  return (
    <>
      <PageHeader title="Delivery zones" />
      <PageIntro>
        Port Harcourt areas customers can choose at checkout. Only <strong>active</strong> zones are
        offered, and each charges its own delivery fee.
      </PageIntro>

      <GlassCard variant="strong" className="mb-8 p-5">
        <h2 className="mb-3 text-base font-bold">Add a zone</h2>
        <ZoneForm
          initial={emptyDraft}
          submitLabel="Add zone"
          onSubmit={async (draft) => {
            await apiFetch('/admin/delivery-zones', 'POST', toPayload(draft));
            reload();
          }}
        />
        <p className="mt-2 text-xs text-ink-muted">
          New zones start active. Switch a zone off to stop offering it.
        </p>
      </GlassCard>

      {freeActive.length > 0 && (
        <WarningNote className="mb-4">
          {freeActive.length === 1 ? '1 active zone has' : `${freeActive.length} active zones have`}{' '}
          a ₦0 delivery fee, so customers there pay nothing for delivery. Set a fee or switch the
          zone off.
        </WarningNote>
      )}

      <ErrorBox message={error ?? actionError} />
      {loading && !data && (
        <GlassCard variant="strong" className="space-y-3 p-5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </GlassCard>
      )}

      {data && data.length === 0 && (
        <EmptyState>No delivery zones yet. Add your first one above.</EmptyState>
      )}

      {data && data.length > 0 && (
        <>
          <p className="on-green mb-2 text-sm text-cream/90">
            {activeCount} of {data.length} zones active
          </p>
          <GlassCard variant="strong" className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-forest-900/10 text-left text-ink-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Area</th>
                  <th className="px-4 py-3 font-semibold">Fee</th>
                  <th className="px-4 py-3 font-semibold">Order</th>
                  <th className="px-4 py-3 font-semibold">Active</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-forest-900/10">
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
                    <tr
                      key={zone.id}
                      className={zone.isActive ? '' : 'bg-forest-900/[0.03] text-ink-muted'}
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{zone.name}</span>
                          {zone.isActive && zone.feeKobo === 0 && (
                            <Badge tone="amber">₦0 fee</Badge>
                          )}
                          {!zone.isActive && <Badge tone="stone">Inactive</Badge>}
                        </div>
                        {inUse(zone) && <p className="text-xs text-ink-muted">{usage(zone)}</p>}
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
                            onClick={() => setDeleting(zone)}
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
          </GlassCard>
        </>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete the zone "${deleting.name}"?`}
          confirmLabel="Delete"
          busy={busyId === deleting.id}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove(deleting)}
        >
          {null}
        </ConfirmDialog>
      )}
    </>
  );
}
