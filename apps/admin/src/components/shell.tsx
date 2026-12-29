'use client';

import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  Tags,
  UtensilsCrossed,
  X,
  type LucideIcon,
} from 'lucide-react';
import { LayoutGroup, motion } from 'motion/react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BodyPortal, useFocusTrap } from '@/components/ui';
import type { Profile, Role } from '@/lib/types';

export interface NavItem {
  href: string;
  label: string;
  roles: Role[];
  icon: LucideIcon;
}

export const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', roles: ['MANAGER'], icon: LayoutDashboard },
  {
    href: '/orders',
    label: 'Orders',
    roles: ['MANAGER', 'KITCHEN', 'DISPATCHER'],
    icon: ClipboardList,
  },
  { href: '/products', label: 'Products', roles: ['MANAGER'], icon: UtensilsCrossed },
  { href: '/categories', label: 'Categories', roles: ['MANAGER'], icon: Tags },
  { href: '/zones', label: 'Delivery zones', roles: ['MANAGER'], icon: MapPin },
  { href: '/review', label: 'Needs review', roles: ['MANAGER'], icon: ShieldAlert },
  { href: '/settings', label: 'Settings', roles: ['MANAGER'], icon: Settings },
];

/** Name at the top, so staff can see which kind of account they are using. */
export const TITLES: Partial<Record<Role, string>> = {
  MANAGER: 'Usekwu Grill Admin',
  KITCHEN: 'Usekwu Grill Kitchen',
  DISPATCHER: 'Usekwu Grill Dispatch',
};

const ROLE_LABELS: Record<Role, string> = {
  MANAGER: 'Manager',
  KITCHEN: 'Kitchen',
  DISPATCHER: 'Dispatch',
  RIDER: 'Rider',
  CUSTOMER: 'Customer',
};

export const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

// ── Collapsed sidebar, remembered on this device ──

const RAIL_KEY = 'usekwu.sidebar.collapsed';
const railListeners = new Set<() => void>();

function subscribeRail(listener: () => void) {
  railListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    railListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function useCollapsed(): [boolean, (next: boolean) => void] {
  const collapsed = useSyncExternalStore(
    subscribeRail,
    () => window.localStorage.getItem(RAIL_KEY) === '1',
    () => false,
  );
  const set = (next: boolean) => {
    window.localStorage.setItem(RAIL_KEY, next ? '1' : '0');
    railListeners.forEach((l) => l());
  };
  return [collapsed, set];
}

// ── Pieces ──

function Logo({ small }: { small?: boolean }) {
  return (
    <Image
      src="/logo.png"
      alt=""
      width={small ? 36 : 44}
      height={small ? 36 : 44}
      priority
      unoptimized // already a small 512 px file; skips the server-side image optimiser
      className="shrink-0 rounded-full ring-2 ring-cream/25"
    />
  );
}

function NavList({
  items,
  pathname,
  reviewCount,
  collapsed,
  groupId,
  onNavigate,
}: {
  items: NavItem[];
  pathname: string;
  reviewCount: number | null;
  collapsed: boolean;
  groupId: string;
  onNavigate?: () => void;
}) {
  return (
    <LayoutGroup id={groupId}>
      <ul className="space-y-1">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          const count = item.href === '/review' ? reviewCount : null;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                title={collapsed ? item.label : undefined}
                className={`relative flex items-center gap-3 rounded-full px-3 py-2.5 text-sm font-semibold transition-colors ${
                  collapsed ? 'justify-center' : ''
                } ${active ? 'text-forest-900' : 'text-cream/85 hover:bg-cream/10 hover:text-cream'}`}
              >
                {active && (
                  <motion.span
                    layoutId="nav-pill"
                    className="absolute inset-0 rounded-full bg-cream shadow-sm"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
                <Icon aria-hidden className="relative h-5 w-5 shrink-0" />
                {collapsed ? (
                  <span className="sr-only">{item.label}</span>
                ) : (
                  <span className="relative flex-1">{item.label}</span>
                )}
                {count !== null && count > 0 && (
                  <span
                    className={`relative rounded-full bg-ember px-2 text-xs font-bold leading-5 text-ink ${
                      collapsed ? 'absolute right-0.5 top-0.5 px-1.5 leading-4' : ''
                    }`}
                  >
                    {count}
                    <span className="sr-only"> need review</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </LayoutGroup>
  );
}

function AccountBlock({
  profile,
  collapsed,
  onSignOut,
}: {
  profile: Profile;
  collapsed: boolean;
  onSignOut: () => void;
}) {
  const who = profile.name ?? profile.email ?? 'Signed in';
  return (
    <div className={`panel-tint space-y-3 p-3 ${collapsed ? 'flex flex-col items-center' : ''}`}>
      {!collapsed && (
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold" title={who}>
            {who}
          </p>
          <span className="mt-1 inline-block rounded-full bg-cream/15 px-2 py-0.5 text-xs font-semibold text-cream">
            {ROLE_LABELS[profile.role]}
          </span>
        </div>
      )}
      <button
        type="button"
        onClick={onSignOut}
        title={collapsed ? 'Sign out' : undefined}
        className={`flex items-center gap-2 rounded-xl text-sm font-semibold text-cream/90 hover:bg-cream/10 hover:text-cream ${
          collapsed ? 'p-2' : 'w-full px-2 py-1.5'
        }`}
      >
        <LogOut aria-hidden className="h-4 w-4" />
        {collapsed ? <span className="sr-only">Sign out</span> : 'Sign out'}
      </button>
    </div>
  );
}

// ── Sidebar (desktop) and drawer (mobile) ──

interface ShellNavProps {
  profile: Profile;
  items: NavItem[];
  pathname: string;
  reviewCount: number | null;
  onSignOut: () => void;
}

export function Sidebar(props: ShellNavProps) {
  const [collapsed, setCollapsed] = useCollapsed();
  const title = TITLES[props.profile.role] ?? 'Usekwu Grill Staff';
  return (
    <aside
      className={`glass-card glass-card--green sticky top-4 m-4 mr-0 hidden h-[calc(100vh-2rem)] shrink-0 flex-col gap-6 p-4 transition-[width] duration-200 lg:flex ${
        collapsed ? 'w-[84px]' : 'w-64'
      }`}
    >
      <div className={`flex items-center gap-3 ${collapsed ? 'justify-center' : ''}`}>
        <Logo small={collapsed} />
        {!collapsed && <span className="text-sm font-bold leading-tight">{title}</span>}
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto">
        <NavList {...props} collapsed={collapsed} groupId="sidebar" />
      </nav>
      <AccountBlock profile={props.profile} collapsed={collapsed} onSignOut={props.onSignOut} />
      <button
        type="button"
        onClick={() => setCollapsed(!collapsed)}
        aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
        title={collapsed ? 'Expand menu' : 'Collapse menu'}
        className="flex items-center justify-center gap-2 rounded-xl py-1.5 text-xs font-semibold text-cream/75 hover:bg-cream/10 hover:text-cream"
      >
        {collapsed ? (
          <PanelLeftOpen aria-hidden className="h-4 w-4" />
        ) : (
          <>
            <PanelLeftClose aria-hidden className="h-4 w-4" /> Collapse
          </>
        )}
      </button>
    </aside>
  );
}

export function MobileMenuButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Open menu"
      className="on-green rounded-xl border border-cream/25 p-2 text-cream hover:bg-cream/10 lg:hidden"
    >
      <Menu aria-hidden className="h-5 w-5" />
    </button>
  );
}

/** Slide-over menu for small screens. Rendered in document.body so nothing can trap it. */
export function MobileDrawer({
  open,
  onClose,
  ...props
}: ShellNavProps & { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <BodyPortal>
      <DrawerPanel {...props} onClose={onClose} />
    </BodyPortal>
  );
}

function DrawerPanel({ onClose, ...props }: ShellNavProps & { onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef, onClose, closeRef);
  const title = TITLES[props.profile.role] ?? 'Usekwu Grill Staff';

  // Keep the page behind still while the menu is open
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <motion.div
        className="absolute inset-0 bg-forest-900/60"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onClick={onClose}
        aria-hidden
      />
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        initial={{ x: -320 }}
        animate={{ x: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 40 }}
        className="glass-card--green absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col gap-6 rounded-r-[24px] p-4 shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <Logo />
          <span className="flex-1 text-sm font-bold leading-tight">{title}</span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="rounded-xl p-2 text-cream hover:bg-cream/10"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto">
          <NavList {...props} collapsed={false} groupId="drawer" onNavigate={onClose} />
        </nav>
        <AccountBlock profile={props.profile} collapsed={false} onSignOut={props.onSignOut} />
      </motion.div>
    </div>
  );
}

// ── Top bar ──

const LAGOS = 'Africa/Lagos';
const hourFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: LAGOS,
  hour: 'numeric',
  hourCycle: 'h23',
});
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: LAGOS,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function greetingFor(now: Date) {
  const hour = Number(hourFormat.format(now));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Greeting by Port Harcourt time, whatever the device's clock zone. */
export function TopBar({ profile, onOpenMenu }: { profile: Profile; onOpenMenu: () => void }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const firstName = profile.name?.trim().split(/\s+/)[0];

  return (
    <header className="on-green flex items-center gap-3 text-cream">
      <MobileMenuButton onOpen={onOpenMenu} />
      <div className="min-w-0">
        <p className="truncate text-lg font-bold">
          {greetingFor(now)}
          {firstName ? `, ${firstName}` : ''}
        </p>
        <p className="text-sm text-cream/80">{dateFormat.format(now)}</p>
      </div>
    </header>
  );
}
