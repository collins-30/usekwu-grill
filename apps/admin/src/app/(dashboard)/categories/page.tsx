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
import type { Category } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

interface Draft {
  name: string;
  description: string;
  sortOrder: string;
}

const emptyDraft: Draft = { name: '', description: '', sortOrder: '0' };

function toPayload(draft: Draft) {
  return {
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    sortOrder: Number.parseInt(draft.sortOrder, 10) || 0,
  };
}

function CategoryForm({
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
      <div className="grid gap-3 sm:grid-cols-[2fr_3fr_6rem]">
        <Field label="Name">
          <Input
            required
            maxLength={100}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </Field>
        <Field label="Description (optional)">
          <Input
            maxLength={500}
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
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
        <Button type="submit" disabled={saving || !draft.name.trim()}>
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

export default function CategoriesPage() {
  const { data, error, loading, reload } = useLoad(() =>
    apiFetch<{ categories: Category[] }>('/admin/categories').then((r) => r.categories),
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

  function remove(category: Category) {
    if (!window.confirm(`Delete the category "${category.name}"?`)) return;
    void run(category.id, () => apiFetch(`/admin/categories/${category.id}`, 'DELETE'));
  }

  return (
    <>
      <PageHeader title="Categories" />

      <section className="mb-8 rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="mb-3 font-medium">Add a category</h2>
        <CategoryForm
          initial={emptyDraft}
          submitLabel="Add category"
          onSubmit={async (draft) => {
            await apiFetch('/admin/categories', 'POST', toPayload(draft));
            reload();
          }}
        />
      </section>

      <ErrorBox message={error ?? actionError} />
      {loading && !data && <Spinner />}

      {data && data.length === 0 && (
        <p className="text-sm text-stone-500">No categories yet. Add your first one above.</p>
      )}

      {data && data.length > 0 && (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
          {data.map((category) => (
            <li key={category.id} className="p-4">
              {editingId === category.id ? (
                <CategoryForm
                  initial={{
                    name: category.name,
                    description: category.description ?? '',
                    sortOrder: String(category.sortOrder),
                  }}
                  submitLabel="Save"
                  onCancel={() => setEditingId(null)}
                  onSubmit={async (draft) => {
                    await apiFetch(`/admin/categories/${category.id}`, 'PATCH', toPayload(draft));
                    setEditingId(null);
                    reload();
                  }}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{category.name}</span>
                      <Badge tone={category.isAvailable ? 'green' : 'stone'}>
                        {category.isAvailable ? 'Visible' : 'Hidden'}
                      </Badge>
                    </div>
                    <p className="text-sm text-stone-500">
                      {category.productCount} product{category.productCount === 1 ? '' : 's'} ·
                      order {category.sortOrder}
                      {category.description ? ` · ${category.description}` : ''}
                    </p>
                  </div>
                  <Toggle
                    label={category.isAvailable ? 'Hide category' : 'Show category'}
                    checked={category.isAvailable}
                    disabled={busyId === category.id}
                    onChange={(isAvailable) =>
                      void run(category.id, () =>
                        apiFetch(`/admin/categories/${category.id}`, 'PATCH', { isAvailable }),
                      )
                    }
                  />
                  <Button variant="secondary" onClick={() => setEditingId(category.id)}>
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busyId === category.id || category.productCount > 0}
                    title={
                      category.productCount > 0
                        ? 'Move or delete its products first'
                        : 'Delete this category'
                    }
                    onClick={() => remove(category)}
                  >
                    Delete
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
