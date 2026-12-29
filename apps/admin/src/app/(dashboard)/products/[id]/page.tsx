'use client';

import { useParams, useRouter } from 'next/navigation';
import { ProductForm } from '@/components/product-form';
import { ErrorBox, PageHeader, Spinner } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import type { Category, Product } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error } = useLoad(
    () =>
      Promise.all([
        apiFetch<{ product: Product }>(`/admin/products/${id}`),
        apiFetch<{ categories: Category[] }>('/admin/categories'),
      ]).then(([p, c]) => ({ product: p.product, categories: c.categories })),
    [id],
  );

  return (
    <>
      <PageHeader title={data ? `Edit: ${data.product.name}` : 'Edit product'} />
      <ErrorBox message={error} />
      {!data && !error && <Spinner onDark />}
      {data && (
        <ProductForm
          // remount when a different product loads so the form state resets
          key={data.product.id}
          categories={data.categories}
          initial={data.product}
          submitLabel="Save changes"
          onCancel={() => router.push('/products')}
          onSubmit={async (payload) => {
            // Sends the full variant/add-on lists: existing rows keep their id, removed rows are deleted
            await apiFetch(`/admin/products/${id}`, 'PATCH', payload);
            router.push('/products');
          }}
        />
      )}
    </>
  );
}
