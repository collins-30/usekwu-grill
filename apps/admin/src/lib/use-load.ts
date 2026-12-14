'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError } from './api';

interface LoadState<T> {
  key: string | null; // which request this data/error belongs to
  data: T | null;
  error: string | null;
}

/**
 * Loads data on mount, whenever `deps` change, and when `reload()` is called.
 * Old data stays visible while a reload is in flight.
 */
export function useLoad<T>(load: () => Promise<T>, deps: readonly (string | number)[] = []) {
  const [version, setVersion] = useState(0);
  const key = JSON.stringify([...deps, version]);
  const [state, setState] = useState<LoadState<T>>({ key: null, data: null, error: null });

  // Always call the latest `load` without making it an effect dependency
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let cancelled = false;
    loadRef.current().then(
      (data) => {
        if (!cancelled) setState({ key, data, error: null });
      },
      (err: unknown) => {
        if (!cancelled) setState((prev) => ({ key, data: prev.data, error: describeError(err) }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data: state.data, error: state.error, loading: state.key !== key, reload };
}
