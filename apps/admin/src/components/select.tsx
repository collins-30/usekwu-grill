'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { BodyPortal } from './ui';

export interface SelectOption {
  value: string;
  label: string;
}

const LIST_MAX_HEIGHT = 288; // px, about 8 rows
const GAP = 6;

/**
 * A drop-down that replaces <select>. The browser draws a native select's list itself, at its
 * own size (wider than the field on some screens). This list is always exactly as wide as the
 * field and stays inside the window, opening upwards when there is no room below.
 *
 * Keyboard: Enter, Space or the arrow keys open it; arrows, Home, End and typing a letter move;
 * Enter or Space picks; Escape or Tab closes.
 */
export function Select({
  value,
  onChange,
  options,
  'aria-label': ariaLabel,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  'aria-label'?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
  }>();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const selected = options.find((o) => o.value === value);

  // Place the list under (or above) the field, and follow it on scroll and resize.
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const button = buttonRef.current;
      if (!button) return;
      const r = button.getBoundingClientRect();
      const below = window.innerHeight - r.bottom;
      const openUp = below < Math.min(LIST_MAX_HEIGHT, options.length * 40 + 12) && r.top > below;
      setPlace(
        openUp
          ? { left: r.left, width: r.width, bottom: window.innerHeight - r.top + GAP }
          : { left: r.left, width: r.width, top: r.bottom + GAP },
      );
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, options.length]);

  // Focus the list when it opens, and close it on a click anywhere else.
  useEffect(() => {
    if (!open) return;
    listRef.current?.focus({ preventScroll: true });
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!listRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Keep the highlighted option in view.
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);

  const show = () => {
    setActive(selectedIndex);
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };
  const pick = (index: number) => {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    close();
  };

  const onButtonKey = (e: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      show();
    }
  };

  const onListKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const keys: Record<string, () => void> = {
      ArrowDown: () => setActive((i) => Math.min(last, i + 1)),
      ArrowUp: () => setActive((i) => Math.max(0, i - 1)),
      Home: () => setActive(0),
      End: () => setActive(last),
      Enter: () => pick(active),
      ' ': () => pick(active),
      Escape: () => close(),
    };
    if (e.key === 'Tab') {
      close(false);
      return;
    }
    const action = keys[e.key];
    if (action) {
      e.preventDefault();
      action();
      return;
    }
    // Typing a letter jumps to the next option that starts with it.
    if (e.key.length === 1) {
      const letter = e.key.toLowerCase();
      for (let step = 1; step <= options.length; step++) {
        const i = (active + step) % options.length;
        if (options[i].label.toLowerCase().startsWith(letter)) {
          setActive(i);
          break;
        }
      }
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        onClick={() => (open ? close() : show())}
        onKeyDown={onButtonKey}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border border-forest-900/15 bg-white px-3 py-2 text-left text-sm text-ink shadow-sm hover:border-forest-900/25 ${className}`}
      >
        <span className="truncate">{selected?.label ?? ''}</span>
        <ChevronDown
          aria-hidden
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && place && (
        <BodyPortal>
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-label={ariaLabel}
            aria-activedescendant={`${listId}-${active}`}
            onKeyDown={onListKey}
            style={{
              position: 'fixed',
              left: place.left,
              width: place.width,
              top: place.top,
              bottom: place.bottom,
              maxHeight: LIST_MAX_HEIGHT,
            }}
            className="glass-card glass-card--strong z-50 overflow-y-auto rounded-2xl p-1.5 outline-none"
          >
            {options.map((option, i) => {
              const isSelected = option.value === value;
              return (
                <li
                  key={option.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={isSelected}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => pick(i)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm ${
                    i === active ? 'bg-forest-900 text-cream' : 'text-ink'
                  } ${isSelected ? 'font-semibold' : ''}`}
                >
                  <span className="min-w-0 break-words">{option.label}</span>
                  {isSelected && <Check aria-hidden className="h-4 w-4 shrink-0" />}
                </li>
              );
            })}
          </ul>
        </BodyPortal>
      )}
    </>
  );
}
