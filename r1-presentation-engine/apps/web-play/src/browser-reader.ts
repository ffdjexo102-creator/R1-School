import JSZip from 'jszip';
import {
  DesignTokensSchema,
  IntegrityError,
  R1ptManifestSchema,
  SchemaValidationError,
  SignatureError,
  ZipSecurityError,
  type AuthenticityResult,
  type DeckDocument,
  type DesignTokens,
  type R1ptManifest,
  type SemVer,
} from '@r1/contracts';
import { CURRENT_PLAYER_VERSION, migrateDeckSchema, type MigrationReport } from '@r1/packager/migrator';
import { validateZipEntries, type ZipEntryMetadata } from '@r1/security/zip-guard';
import { assertNoRawZipTraversalBrowser } from './detect';

export interface BrowserReadOptions {
  /** Map of `keyId -> SPKI PEM public key` (never private keys!). */
  pinnedKeys?: Readonly<Record<string, string>>;
  currentPlayerVersion?: SemVer;
  requireTrustedSignature?: boolean;
}

export interface BrowserLoadedR1ptAsset {
  path: string;
  bytes: Uint8Array;
  mimeType: 'image/webp' | 'image/avif' | 'image/svg+xml';
}

export interface BrowserLoadedR1ptPackage {
  manifest: R1ptManifest;
  manifestSha256: string;
  tokens: DesignTokens;
  deck: DeckDocument;
  assets: Record<string, BrowserLoadedR1ptAsset>;
  authenticity: AuthenticityResult;
  migration: MigrationReport;
}

function bytesToHex(buf: ArrayBuffer): string {
  const arr = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    out += (arr[i] ?? 0).toString(16).padStart(2, '0');
  }
  return out;
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

function canonicalizeManifest(manifest: R1ptManifest): string {
  const withoutSig: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(manifest)) {
    if (k !== 'signature' && v !== undefined) {
      withoutSig[k] = v;
    }
  }
  return stableStringify(withoutSig);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function pemSpkiToBytes(pem: string): Uint8Array {
  const cleaned = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  return base64ToBytes(cleaned);
}

function inferMimeType(assetPath: string): 'image/webp' | 'image/avif' | 'image/svg+xml' {
  const lower = assetPath.toLowerCase();
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/webp';
}

async function sha256HexWebCrypto(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes).buffer as ArrayBuffer;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy);
  return bytesToHex(digest);
}

async function verifyAuthenticityWebCrypto(
  manifest: R1ptManifest,
  pinnedKeys: Readonly<Record<string, string>>,
): Promise<AuthenticityResult> {
  const sig = manifest.signature;
  if (!sig) {
    return { status: 'UNSIGNED_LOCAL' };
  }
  if (sig.algorithm !== 'Ed25519') {
    return {
      status: 'INVALID_SIGNATURE',
      reasonCode: 'UNSUPPORTED_ALGORITHM',
      reason: `Unsupported algorithm: ${String(sig.algorithm)}`,
      keyId: sig.keyId,
    };
  }
  const pem = pinnedKeys[sig.keyId];
  if (!pem) {
    return {
      status: 'INVALID_SIGNATURE',
      reasonCode: 'UNKNOWN_KEY',
      reason: `Unknown keyId: ${sig.keyId}`,
      keyId: sig.keyId,
    };
  }
  if (/PRIVATE KEY/i.test(pem)) {
    return {
      status: 'INVALID_SIGNATURE',
      reasonCode: 'VERIFICATION_ERROR',
      reason: 'Private key material is forbidden in pinned public key ring',
      keyId: sig.keyId,
    };
  }
  try {
    const spki = pemSpkiToBytes(pem);
    const key = await globalThis.crypto.subtle.importKey(
      'spki',
      spki.buffer as ArrayBuffer,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const sigBytes = base64ToBytes(sig.value);
    if (sigBytes.byteLength !== 64) {
      return {
        status: 'INVALID_SIGNATURE',
        reasonCode: 'MALFORMED_SIGNATURE',
        reason: 'Ed25519 signature must decode to 64 bytes',
        keyId: sig.keyId,
      };
    }
    const payload = new TextEncoder().encode(canonicalizeManifest(manifest));
    const ok = await globalThis.crypto.subtle.verify(
      { name: 'Ed25519' },
      key,
      sigBytes.buffer as ArrayBuffer,
      payload.buffer as ArrayBuffer,
    );
    if (!ok) {
      return {
        status: 'INVALID_SIGNATURE',
        reasonCode: 'CRYPTO_VERIFICATION_FAILED',
        reason: 'Cryptographic signature verification failed',
        keyId: sig.keyId,
      };
    }
    return { status: 'VERIFIED_OFFICIAL', keyId: sig.keyId };
  } catch (err) {
    return {
      status: 'INVALID_SIGNATURE',
      reasonCode: 'VERIFICATION_ERROR',
      reason: err instanceof Error ? err.message : 'WebCrypto Ed25519 verification error',
      keyId: sig.keyId,
    };
  }
}

/**
 * Pure browser-safe Zero-Trust reader for Engine v3.2.1 `.r1pt` packages.
 * Uses Web Crypto API (`crypto.subtle`) — zero Node.js builtins required.
 */
export async function readR1ptPackageBrowser(
  zipBytes: Uint8Array,
  options: BrowserReadOptions = {},
): Promise<BrowserLoadedR1ptPackage> {
  assertNoRawZipTraversalBrowser(zipBytes);

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBytes);
  } catch (err) {
    throw new ZipSecurityError(
      `Malformed .r1pt ZIP archive: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const fileEntries = Object.values(zip.files).filter((e) => !e.dir);
  const entryBuffers = new Map<string, Uint8Array>();
  const meta: ZipEntryMetadata[] = [];

  for (const entry of fileEntries) {
    const bytes = await entry.async('uint8array');
    const rawCompressed = (entry as unknown as { _data?: { compressedSize?: number } })._data?.compressedSize;
    meta.push({
      path: entry.name,
      uncompressedBytes: bytes.byteLength,
      compressedBytes: typeof rawCompressed === 'number' ? rawCompressed : undefined,
    });
    entryBuffers.set(entry.name, bytes);
  }

  validateZipEntries(meta);

  const manifestBytes = entryBuffers.get('manifest.json');
  if (!manifestBytes) {
    throw new SchemaValidationError('Package is missing required manifest.json');
  }

  const decoder = new TextDecoder('utf-8');
  let rawManifest: unknown;
  try {
    rawManifest = JSON.parse(decoder.decode(manifestBytes));
  } catch {
    throw new SchemaValidationError('manifest.json is not valid JSON');
  }

  const manifestParsed = R1ptManifestSchema.safeParse(rawManifest);
  if (!manifestParsed.success) {
    throw new SchemaValidationError('manifest.json failed strict schema validation', {
      issues: manifestParsed.error.issues,
    });
  }
  const manifest = manifestParsed.data;
  const manifestSha256 = await sha256HexWebCrypto(manifestBytes);

  // Reject undeclared extra files
  for (const fileName of entryBuffers.keys()) {
    if (fileName === 'manifest.json') continue;
    if (!(fileName in manifest.files)) {
      throw new IntegrityError(`Undeclared file found inside archive: ${fileName}`, { path: fileName });
    }
  }

  // Mandatory SHA-256 verification on every declared file
  for (const [declaredPath, expectedHash] of Object.entries(manifest.files)) {
    const bytes = entryBuffers.get(declaredPath);
    if (!bytes) {
      throw new IntegrityError(`Declared file missing from archive: ${declaredPath}`, { path: declaredPath });
    }
    const actualHash = await sha256HexWebCrypto(bytes);
    if (!constantTimeHexEqual(actualHash, expectedHash)) {
      throw new IntegrityError(`SHA-256 integrity check failed for ${declaredPath}`, { path: declaredPath });
    }
  }

  // WebCrypto Ed25519 authenticity check
  const authenticity = await verifyAuthenticityWebCrypto(manifest, options.pinnedKeys ?? {});
  if (authenticity.status === 'INVALID_SIGNATURE') {
    throw new SignatureError(`Package signature rejected: ${authenticity.reason}`, {
      keyId: authenticity.keyId,
      reasonCode: authenticity.reasonCode,
      reason: authenticity.reason,
    });
  }
  if (options.requireTrustedSignature && authenticity.status !== 'VERIFIED_OFFICIAL') {
    throw new SignatureError('Trusted publisher signature required by current player policy.', {
      reasonCode: 'UNSIGNED_BLOCKED_BY_POLICY',
    });
  }

  const tokensBytes = entryBuffers.get('tokens.json');
  const deckBytes = entryBuffers.get('deck.json');
  if (!tokensBytes || !deckBytes) {
    throw new SchemaValidationError('Package must contain both tokens.json and deck.json');
  }

  let rawTokens: unknown;
  let rawDeck: unknown;
  try {
    rawTokens = JSON.parse(decoder.decode(tokensBytes));
    rawDeck = JSON.parse(decoder.decode(deckBytes));
  } catch {
    throw new SchemaValidationError('tokens.json or deck.json is not valid JSON');
  }

  const tokensParsed = DesignTokensSchema.safeParse(rawTokens);
  if (!tokensParsed.success) {
    throw new SchemaValidationError('tokens.json failed strict schema validation', {
      issues: tokensParsed.error.issues,
    });
  }

  const { deck, report: migration } = migrateDeckSchema(
    rawDeck,
    manifest,
    options.currentPlayerVersion ?? CURRENT_PLAYER_VERSION,
  );

  const assets: Record<string, BrowserLoadedR1ptAsset> = {};
  for (const [assetId, assetPath] of Object.entries(manifest.assets)) {
    const assetBytes = entryBuffers.get(assetPath);
    if (!assetBytes) {
      throw new IntegrityError(`Asset "${assetId}" points to missing archive file "${assetPath}"`);
    }
    assets[assetId] = {
      path: assetPath,
      bytes: assetBytes,
      mimeType: inferMimeType(assetPath),
    };
  }

  return {
    manifest,
    manifestSha256,
    tokens: tokensParsed.data,
    deck,
    assets,
    authenticity,
    migration,
  };
}
