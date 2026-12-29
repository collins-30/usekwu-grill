'use client';

import { MotionConfig } from 'motion/react';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Reveal } from '@/components/motion';
import { isActive, MobileDrawer, NAV, Sidebar, TopBar } from '@/components/shell';
import { Button, ErrorBox, Spinner } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { ReviewPayment } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

/**
 * Staff-only shell: managers see everything, kitchen and dispatchers only Orders. This is a
 * convenience gate for the UI; the API enforces roles on every /admin request regardless.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { status, profile, error, signOut, retry } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const nav = NAV.filter((item) => profile && item.roles.includes(profile.role));
  const allowed = nav.some((item) => isActive(pathname, item.href));
  const isManager = status === 'ready' && profile?.role === 'MANAGER';
  const reviewCount = useReviewCount(isManager, pathname);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
    // e.g. kitchen staff opening /products: send them to the page they can use
    else if (status === 'ready' && !allowed) router.replace('/orders');
  }, [status, allowed, router]);

  if (status === 'loading' || status === 'signedOut' || (status === 'ready' && !allowed)) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner onDark />
      </div>
    );
  }

  if (status === 'forbidden' || status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="glass-card glass-card--strong w-full max-w-md space-y-4 p-8">
          <Image
            src="/logo.png"
            alt=""
            width={56}
            height={56}
            unoptimized
            className="rounded-full"
          />
          <h1 className="text-xl font-bold">
            {status === 'forbidden' ? 'Staff only' : 'Could not load your account'}
          </h1>
          {status === 'forbidden' ? (
            <p className="text-sm text-ink-muted">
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

  if (!profile) return null;
  const shellProps = {
    profile,
    items: nav,
    pathname,
    reviewCount,
    onSignOut: () => void signOut(),
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen">
        <Sidebar {...shellProps} />
        <MobileDrawer {...shellProps} open={menuOpen} onClose={() => setMenuOpen(false)} />
        <div className="min-w-0 flex-1">
          <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 lg:px-8">
            <TopBar profile={profile} onOpenMenu={() => setMenuOpen(true)} />
            <main>
              {/* Each page rises in once on arrival; the dashboard staggers its own cards. */}
              {pathname === '/dashboard' ? children : <Reveal key={pathname}>{children}</Reveal>}
            </main>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}

/**
 * How many payments need a manager's review. Only managers may call this endpoint, so others
 * never ask. Refreshed on every page change and once a minute while the tab is visible.
 */
function useReviewCount(enabled: boolean, pathname: string): number | null {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') setTick((t) => t + 1);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [enabled]);

  const { data } = useLoad(
    () =>
      enabled
        ? apiFetch<{ payments: ReviewPayment[] }>('/admin/payments/review').then(
            (r) => r.payments.length,
          )
        : Promise.resolve(null),
    [enabled ? 1 : 0, pathname, tick],
  );
  return enabled ? data : null;
}
