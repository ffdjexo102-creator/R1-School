import { useCallback, useEffect, useRef, useState } from 'react';

import { asyncReducer, idle, type AsyncAction, type AsyncState } from './async-state';

export interface UseAsyncResult<T> {
  state: AsyncState<T>;
  /** Run (or re-run) the task. `run` is stable across renders. */
  run: () => void;
  /** Cancel the in-flight task, if any. */
  cancel: () => void;
  /** Force loading state and re-run — used by the retry buttons. */
  retry: () => void;
  reset: () => void;
}

export interface UseAsyncOptions<T> {
  /** Predicate that maps a successful payload onto the `empty` state. */
  isEmpty?: (data: T) => boolean;
  /** Set false to skip the initial fetch (e.g. waiting for a required arg). */
  enabled?: boolean;
}

/**
 * Run an abortable async task and expose the shared AsyncState machine.
 *
 * The task receives the AbortSignal so a screen unmount, a refresh or an
 * explicit Cancel all stop real work (and, for generation endpoints, stop the
 * server-side LLM call the same way the web app does).
 */
export function useAsync<T>(
  task: (signal: AbortSignal) => Promise<T>,
  options: UseAsyncOptions<T> = {}
): UseAsyncResult<T> {
  const { isEmpty, enabled = true } = options;
  const [state, dispatch] = useState<AsyncState<T>>(() => idle<T>());
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const taskRef = useRef(task);
  const isEmptyRef = useRef(isEmpty);

  taskRef.current = task;
  isEmptyRef.current = isEmpty;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const run = useCallback(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: 'start' } as AsyncAction<T>);

    void taskRef.current(controller.signal).then(
      (data) => {
        if (!mountedRef.current || controller.signal.aborted) return;
        const predicate = isEmptyRef.current;
        if (predicate && predicate(data)) dispatch({ type: 'empty' });
        else dispatch({ type: 'resolve', data });
      },
      (error: unknown) => {
        if (!mountedRef.current || controller.signal.aborted) return;
        dispatch({ type: 'fail', error });
      }
    );
  }, []);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: 'reset' });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    run();
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [enabled, run]);

  return { state, run, cancel, retry: run, reset };
}