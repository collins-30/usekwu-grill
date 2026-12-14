'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, ErrorBox, PageHeader, Spinner, Toggle, inputClass } from '@/components/ui';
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
    if (!window.confirm(`Delete "${product.name}" and all its sizes and add-ons?`)) return;
    void run(product.id, () => apiFetch(`/admin/products/${product.id}`, 'DELETE'));
  }

  const noCategories = categories.data?.length === 0;

  return (
    <>
      <PageHeader
        title="Products"
        actions={
          noCategories ? undefined : (
            <Link
              href="/products/new"
              className="rounded-md bg-brand-500 px-3 py-2 text-sm font-medium text-white hover:bg-brand-600"
            >
              New product
            </Link>
          )
        }
      />

      {noCategories && (
        <p className="mb-4 text-sm text-stone-600">
          Create a{' '}
          <Link href="/categories" className="text-brand-600 underline">
            category
          </Link>{' '}
          first, then add products to it.
        </p>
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
      {products.loading && !products.data && <Spinner />}

      {products.data && products.data.length === 0 && (
        <p className="text-sm text-stone-500">No products here yet.</p>
      )}

      {products.data && products.data.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-stone-50 text-left text-stone-600">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Sizes &amp; prices</th>
                <th className="px-4 py-3 font-medium">Available</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {products.data.map((product) => (
                <tr
                  key={product.id}
                  className={product.isAvailable ? '' : 'bg-stone-50 text-stone-500'}
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-stone-900">{product.name}</div>
                    {product.addOns.length > 0 && (
                      <div className="text-xs text-stone-500">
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
                          className={`rounded border px-1.5 py-0.5 text-xs ${
                            v.isAvailable
                              ? 'border-stone-300'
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
                      <Link
                        href={`/products/${product.id}`}
                        className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-100"
                      >
                        Edit
                      </Link>
                      <Button
                        variant="danger"
                        disabled={busyId === product.id}
                        onClick={() => remove(product)}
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
      )}
    </>
  );
}
