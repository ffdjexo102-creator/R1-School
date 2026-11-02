// ─── Deterministic content fingerprints ─────────────────────────────────────
// A version number alone cannot prove that a report describes the document it
// is attached to: rows are saved, restored and re-numbered. The persisted
// quality evidence therefore carries a fingerprint of the exact snapshot it was
// produced from, and both sides are recomputed on read.
//
// This is a consistency check, not a security primitive — a 32-bit FNV-1a hash
// plus length is enough to catch "the document moved", never to authenticate it.

/** Canonical JSON: object keys sorted recursively, so key order never matters. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`);
  return `{${entries.join(',')}}`;
}

/** Stable, dependency-free fingerprint of any JSON value. */
export function fingerprint(value: unknown): string {
  const canonical = canonicalJson(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(16).padStart(8, '0')}:${canonical.length.toString(36)}`;
}