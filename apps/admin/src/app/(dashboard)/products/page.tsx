'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  Badge,
  Button,
  buttonClass,
  ConfirmDialog,
  EmptyState,
  ErrorBox,
  GlassCard,
  PageHeader,
  PageIntro,
  Skeleton,
  Toggle,
  inputClass,
} from '@/components/ui';
import { apiFetch, describeError } from '@/lib/api';
import { formatNaira } from '@/lib/money';
import type { Category, Product } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

export default function ProductsPage() {
  const [categoryId, setCategoryId] = useState('');
  const categories = useLoad(() =>
    apiFetch<{ categories: Category[] }>('/admin/categories').then((r) => r.categories),
  );
  const products = useLoad(
    () =>
      apiFetch<{ products: Product[] }>(
        `/admin/products${categoryId ? `?categoryId=${encodeURIComponent(categoryId)}` : ''}`,
      ).then((r) => r.products),
    [categoryId],
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);

  async function run(id: string, action: () => Promise<unknown>) {
    setBusyId(id);
    setActionError(null);
    try {
      await action();
      products.reload();
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      setBusyId(null);
    }
  }

  function remove(product: Product) {
    void run(product.id, () => apiFetch(`/admin/products/${product.id}`, 'DELETE')).finally(() =>
      setDeleting(null),
    );
  }

  const noCategories = categories.data?.length === 0;

  return (
    <>
      <PageHeader
        title="Products"
        actions={
          noCategories ? undefined : (
            <Link href="/products/new" className={buttonClass('cream')}>
              <Plus aria-hidden className="h-4 w-4" />
              New product
            </Link>
          )
        }
      />

      {noCategories && (
        <PageIntro>
          Create a{' '}
          <Link href="/categories" className="font-semibold text-cream underline">
            category
          </Link>{' '}
          first, then add products to it.
        </PageIntro>
      )}

      <div className="mb-4 max-w-xs">
        <select
          aria-label="Filter by category"
          className={inputClass}
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <ErrorBox message={products.error ?? categories.error ?? actionError} />
      {products.loading && !products.data && (
        <GlassCard variant="strong" className="space-y-3 p-5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </GlassCard>
      )}

      {products.data && products.data.length === 0 && (
        <EmptyState>No products here yet.</EmptyState>
      )}

      {products.data && products.data.length > 0 && (
        <GlassCard variant="strong" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-forest-900/10 text-left text-ink-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Product</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Sizes &amp; prices</th>
                  <th className="px-4 py-3 font-semibold">Available</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-forest-900/10">
                {products.data.map((product) => (
                  <tr
                    key={product.id}
                    className={product.isAvailable ? '' : 'bg-forest-900/[0.03] text-ink-muted'}
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">{product.name}</div>
                      {product.addOns.length > 0 && (
                        <div className="text-xs text-ink-muted">
                          {product.addOns.length} add-on{product.addOns.length === 1 ? '' : 's'}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">{product.category.name}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {product.variants.map((v) => (
                          <span
                            key={v.id}
                            className={`rounded-lg border px-1.5 py-0.5 text-xs ${
                              v.isAvailable
                                ? 'border-forest-900/15 bg-white'
                                : 'border-dashed border-stone-300 line-through'
                            }`}
                          >
                            {v.name} {formatNaira(v.priceKobo)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Toggle
                          label={product.isAvailable ? 'Mark unavailable' : 'Mark available'}
                          checked={product.isAvailable}
                          disabled={busyId === product.id}
                          onChange={(isAvailable) =>
                            void run(product.id, () =>
                              apiFetch(`/admin/products/${product.id}`, 'PATCH', { isAvailable }),
                            )
                          }
                        />
                        <Badge tone={product.isAvailable ? 'green' : 'stone'}>
                          {product.isAvailable ? 'On menu' : 'Hidden'}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Link href={`/products/${product.id}`} className={buttonClass('secondary')}>
                          Edit
                        </Link>
                        <Button
                          variant="danger"
                          disabled={busyId === product.id}
                          onClick={() => setDeleting(product)}
                        >
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete "${deleting.name}" and all its sizes and add-ons?`}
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
