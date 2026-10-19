/**
 * A deliberately tiny async-state model shared by every screen.
 *
 * The five states map 1:1 onto the states the mobile brief requires screens to
 * render: loading skeleton, success, empty, error + retry (and `idle` before
 * the first request). It is a pure reducer so the transitions are unit-tested
 * without mounting any React Native component.
 */

export type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'empty' }
  | { status: 'error'; error: unknown };

export type AsyncAction<T> =
  | { type: 'start' }
  | { type: 'resolve'; data: T }
  | { type: 'empty' }
  | { type: 'fail'; error: unknown }
  | { type: 'reset' };

export const idle = <T>(): AsyncState<T> => ({ status: 'idle' });
export const loading = <T>(): AsyncState<T> => ({ status: 'loading' });
export const isEmptyState = <T>(state: AsyncState<T>): boolean => state.status === 'empty';

export function asyncReducer<T>(state: AsyncState<T>, action: AsyncAction<T>): AsyncState<T> {
  switch (action.type) {
    case 'start':
      return { status: 'loading' };
    case 'resolve':
      return { status: 'success', data: action.data };
    case 'empty':
      return { status: 'empty' };
    case 'fail':
      return { status: 'error', error: action.error };
    case 'reset':
      return { status: 'idle' };
    default:
      return state;
  }
}

/** Build a `resolve`/`empty` action from data plus a caller-supplied predicate. */
export function resolveAction<T>(data: T, isEmpty: (value: T) => boolean): AsyncAction<T> {
  return isEmpty(data) ? { type: 'empty' } : { type: 'resolve', data };
}

export function isEmptyArray(value: unknown): boolean {
  return Array.isArray(value) && value.length === 0;
}

/** Empty when a paginated payload has no items in its primary array field. */
export function isEmptyPage(items: unknown): boolean {
  return isEmptyArray(items);
}

/** Narrowing helper for screens that branch on the status string. */
export function isBusy<T>(state: AsyncState<T>): boolean {
  return state.status === 'loading';
}

export function dataOr<T>(state: AsyncState<T>, fallback: T): T {
  return state.status === 'success' ? state.data : fallback;
}

/**
 * Cancel-vs-failure classification used by screens that surface a "stopped"
 * message instead of an error banner when the user aborts generation.
 */
export function isCancelledState(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      (((error as { kind?: string }).kind === 'cancelled') || (error as { name?: string }).name === 'AbortError')
  );
}