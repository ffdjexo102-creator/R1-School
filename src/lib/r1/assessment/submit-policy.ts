/**
 * Duplicate-submission policy (spec §12.6).
 *
 * Two concurrent submits can race: both read the attempt as 'in_progress',
 * the first stores + finalizes, and the second's `r1_store_responses` /
 * `r1_finalize_attempt` RPC is then refused — the SECURITY DEFINER functions
 * raise 42501 ('Attempt not found or not in progress') or 55000 when the
 * attempt is no longer active. Surfacing a hard 500 ('Failed to store
 * responses') for that race is exactly the failure the mission reports.
 *
 * When the refused attempt has actually completed, the retry replays the
 * success response the client is still waiting for. Any other refusal is a
 * genuine error and must stay a 500.
 */

/** Error codes the SECURITY DEFINER RPCs raise for an attempt that is no
 *  longer in_progress (42501) or otherwise cannot be finalized (55000). */
export const ATTEMPT_NOT_ACTIVE_ERROR_CODES = ['42501', '55000'] as const;

export function isAttemptNotActiveErrorCode(code: string | null | undefined): boolean {
  return (
    code === '42501' || code === '55000'
  );
}

/** True when a refused store/finalize should replay the completion success:
 *  the RPC rejected the request because the attempt already completed. */
export function shouldReplayCompletedAttempt(
  errorCode: string | null | undefined,
  attemptStatus: string | null | undefined
): boolean {
  return isAttemptNotActiveErrorCode(errorCode) && attemptStatus === 'completed';
}