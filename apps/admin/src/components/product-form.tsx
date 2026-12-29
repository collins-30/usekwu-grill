'use client';

import { useState } from 'react';
import { Button, ErrorBox, Field, Input, Toggle, inputClass } from '@/components/ui';
import { describeError } from '@/lib/api';
import { koboToInput, parseNairaToKobo } from '@/lib/money';
import type { Category, Product, ProductOption } from '@/lib/types';

interface OptionRow {
  key: string; // stable React key, also for new rows without an id
  id?: string;
  name: string;
  price: string; // naira, as typed
  isAvailable: boolean;
}

export interface ProductPayload {
  categoryId: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isAvailable: boolean;
  variants: {
    id?: string;
    name: string;
    priceKobo: number;
    sortOrder: number;
    isAvailable: boolean;
  }[];
  addOns: {
    id?: string;
    name: string;
    priceKobo: number;
    sortOrder: number;
    isAvailable: boolean;
  }[];
}

let nextKey = 0;
const newKey = () => `new-${nextKey++}`;

const toRow = (o: ProductOption): OptionRow => ({
  key: o.id,
  id: o.id,
  name: o.name,
  price: koboToInput(o.priceKobo),
  isAvailable: o.isAvailable,
});
const blankRow = (name = ''): OptionRow => ({ key: newKey(), name, price: '', isAvailable: true });

function OptionsEditor({
  title,
  hint,
  rows,
  onChange,
  addLabel,
  minRows,
}: {
  title: string;
  hint: string;
  rows: OptionRow[];
  onChange: (rows: OptionRow[]) => void;
  addLabel: string;
  minRows: number;
}) {
  const update = (key: string, patch: Partial<OptionRow>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (index: number, delta: number) => {
    const next = [...rows];
    const [row] = next.splice(index, 1);
    next.splice(index + delta, 0, row!);
    onChange(next);
  };

  return (
    <fieldset className="glass-card glass-card--strong space-y-3 p-5">
      <legend className="float-left mb-1 w-full text-base font-bold">{title}</legend>
      <p className="clear-both text-sm text-ink-muted">{hint}</p>
      {rows.length === 0 && <p className="text-sm text-stone-400">None.</p>}
      {rows.map((row, index) => (
        <div key={row.key} className="flex flex-wrap items-center gap-2">
          <input
            aria-label={`${title} name`}
            placeholder="Name, e.g. Large"
            className={`${inputClass} min-w-40 flex-1`}
            maxLength={100}
            value={row.name}
            onChange={(e) => update(row.key, { name: e.target.value })}
          />
          <div className="relative w-36">
            <span className="pointer-events-none absolute top-2 left-3 text-sm text-stone-500">
              ₦
            </span>
            <input
              aria-label={`${title} price in naira`}
              placeholder="0"
              inputMode="decimal"
              className={`${inputClass} pl-7`}
              value={row.price}
              onChange={(e) => update(row.key, { price: e.target.value })}
            />
          </div>
          <Toggle
            label={row.isAvailable ? 'Available' : 'Unavailable'}
            checked={row.isAvailable}
            onChange={(isAvailable) => update(row.key, { isAvailable })}
          />
          <Button
            variant="ghost"
            aria-label="Move up"
            disabled={index === 0}
            onClick={() => move(index, -1)}
          >
            ↑
          </Button>
          <Button
            variant="ghost"
            aria-label="Move down"
            disabled={index === rows.length - 1}
            onClick={() => move(index, 1)}
          >
            ↓
          </Button>
          <Button
            variant="danger"
            disabled={rows.length <= minRows}
            onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
          >
            Remove
          </Button>
        </div>
      ))}
      <Button variant="secondary" onClick={() => onChange([...rows, blankRow()])}>
        + {addLabel}
      </Button>
    </fieldset>
  );
}

function rowsToPayload(rows: OptionRow[], kind: string): ProductPayload['variants'] {
  return rows.map((row, index) => {
    const name = row.name.trim();
    if (!name) throw new Error(`Every ${kind} needs a name.`);
    const priceKobo = parseNairaToKobo(row.price);
    if (priceKobo === null)
      throw new Error(`Enter a valid price for ${kind} "${name}" (e.g. 1500).`);
    return {
      ...(row.id ? { id: row.id } : {}),
      name,
      priceKobo,
      sortOrder: index,
      isAvailable: row.isAvailable,
    };
  });
}

export function ProductForm({
  categories,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  categories: Category[];
  initial?: Product;
  submitLabel: string;
  onSubmit: (payload: ProductPayload) => Promise<void>;
  onCancel: () => void;
}) {
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? categories[0]?.id ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? '');
  const [sortOrder, setSortOrder] = useState(String(initial?.sortOrder ?? 0));
  const [isAvailable, setIsAvailable] = useState(initial?.isAvailable ?? true);
  const [variants, setVariants] = useState<OptionRow[]>(
    initial ? initial.variants.map(toRow) : [blankRow('Regular')],
  );
  const [addOns, setAddOns] = useState<OptionRow[]>(initial ? initial.addOns.map(toRow) : []);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    let payload: ProductPayload;
    try {
      if (variants.length === 0) throw new Error('Add at least one size/variant.');
      payload = {
        categoryId,
        name: name.trim(),
        description: description.trim() || null,
        imageUrl: imageUrl.trim() || null,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
        isAvailable,
        variants: rowsToPayload(variants, 'variant'),
        addOns: rowsToPayload(addOns, 'add-on'),
      };
    } catch (err) {
      setError(describeError(err));
      return;
    }

    setSaving(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(describeError(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <section className="glass-card glass-card--strong grid gap-4 p-5 sm:grid-cols-2">
        <Field label="Name">
          <Input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Category">
          <select
            required
            className={inputClass}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Description (optional)">
            <textarea
              className={inputClass}
              rows={2}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Image URL (optional)" hint="https://… link to a photo">
          <Input type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
        </Field>
        <Field label="Order within category" hint="Lower numbers show first">
          <Input
            type="number"
            min={0}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          />
        </Field>
        <div className="flex items-center gap-3">
          <Toggle label="Available on the menu" checked={isAvailable} onChange={setIsAvailable} />
          <span className="text-sm">
            {isAvailable ? 'Available on the menu' : 'Hidden from the menu'}
          </span>
        </div>
      </section>

      <OptionsEditor
        title="Sizes / variants"
        hint="Each size has its own price, e.g. Small / Large or 50cl / 1 litre. At least one is required."
        rows={variants}
        onChange={setVariants}
        addLabel="Add size"
        minRows={1}
      />

      <OptionsEditor
        title="Add-ons"
        hint="Optional extras customers can add, e.g. Extra chicken."
        rows={addOns}
        onChange={setAddOns}
        addLabel="Add add-on"
        minRows={0}
      />

      <div className="glass-card glass-card--strong space-y-3 p-4">
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : submitLabel}
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  );
}
