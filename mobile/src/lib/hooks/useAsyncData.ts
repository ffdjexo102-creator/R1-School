/**
 * useAsyncData — the one data-fetching primitive for screens.
 *
 * Wraps any async function (a Supabase query, an API call) in loading / data /
 * error / refreshing state with cancellation, so screens never hand-roll that
 * state machine. It integrates with the network provider: when the device is
 * offline a failure is reported as the `offline` kind rather than a generic
 * error, which is what lets `StateView kind="offline"` be accurate.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { AppError, describeForLog, isAbort, isNetworkFailure, kindForStatus } from '@/lib/api/errors';
import { useNetwork } from '@/lib/net/network';

export interface AsyncData<T> {
  data: T | null;
  error: AppError | null;
  /** True during the first load (no data yet). */
  loading: boolean;
  /** True during a manual refresh while data is already shown. */
  refreshing: boolean;
  /** Re-run the fetcher. */
  reload: () => void;
  /** Replace the in-memory value (e.g. after an optimistic update). */
  setData: (value: T | null) => void;
}

export interface UseAsyncDataOptions<T> {
  /** Value to show before the first fetch resolves. */
  initial?: T | null;
  /** When false the fetcher is not run (e.g. waiting on auth). Default true. */
  enabled?: boolean;
}

/** Pure: turn anything thrown by a fetcher into an AppError. */
export function toAppError(error: unknown, offline: boolean): AppError {
  if (error instanceof AppError) {
    // A network-layer failure is more useful described as "offline" when the
    // device itself reports no connection.
    if (offline && (error.kind === 'offline' || error.kind === 'unknown')) {
      return new AppError('offline', { detail: error.message });
    }
    return error;
  }
  if (isAbort(error)) return new AppError('unknown', { detail: 'aborted' });
  if (isNetworkFailure(error)) {
    // A request that never reached the server is a connectivity problem from the
    // caller's point of view, whether or not the device itself reports offline.
    return new AppError('offline', { detail: describeForLog(error) });
  }
  const status = (error as { status?: number } | null)?.status;
  if (typeof status === 'number') {
    return new AppError(kindForStatus(status), { status, detail: describeForLog(error) });
  }
  return new AppError('unknown', { detail: describeForLog(error) });
}

export function useAsyncData<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
  options: UseAsyncDataOptions<T> = {},
): AsyncData<T> {
  const { initial = null, enabled = true } = options;
  const { isOnline } = useNetwork();

  const [data, setData] = useState<T | null>(initial);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);

  const runIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const onlineRef = useRef(isOnline);

  // Keep the ref current for `run` (which must not re-create on connectivity
  // changes) without writing to a ref during render.
  useEffect(() => {
    onlineRef.current = isOnline;
  }, [isOnline]);

  const run = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const runId = ++runIdRef.current;
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const result = await fetcher(controller.signal);
        if (runIdRef.current !== runId) return;
        setData(result);
      } catch (thrown) {
        if (runIdRef.current !== runId) return;
        setError(toAppError(thrown, !onlineRef.current));
      } finally {
        if (runIdRef.current === runId) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    // The fetcher is intentionally excluded: callers pass an inline closure and
    // drive re-runs with `deps`, matching the exhaustive-deps idiom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (!enabled) return;
    // A fetch is a genuine external-system subscription: the hook must enter the
    // loading state as soon as the request starts, and `run` raises that flag
    // synchronously (idempotent with the initial `useState(enabled)` value, so
    // the common mount path cascades nothing). The rule cannot see through the
    // callback; the update is deliberate.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void run('initial');
    return () => controllerRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);

  const reload = useCallback(() => {
    void run('refresh');
  }, [run]);

  // Derived, so disabling the hook never needs a setState inside the effect.
  return { data, error, loading: enabled && loading, refreshing, reload, setData };
}