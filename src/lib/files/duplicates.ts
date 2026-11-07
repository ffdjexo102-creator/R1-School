// ─── R1 File System: duplicate detection ─────────────────────────────────────
// SHA-256 for server-side fingerprints; a lightweight FNV-1a for browser-safe
// pre-checks (never a security boundary — server recomputes).

export function fnv1aHash(buffer: Buffer | Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < buffer.length; i++) {
    hash ^= buffer[i];
    hash = (hash * 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export async function sha256(buffer: Buffer | Uint8Array): Promise<string> {
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(buffer).digest('hex');
}

/** Same file? Compare sizes first (cheap), then hashes. */
export function isDuplicate(
  a: { sizeBytes: number; sha256: string | null },
  b: { sizeBytes: number; sha256: string | null }
): boolean {
  if (a.sizeBytes !== b.sizeBytes) return false;
  if (!a.sha256 || !b.sha256) return false;
  return a.sha256 === b.sha256;
}
