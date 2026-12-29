'use client';

import { AlertCircle, Check } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type ComponentPropsWithRef,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

const base =
  'inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const variants = {
  primary: 'bg-forest-900 text-cream shadow-sm hover:bg-forest-700',
  secondary:
    'border border-forest-900/15 bg-white/90 text-ink shadow-sm hover:border-forest-900/25 hover:bg-cream-50',
  danger: 'border border-danger/40 bg-white/90 text-danger-ink hover:bg-danger/10',
  ghost: 'text-ink-muted hover:bg-forest-900/5 hover:text-ink',
  /** Main action placed on the green background, e.g. in a page header */
  cream: 'bg-cream text-forest-900 shadow-sm hover:bg-cream-50',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ComponentPropsWithRef<'button'> & { variant?: keyof typeof variants }) {
  return (
    <button type="button" className={`${base} ${variants[variant]} ${className}`} {...props} />
  );
}

/** Button look for links (e.g. <Link className={buttonClass('secondary')}>). */
export const buttonClass = (variant: keyof typeof variants = 'primary', extra = '') =>
  `${base} ${variants[variant]} ${extra}`;

export const inputClass =
  'w-full rounded-xl border border-forest-900/15 bg-white px-3 py-2 text-sm text-ink shadow-sm placeholder:text-stone-400 focus:border-forest-500 disabled:bg-stone-100 disabled:text-ink-muted';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ''}`} />;
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-xs text-ink-muted">{hint}</span>}
    </label>
  );
}

/** Accessible on/off switch. The knob shows a tick when on, so it isn't colour alone. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${
        checked ? 'border-forest-700 bg-forest-500' : 'border-stone-300 bg-stone-200'
      }`}
    >
      <span
        className={`inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      >
        {checked && <Check aria-hidden className="h-3 w-3 text-forest-700" strokeWidth={3} />}
      </span>
    </button>
  );
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex gap-2 whitespace-pre-line rounded-xl border border-danger/40 bg-[#fdf1f0] p-3 text-sm text-danger-ink"
    >
      <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{message}</div>
    </div>
  );
}

export function Spinner({ label = 'Loading…', onDark }: { label?: string; onDark?: boolean }) {
  return (
    <div
      className={`flex items-center gap-2 text-sm ${onDark ? 'text-cream' : 'text-ink-muted'}`}
      role="status"
    >
      <span
        className={`h-4 w-4 animate-spin rounded-full border-2 motion-reduce:animate-none ${
          onDark ? 'border-cream/30 border-t-cream' : 'border-forest-900/15 border-t-forest-500'
        }`}
      />
      {label}
    </div>
  );
}

export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="page-title text-2xl font-bold tracking-tight">{title}</h1>
      {actions && <div className="on-green flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Explanation under a page title, on the green background. */
export function PageIntro({ children }: { children: ReactNode }) {
  return <p className="on-green -mt-3 mb-6 max-w-2xl text-sm text-cream/90">{children}</p>;
}

/** "Nothing here" message in a light card, so it reads well on the background. */
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <GlassCard className="p-6">
      <p className="text-sm text-ink-muted">{children}</p>
    </GlassCard>
  );
}

/** Amber notice for something the manager should act on. Text, not colour, carries the meaning. */
export function WarningNote({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-warning/60 bg-[#fcf3dc] p-3 text-sm text-warning-ink ${className}`}
    >
      {children}
    </div>
  );
}

export type BadgeTone = 'green' | 'stone' | 'amber' | 'red';

const badgeTones: Record<BadgeTone, { pill: string; dot: string }> = {
  green: { pill: 'bg-success/15 text-success-ink', dot: 'bg-success' },
  stone: { pill: 'bg-forest-900/8 text-ink-muted', dot: 'bg-stone-400' },
  amber: { pill: 'bg-warning/25 text-warning-ink', dot: 'bg-warning' },
  red: { pill: 'bg-danger/12 text-danger-ink', dot: 'bg-danger' },
};

/** A status pill: the text says the status, the dot only adds colour. */
export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  const t = badgeTones[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${t.pill}`}
    >
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${t.dot}`} />
      {children}
    </span>
  );
}

type GlassVariant = 'default' | 'strong' | 'green';

/** Frosted card. Don't nest one inside another: use `panel-tint` for inner panels. */
export function GlassCard({
  variant = 'default',
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: GlassVariant }) {
  const extra =
    variant === 'strong' ? 'glass-card--strong' : variant === 'green' ? 'glass-card--green' : '';
  return <div className={`glass-card ${extra} ${className}`} {...props} />;
}

/** Placeholder shaped like the content that is loading. Purely visual. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

const noop = () => () => {};
/** true in the browser after hydration; false while server rendering. */
export function useIsClient() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

/**
 * Renders into document.body, outside every card. Needed for fixed overlays: a parent with
 * backdrop-filter, filter or transform would otherwise trap position: fixed inside it.
 */
export function BodyPortal({ children }: { children: ReactNode }) {
  const isClient = useIsClient();
  return isClient ? createPortal(children, document.body) : null;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keeps keyboard focus inside `ref` while mounted, closes on Escape, and gives focus back to
 * whatever had it before when it unmounts.
 */
export function useFocusTrap(
  ref: React.RefObject<HTMLElement | null>,
  onEscape: () => void,
  initialFocus?: React.RefObject<HTMLElement | null>,
) {
  const escapeRef = useRef(onEscape);
  useEffect(() => {
    escapeRef.current = onEscape;
  });

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = ref.current;
    (initialFocus?.current ?? root?.querySelector<HTMLElement>(FOCUSABLE))?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (!root) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        escapeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !root.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [ref, initialFocus]);
}

/** A small modal to double-check an important action before it happens. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <BodyPortal>
      <DialogBody
        title={title}
        confirmLabel={confirmLabel}
        busy={busy}
        onConfirm={onConfirm}
        onCancel={onCancel}
      >
        {children}
      </DialogBody>
    </BodyPortal>
  );
}

function DialogBody({
  title,
  children,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: Parameters<typeof ConfirmDialog>[0]) {
  const panelRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useFocusTrap(
    panelRef,
    () => {
      if (!busy) onCancel();
    },
    backRef,
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-forest-900/60 p-4">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="glass-card glass-card--strong w-full max-w-md space-y-4 p-6"
      >
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        <div id={bodyId} className="space-y-2 text-sm text-ink-muted">
          {children}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button ref={backRef} variant="secondary" disabled={busy} onClick={onCancel}>
            Go back
          </Button>
          <Button disabled={busy} onClick={onConfirm}>
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
