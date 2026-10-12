// ─── Server-side access decisions ──────────────────────────────────────────
// The client receives an `AccessVerdict`; the playback/upload/purchase routes
// call `assertVideoAccess` and abort before minting anything. Access is never
// inferred client-side from the price alone.

import type { AccessReason, AccessVerdict, MediaKind, PurchaseStatus, VideoStatus } from './types';

export interface AccessInput {
  /** Plan id of the current viewer (PLAN_RANK order), null when signed out. */
  planId: string | null;
  /** Whether the viewer already holds a completed purchase. */
  hasPurchase: boolean;
  /** Whether the viewer is the video owner. */
  isOwner: boolean;
  /** Whether the viewer has an admin/super_admin role. */
  isAdmin: boolean;
  /** Plan id that unlocks the paid video (cheapest paid plan). */
  requiredPlanId: string;
  /** Plan ids ordered cheapest → most expensive, for rank comparison. */
  planRankAscending: readonly string[];
}

/** Free videos: every published video is watchable by any signed-in user. */
export function resolveFreeVideoAccess(): AccessVerdict {
  return { allowed: true, reason: 'allowed_free' };
}

/**
 * Paid video access. Order of precedence (most specific first):
 *   owner / admin → always allowed
 *   completed purchase → allowed
 *   subscription whose rank ≥ required plan → allowed
 *   otherwise → purchase_required
 */
export function resolvePaidVideoAccess(input: AccessInput): AccessVerdict {
  if (input.isOwner) return { allowed: true, reason: 'allowed_owner' };
  if (input.isAdmin) return { allowed: true, reason: 'allowed_admin' };
  if (input.hasPurchase) return { allowed: true, reason: 'allowed_purchase' };

  if (input.planId) {
    const viewerRank = input.planRankAscending.indexOf(input.planId);
    const requiredRank = input.planRankAscending.indexOf(input.requiredPlanId);
    // A plan missing from the rank list is treated as free: it never unlocks.
    if (viewerRank >= 0 && requiredRank >= 0 && viewerRank >= requiredRank) {
      return { allowed: true, reason: 'allowed_subscription' };
    }
  }

  return { allowed: false, reason: 'purchase_required' };
}

/** Combine publication status with the per-mode rules above. */
export function resolveVideoAccess(
  video: { status: VideoStatus; mediaKind: MediaKind; accessMode: 'free' | 'paid' },
  input: AccessInput
): AccessVerdict {
  if (video.status !== 'published') {
    // Owners and admins may preview anything.
    if (input.isOwner || input.isAdmin) {
      return { allowed: true, reason: input.isOwner ? 'allowed_owner' : 'allowed_admin' };
    }
    return { allowed: false, reason: 'not_published' };
  }

  if (video.mediaKind === 'external') return { allowed: true, reason: 'allowed_free' };
  return video.accessMode === 'paid'
    ? resolvePaidVideoAccess(input)
    : resolveFreeVideoAccess();
}

/** Map a verdict reason to an HTTP-ish status for route handlers. */
export function statusForReason(reason: AccessReason): number {
  switch (reason) {
    case 'purchase_required':
      return 402;
    case 'not_published':
    case 'unavailable':
      return 404;
    default:
      return 200;
  }
}

/** Human-readable code returned to the client alongside `reason`. */
export function errorCodeForReason(reason: AccessReason): string | null {
  switch (reason) {
    case 'purchase_required':
      return 'purchase_required';
    case 'not_published':
      return 'video_not_found';
    case 'unavailable':
      return 'video_unavailable';
    default:
      return null;
  }
}

/** Purchase statuses that grant access (mirrors the SQL access check). */
export const ACCESS_GRANTING_PURCHASE_STATUSES: readonly PurchaseStatus[] = ['completed'];
