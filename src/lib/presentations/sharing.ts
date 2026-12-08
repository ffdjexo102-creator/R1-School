// ─── R1 Presentation Studio: link-sharing model ─────────────────────────────
// Canva-style semantics with document-embedded storage (see schema.ts):
//
//   visibility: 'private' — owner only, link dead even with the token.
//               'link'    — anyone with the unguessable token link gets the
//                           assigned linkRole.
//   linkRole:   'view'    — present/read only.
//               'comment' — view + add comments/notes. Never edits content.
//               'edit'    — view + comment + modify the document.
//
// Enforcement is ALWAYS server-side: owner routes check creator_id, and the
// /api/shared/* routes validate the token against the stored secret with the
// service client and then apply the role gate per endpoint. The frontend
// mirrors the role for UX only and must never be trusted.
//
// The token is returned exclusively to the owner. Public payloads carry
// { visibility, linkRole } without the secret, and never owner identity.

import type { DeckComment, Presentation, ShareRole, Sharing } from './schema';
import { MAX_DECK_COMMENTS } from './schema';
import { SITE_URL } from '@/lib/site-config';

/**
 * Web Crypto UUID (Node 19+ API routes and all browsers). No node:crypto
 * import: this module ships to the client too (role gating for UX).
 */
function uuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  // Unreachable in practice (Node 19+, modern browsers); non-secure fallback
  // only so token/comment ids never collide by accident.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export const SHARE_ROLES: ShareRole[] = ['view', 'comment', 'edit'];

export function isShareRole(v: unknown): v is ShareRole {
  return v === 'view' || v === 'comment' || v === 'edit';
}

/**
 * Unguessable 64-hex-char link secret.
 *
 * LEGACY: kept so documents shared before the hashed-token migration still
 * validate. New share links are minted server-side by
 * `newPublicToken()` (32 random bytes, base64url) and are never stored in
 * the clear - see `share-token-server.ts`.
 */
export function newShareToken(): string {
  return `${uuid().replace(/-/g, '')}${uuid().replace(/-/g, '')}`;
}

/**
 * The public route of a shared presentation. One canonical path for every
 * deployment (Vercel, Cloudflare Workers / OpenNext, desktop preview).
 */
export const PUBLIC_SHARE_PATH_PREFIX = '/presentation/share';

/** The public path of a share secret. */
export function publicSharePath(token: string): string {
  return `${PUBLIC_SHARE_PATH_PREFIX}/${encodeURIComponent(token)}`;
}

/**
 * The absolute public URL of a share secret.
 *
 * The origin is NEVER hardcoded: the running origin wins (so previews and
 * every deployment target produce a working link) and the application's
 * configured canonical origin (`NEXT_PUBLIC_APP_URL`) is the fallback.
 */
export function publicShareUrl(token: string, origin?: string): string {
  const isDesktopWindow =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { r1Desktop?: { isDesktop?: boolean } }).r1Desktop?.isDesktop);
  const base = (
    origin ??
    (typeof window !== 'undefined' && !isDesktopWindow ? window.location.origin : SITE_URL)
  ).replace(/\/+$/, '');
  return `${base}${publicSharePath(token)}`;
}

export function getSharing(doc: Pick<Presentation, 'sharing'>): Sharing {
  return doc.sharing ?? { visibility: 'private', linkRole: 'view', updatedAt: '' };
}

/** True when the stored secret matches and link sharing is enabled. */
export function isValidShareToken(doc: Pick<Presentation, 'sharing'>, token: unknown): boolean {
  if (typeof token !== 'string' || token.length < 16) return false;
  const s = getSharing(doc);
  return s.visibility === 'link' && typeof s.token === 'string' && s.token.length >= 16 && s.token === token;
}

export function canView(role: ShareRole): boolean {
  return role === 'view' || role === 'comment' || role === 'edit';
}

export function canComment(role: ShareRole): boolean {
  return role === 'comment' || role === 'edit';
}

export function canEdit(role: ShareRole): boolean {
  return role === 'edit';
}

export interface PublicSharing {
  visibility: 'private' | 'link';
  linkRole: ShareRole;
}

/** Sharing block safe to send to link holders: role without the secret. */
export function publicSharing(doc: Pick<Presentation, 'sharing'>): PublicSharing {
  const s = getSharing(doc);
  return { visibility: s.visibility, linkRole: s.linkRole };
}

/**
 * Document safe to send to link holders: no secret, no owner identity.
 *
 * The secret, its hash, the share row id and the revocation timestamp are
 * ALL stripped: a link holder learns the content, never how it is addressed
 * inside the database and never who owns it.
 */
export function publicDocument(doc: Presentation): Presentation {
  const s = getSharing(doc);
  return {
    ...doc,
    ownerId: '',
    sharing: { visibility: s.visibility, linkRole: s.linkRole, updatedAt: s.updatedAt ?? '' },
  };
}

export interface NewCommentInput {
  body: unknown;
  author: unknown;
  slideId?: unknown;
}

function cleanAuthor(author: unknown): string | null {
  if (typeof author !== 'string') return null;
  const name = author.trim().replace(/\s+/g, ' ').slice(0, 80);
  return name.length > 0 ? name : null;
}

/**
 * Validate + normalize a comment submission. Returns the comment to store,
 * or an error message when the submission is unusable. Pure: callers persist.
 */
export function buildComment(input: NewCommentInput, fallbackAuthor: string | null): { comment?: DeckComment; error?: string } {
  if (typeof input.body !== 'string' || input.body.trim().length === 0) {
    return { error: 'Comment text is required.' };
  }
  const body = input.body.trim().slice(0, 2000);
  const author = cleanAuthor(input.author) ?? (fallbackAuthor ? cleanAuthor(fallbackAuthor) : null);
  if (!author) return { error: 'A display name is required.' };
  let slideId: string | undefined;
  if (typeof input.slideId === 'string' && input.slideId.trim()) {
    slideId = input.slideId.trim().slice(0, 80);
  }
  return {
    comment: {
      id: `c-${uuid().slice(0, 8)}`,
      ...(slideId ? { slideId } : {}),
      author,
      body,
      createdAt: new Date().toISOString(),
    },
  };
}

/** Append a comment, keeping the newest MAX_DECK_COMMENTS (FIFO on overflow). */
export function appendComment(comments: DeckComment[], comment: DeckComment): DeckComment[] {
  const next = [...comments, comment];
  return next.length > MAX_DECK_COMMENTS ? next.slice(next.length - MAX_DECK_COMMENTS) : next;
}
