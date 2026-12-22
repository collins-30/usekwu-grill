'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Button, ErrorBox, Spinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { Role } from '@/lib/types';

const NAV: { href: string; label: string; roles: Role[] }[] = [
  { href: '/orders', label: 'Orders', roles: ['MANAGER', 'KITCHEN', 'DISPATCHER'] },
  { href: '/products', label: 'Products', roles: ['MANAGER'] },
  { href: '/categories', label: 'Categories', roles: ['MANAGER'] },
  { href: '/zones', label: 'Delivery zones', roles: ['MANAGER'] },
  { href: '/review', label: 'Needs review', roles: ['MANAGER'] },
  { href: '/settings', label: 'Settings', roles: ['MANAGER'] },
];

/** Name at the top, so staff can see which kind of account they are using. */
const TITLES: Partial<Record<Role, string>> = {
  MANAGER: 'Usekwu Grill Admin',
  KITCHEN: 'Usekwu Grill Kitchen',
  DISPATCHER: 'Usekwu Grill Dispatch',
};

/**
 * Staff-only shell: managers see everything, kitchen and dispatchers only Orders. This is a
 * convenience gate for the UI; the API enforces roles on every /admin request regardless.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { status, profile, error, signOut, retry } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const nav = NAV.filter((item) => profile && item.roles.includes(profile.role));
  const allowed = nav.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
    // e.g. kitchen staff opening /products: send them to the page they can use
    else if (status === 'ready' && !allowed) router.replace('/orders');
  }, [status, allowed, router]);

  if (status === 'loading' || status === 'signedOut' || (status === 'ready' && !allowed)) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (status === 'forbidden' || status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-stone-200 bg-white p-8 shadow-sm">
          <h1 className="text-lg font-semibold">
            {status === 'forbidden' ? 'Staff only' : 'Could not load your account'}
          </h1>
          {status === 'forbidden' ? (
            <p className="text-sm text-stone-600">
              {profile?.email} is signed in as <strong>{profile?.role}</strong>. Ask a manager to
              give this account a staff role.
            </p>
          ) : (
            <ErrorBox message={error} />
          )}
          <div className="flex gap-2">
            {status === 'error' && <Button onClick={retry}>Try again</Button>}
            <Button variant="secondary" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <span className="font-semibold text-brand-600">
              {(profile && TITLES[profile.role]) ?? 'Usekwu Grill Staff'}
            </span>
            <nav className="flex flex-wrap gap-1">
              {nav.map((item) => {
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                      active ? 'bg-brand-50 text-brand-700' : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm text-stone-600">
            <span className="hidden sm:inline">{profile?.email}</span>
            <Button variant="secondary" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
