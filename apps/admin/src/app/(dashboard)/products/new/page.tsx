'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProductForm } from '@/components/product-form';
import { ErrorBox, PageHeader, PageIntro, Spinner } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import type { Category } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

export default function NewProductPage() {
  const router = useRouter();
  const { data: categories, error } = useLoad(() =>
    apiFetch<{ categories: Category[] }>('/admin/categories').then((r) => r.categories),
  );

  return (
    <>
      <PageHeader title="New product" />
      <ErrorBox message={error} />
      {!categories && !error && <Spinner onDark />}
      {categories?.length === 0 && (
        <PageIntro>
          Create a{' '}
          <Link href="/categories" className="font-semibold text-cream underline">
            category
          </Link>{' '}
          first.
        </PageIntro>
      )}
      {categories && categories.length > 0 && (
        <ProductForm
          categories={categories}
          submitLabel="Create product"
          onCancel={() => router.push('/products')}
          onSubmit={async (payload) => {
            await apiFetch('/admin/products', 'POST', payload);
            router.push('/products');
          }}
        />
      )}
    </>
  );
}
