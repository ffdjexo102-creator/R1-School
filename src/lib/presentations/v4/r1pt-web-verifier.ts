// ─── R1 Presentation Studio 4.0: Browser-Safe Offline .r1pt Verifier ──────────
// Verifies untrusted `.r1pt` packages completely in Chromium / Electron renderer
// / browser WebCrypto with ZERO `node:crypto` or `node:fs` dependencies:
//   1. Pre-scan central directory (Zip-Slip, duplicates, collisions, Zip-Bombs)
//   2. Streaming bounded entry decompression (`internalStream('uint8array')`)
//   3. Web Crypto API Ed25519 signature verification (`R1PT-MANIFEST-SIG-V1\n`)
//   4. Per-file byte-length + SHA-256 + offline safety verification
//   5. IR v4 schema/semantic + AssetRegistry binary magic + Theme + Timeline

import JSZip from 'jszip';
import {
  AssetRegistry,
  auditPresentationAssets,
  inspectAssetBinary,
  type AssetAuditReport,
} from './asset-registry';
import { canonicalizeJsonBytes, sha256Hex } from './canonical-json';
import { parsePresentationIRv4, validatePresentationIRv4, type PresentationIRv4 } from './ir';
import { PackageAssetLoader } from './offline-assets';
import {
  R1PT_FONT_LICENSES_PATH,
  R1PT_INTEGRITY_PATH,
  R1PT_LIMITS,
  R1PT_MANIFEST_PATH,
  R1PT_MIME_TYPE,
  R1PT_MIMETYPE_PATH,
  R1PT_PRESENTATION_IR_PATH,
  R1PT_SIGNATURE_PATH,
  R1PT_THEME_BRIEF_PATH,
  R1PT_THEME_CSS_PATH,
  R1PT_THEME_PATH,
  R1PT_TIMELINE_PATH,
  R1ptManifestSchema,
  checkR1ptCompatibility,
  validatePackageDirectoryPath,
  validatePackageEntryPath,
  type CompatibilityVerdict,
  type R1ptManifest,
  type R1ptResourceLimits,
} from './package-contract';
import {
  R1ptFontLicensesManifestSchema,
  type R1ptFontLicensesManifest,
} from './r1pt-font-packager';
import {
  EMBEDDED_KEY_FIELDS,
  RUNTIME_PERMISSIONS,
  R1ptCompiledThemeArtifactSchema,
  R1ptIntegrityArtifactSchema,
  R1ptSignatureEnvelopeSchema,
  R1ptTimelineArtifactSchema,
  SCENE_SANDBOX_FLAGS,
  auditOfflinePackageReadiness,
  buildSceneCspHeader,
  buildSigningMessage,
  type OfflineReadinessAudit,
  type R1ptAuthenticityReport,
  type R1ptIntegrityArtifact,
  type R1ptIntegrityReport,
  type R1ptSignaturePolicy,
  type R1ptTrustState,
  type R1ptTrustStore,
  type R1ptVerificationFailureCode,
  type SignatureVerificationResult,
} from './r1pt-trust-and-sandbox';
import { inspectRawZipArchive, scanOfflinePayloadSafety } from './r1pt-zip-audit';
import { THEME_COMPILER_VERSION, compileThemeV4 } from './theme-compiler';
import { createDefaultStageConfig, themeV3ToSpecV4, type CompiledThemeSystem } from './theme-stage';
import {
  compilePresentationTimeline,
  type CompiledSlideTimeline,
  type PresentationTimeline,
} from './timeline-engine';
import { defaultTransitionRegistry } from './transition-registry';

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });

// ─── Browser-Safe Binary Decoding Helpers ─────────────────────────────────────

function decodeBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function decodeBase64UrlStrict(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  try {
    return decodeBase64(padded);
  } catch {
    return null;
  }
}

function spkiPemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  const decoded = decodeBase64(cleaned);
  const copy = new Uint8Array(decoded.byteLength);
  copy.set(decoded);
  return copy.buffer;
}

function toFreshArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function hasZipSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  return (bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06);
}

function isZipSymlinkEntry(entry: JSZip.JSZipObject): boolean {
  if (entry.unixPermissions === null || entry.unixPermissions === undefined) return false;
  const modeNum =
    typeof entry.unixPermissions === 'string'
      ? Number.parseInt(entry.unixPermissions, 8)
      : entry.unixPermissions;
  if (!Number.isFinite(modeNum)) return false;
  const low16 = modeNum & 0xffff;
  const high16 = (modeNum >>> 16) & 0xffff;
  return (low16 & 0o170000) === 0o120000 || (high16 & 0o170000) === 0o120000;
}

interface JsZipStreamHelper {
  on(event: 'data', cb: (chunk: Uint8Array) => void): JsZipStreamHelper;
  on(event: 'error', cb: (err: Error) => void): JsZipStreamHelper;
  on(event: 'end', cb: () => void): JsZipStreamHelper;
  pause?: () => void;
  resume: () => void;
}

async function readZipEntryBoundedBrowser(
  entry: JSZip.JSZipObject,
  maxEntryBytes: number,
  remainingTotalBytes: number,
  maxCompressionRatio: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; code: 'zip_bomb' | 'read_error'; error: string }> {
  const internal = entry as unknown as {
    _data?: { compressedSize?: number; uncompressedSize?: number };
    internalStream?: (type: 'uint8array') => JsZipStreamHelper;
  };
  const compressedSize =
    typeof internal._data?.compressedSize === 'number' && internal._data.compressedSize >= 0
      ? internal._data.compressedSize
      : 0;
  const declaredUncompressed = internal._data?.uncompressedSize;
  if (
    typeof declaredUncompressed === 'number' &&
    (declaredUncompressed > maxEntryBytes || declaredUncompressed > remainingTotalBytes)
  ) {
    return {
      ok: false,
      code: 'zip_bomb',
      error: `Entry "${entry.name}" declared uncompressed size (${declaredUncompressed}) exceeds limit.`,
    };
  }

  if (typeof internal.internalStream !== 'function') {
    try {
      const bytes = await entry.async('uint8array');
      if (bytes.byteLength > maxEntryBytes || bytes.byteLength > remainingTotalBytes) {
        return {
          ok: false,
          code: 'zip_bomb',
          error: `Entry "${entry.name}" decompressed size exceeded resource limit.`,
        };
      }
      return { ok: true, bytes };
    } catch (err) {
      return {
        ok: false,
        code: 'read_error',
        error: `Failed decompressing "${entry.name}": ${err instanceof Error ? err.message : 'unknown'}`,
      };
    }
  }

  return new Promise((resolve) => {
    const chunks: Uint8Array[] = [];
    let readBytes = 0;
    let settled = false;
    const stream = internal.internalStream!('uint8array');

    const fail = (code: 'zip_bomb' | 'read_error', error: string) => {
      if (settled) return;
      settled = true;
      try {
        stream.pause?.();
      } catch {
        // ignore pause failures
      }
      resolve({ ok: false, code, error });
    };

    stream
      .on('data', (chunk: Uint8Array) => {
        if (settled) return;
        const copy = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
        readBytes += copy.byteLength;
        if (readBytes > maxEntryBytes || readBytes > remainingTotalBytes) {
          fail('zip_bomb', `Entry "${entry.name}" decompressed size exceeded resource limit.`);
          return;
        }
        if (
          readBytes > 16 * 1024 &&
          compressedSize > 0 &&
          readBytes / compressedSize > maxCompressionRatio
        ) {
          fail(
            'zip_bomb',
            `Entry "${entry.name}" compression ratio (${Math.round(readBytes / compressedSize)}:1) exceeds ${maxCompressionRatio}:1 limit.`,
          );
          return;
        }
        chunks.push(copy);
      })
      .on('error', (err: Error) => {
        fail('read_error', `Failed decompressing entry "${entry.name}": ${err.message}`);
      })
      .on('end', () => {
        if (settled) return;
        settled = true;
        const out = new Uint8Array(readBytes);
        let offset = 0;
        for (const c of chunks) {
          out.set(c, offset);
          offset += c.byteLength;
        }
        resolve({ ok: true, bytes: out });
      })
      .resume();
  });
}

// ─── Web Crypto Ed25519 Signature Verification ─────────────────────────────────

export async function verifyManifestSignatureWebCrypto(input: {
  canonicalManifestBytes: Uint8Array;
  signatureEnvelope: unknown;
  trustStore: R1ptTrustStore;
  now?: Date;
}): Promise<SignatureVerificationResult> {
  if (
    !input.signatureEnvelope ||
    typeof input.signatureEnvelope !== 'object' ||
    Array.isArray(input.signatureEnvelope)
  ) {
    return {
      ok: false,
      code: 'malformed_signature',
      error: 'Signature envelope is missing or not a JSON object.',
    };
  }

  const rawObj = input.signatureEnvelope as Record<string, unknown>;
  for (const forbidden of EMBEDDED_KEY_FIELDS) {
    if (forbidden in rawObj) {
      return {
        ok: false,
        code: 'embedded_public_key_forbidden',
        error: `Signature envelope supplied forbidden "${forbidden}" field; public keys must come from the application trust store.`,
      };
    }
  }

  const parsed = R1ptSignatureEnvelopeSchema.safeParse(rawObj);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      code: 'malformed_signature',
      error: `Malformed signature envelope${first ? `: ${first.path.join('.')} ${first.message}` : ''}.`,
    };
  }

  const env = parsed.data;
  const computedManifestSha = sha256Hex(input.canonicalManifestBytes);
  if (env.manifestSha256 !== computedManifestSha) {
    return {
      ok: false,
      code: 'manifest_hash_mismatch',
      error: `Signature manifestSha256 (${env.manifestSha256}) does not match computed digest (${computedManifestSha}).`,
    };
  }

  const trustedKey = input.trustStore.resolve(env.keyId);
  if (!trustedKey) {
    return {
      ok: false,
      code: 'untrusted_key',
      error: `Signing key "${env.keyId}" is not present in the application trust store.`,
    };
  }
  if (trustedKey.status === 'revoked') {
    return { ok: false, code: 'revoked_key', error: `Signing key "${env.keyId}" has been revoked.` };
  }
  if (trustedKey.status === 'expired') {
    return { ok: false, code: 'expired_key', error: `Signing key "${env.keyId}" is marked expired.` };
  }

  const nowMs = (input.now ?? new Date()).getTime();
  if (trustedKey.notBefore) {
    const nb = Date.parse(trustedKey.notBefore);
    if (Number.isFinite(nb) && nowMs < nb) {
      return {
        ok: false,
        code: 'not_yet_valid_key',
        error: `Signing key "${env.keyId}" is not valid before ${trustedKey.notBefore}.`,
      };
    }
  }
  if (trustedKey.notAfter) {
    const na = Date.parse(trustedKey.notAfter);
    if (Number.isFinite(na) && nowMs > na) {
      return {
        ok: false,
        code: 'expired_key',
        error: `Signing key "${env.keyId}" expired at ${trustedKey.notAfter}.`,
      };
    }
  }

  const sigBytes = decodeBase64UrlStrict(env.signature);
  if (!sigBytes) {
    return { ok: false, code: 'malformed_signature', error: 'Signature base64url decoding failed.' };
  }
  if (sigBytes.byteLength !== 64) {
    return {
      ok: false,
      code: 'invalid_signature',
      error: `Ed25519 signature must decode to 64 bytes (got ${sigBytes.byteLength}).`,
    };
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return {
      ok: false,
      code: 'invalid_signature',
      error: 'Web Crypto SubtleCrypto is unavailable in this runtime for Ed25519 verification.',
    };
  }

  try {
    const spkiBuf = spkiPemToArrayBuffer(trustedKey.publicKeyPem);
    const cryptoKey = await subtle.importKey('spki', spkiBuf, { name: 'Ed25519' }, false, ['verify']);
    const message = buildSigningMessage(input.canonicalManifestBytes);
    const verified = await subtle.verify(
      'Ed25519',
      cryptoKey,
      toFreshArrayBuffer(sigBytes),
      toFreshArrayBuffer(message),
    );
    if (!verified) {
      return {
        ok: false,
        code: 'invalid_signature',
        error: `Cryptographic Ed25519 signature verification failed for key "${env.keyId}".`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      code: 'invalid_signature',
      error: `Cryptographic verification error: ${err instanceof Error ? err.message : 'unknown'}.`,
    };
  }

  return {
    ok: true,
    keyId: trustedKey.keyId,
    trustLevel: trustedKey.trustLevel,
    label: trustedKey.label,
    manifestSha256: env.manifestSha256,
    signedAt: env.signedAt,
  };
}

// ─── Complete Browser-Safe .r1pt Verification & Extraction ────────────────────

export interface VerifyR1ptBrowserOptions {
  profile?: 'desktop' | 'mobile';
  limits?: Partial<R1ptResourceLimits>;
  trustStore: R1ptTrustStore;
  signaturePolicy?: R1ptSignaturePolicy;
  allowUnsignedLocal?: boolean;
  playerVersion?: string;
  readerFormatVersion?: string;
  supportedCapabilities?: readonly string[];
  now?: Date;
}

export interface VerifiedOfflineR1ptBundle {
  readonly ok: true;
  readonly trustState: R1ptTrustState;
  readonly integrityReport: R1ptIntegrityReport;
  readonly authenticity: R1ptAuthenticityReport;
  readonly signatureVerification?: Extract<SignatureVerificationResult, { ok: true }>;
  readonly compatibility: Extract<CompatibilityVerdict, { compatible: true }>;
  readonly manifest: R1ptManifest;
  readonly presentation: PresentationIRv4;
  readonly compiledTheme: CompiledThemeSystem;
  readonly themeCss: string;
  readonly themeBrief: string;
  readonly timeline: PresentationTimeline;
  readonly registry: AssetRegistry;
  readonly assetLoader: PackageAssetLoader;
  readonly assetAudit: AssetAuditReport;
  readonly fontLicenses?: R1ptFontLicensesManifest;
  readonly integrityArtifact?: R1ptIntegrityArtifact;
  readonly offlineAudit: OfflineReadinessAudit;
  readonly sandboxPolicy: {
    readonly sandbox: typeof SCENE_SANDBOX_FLAGS;
    readonly csp: string;
    readonly permissions: typeof RUNTIME_PERMISSIONS.sceneSandbox;
  };
  readonly extractedFiles: ReadonlyMap<string, Uint8Array>;
}

export type VerifyAndExtractR1ptBrowserResult =
  | VerifiedOfflineR1ptBundle
  | {
      readonly ok: false;
      readonly code: R1ptVerificationFailureCode;
      readonly error: string;
      readonly details?: readonly string[];
    };

/**
 * Browser / Electron-renderer safe equivalent of `extractR1ptPackage()`.
 * Validates ZIP structure, prevents Zip-Slip/symlinks/Zip-Bombs, verifies Ed25519
 * via Web Crypto + trust store, checks SHA-256 digests, validates IR v4 + assets,
 * and hydrates offline theme, timeline, and asset loader with zero network access.
 */
export async function verifyAndExtractR1ptInBrowser(
  archiveBytes: Uint8Array,
  options: VerifyR1ptBrowserOptions,
): Promise<VerifyAndExtractR1ptBrowserResult> {
  const baseLimits = R1PT_LIMITS[options.profile ?? 'desktop'];
  const limits: R1ptResourceLimits = { ...baseLimits, ...(options.limits ?? {}) };

  if (archiveBytes.byteLength > limits.maxCompressedBytes) {
    return {
      ok: false,
      code: 'archive_too_large',
      error: `Archive size (${archiveBytes.byteLength} bytes) exceeds limit (${limits.maxCompressedBytes}).`,
    };
  }

  if (!hasZipSignature(archiveBytes)) {
    return { ok: false, code: 'not_a_zip', error: 'File is not a valid ZIP archive.' };
  }

  const rawAudit = inspectRawZipArchive(archiveBytes, limits);
  if (!rawAudit.ok) {
    return { ok: false, code: rawAudit.code, error: rawAudit.error };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(archiveBytes, { createFolders: false });
  } catch (err) {
    return {
      ok: false,
      code: 'not_a_zip',
      error: `Corrupted ZIP container: ${err instanceof Error ? err.message : 'unreadable'}`,
    };
  }

  const allEntries = Object.values(zip.files);
  const fileEntries: { path: string; entry: JSZip.JSZipObject }[] = [];
  const seenLowerPaths = new Set<string>();

  for (const entry of allEntries) {
    const rawOriginalPath = entry.unsafeOriginalName ?? entry.name;
    if (isZipSymlinkEntry(entry)) {
      return {
        ok: false,
        code: 'symlink_forbidden',
        error: `Symbolic link entries are forbidden in .r1pt packages ("${rawOriginalPath}").`,
      };
    }
    if (entry.dir) {
      const dirCheck = validatePackageDirectoryPath(rawOriginalPath);
      if (!dirCheck.ok) {
        return { ok: false, code: 'zip_slip', error: dirCheck.error };
      }
      continue;
    }

    const rawCheck = validatePackageEntryPath(rawOriginalPath);
    if (!rawCheck.ok) {
      return { ok: false, code: 'zip_slip', error: rawCheck.error };
    }
    const cleanCheck = validatePackageEntryPath(entry.name);
    if (!cleanCheck.ok) {
      return { ok: false, code: 'zip_slip', error: cleanCheck.error };
    }

    const lower = rawOriginalPath.toLowerCase();
    if (seenLowerPaths.has(lower)) {
      return {
        ok: false,
        code: 'case_collision',
        error: `Case-insensitive duplicate archive path detected: "${rawOriginalPath}".`,
      };
    }
    seenLowerPaths.add(lower);
    fileEntries.push({ path: rawOriginalPath, entry });
  }

  if (fileEntries.length > limits.maxEntryCount) {
    return {
      ok: false,
      code: 'too_many_entries',
      error: `Archive contains ${fileEntries.length} entries (max ${limits.maxEntryCount}).`,
    };
  }

  const byPath = new Map(fileEntries.map((item) => [item.path, item.entry]));
  const manifestZipEntry = byPath.get(R1PT_MANIFEST_PATH);
  if (!manifestZipEntry) {
    return { ok: false, code: 'missing_manifest', error: 'Missing required manifest.json.' };
  }

  let totalUncompressedRead = 0;
  const manifestRead = await readZipEntryBoundedBrowser(
    manifestZipEntry,
    limits.maxManifestBytes,
    limits.maxUncompressedBytes,
    limits.maxCompressionRatio,
  );
  if (!manifestRead.ok) {
    return { ok: false, code: manifestRead.code, error: manifestRead.error };
  }
  totalUncompressedRead += manifestRead.bytes.byteLength;

  let manifestRaw: unknown;
  try {
    manifestRaw = JSON.parse(UTF8_DECODER.decode(manifestRead.bytes));
  } catch {
    return { ok: false, code: 'invalid_manifest', error: 'manifest.json is not valid UTF-8 JSON.' };
  }

  const compatParsed = R1ptManifestSchema.safeParse(manifestRaw);
  if (!compatParsed.success) {
    const first = compatParsed.error.issues[0];
    return {
      ok: false,
      code: 'invalid_manifest',
      error: `Invalid manifest.json${first ? `: ${first.path.join('.')} ${first.message}` : ''}.`,
    };
  }
  const manifest = compatParsed.data;
  const canonicalManifestBytes = canonicalizeJsonBytes(manifest);
  const manifestSha256 = sha256Hex(canonicalManifestBytes);

  const compatibility = checkR1ptCompatibility(manifest, {
    playerVersion: options.playerVersion,
    readerFormatVersion: options.readerFormatVersion,
    supportedCapabilities: options.supportedCapabilities,
    hasEmbeddedFallback: Boolean(byPath.get(manifest.entrypoints.offlinePlayer ?? '')),
  });
  if (!compatibility.compatible) {
    return { ok: false, code: 'incompatible_version', error: compatibility.message };
  }

  const effectivePolicy: R1ptSignaturePolicy =
    options.signaturePolicy ?? (options.allowUnsignedLocal ? 'allow-unsigned' : 'require-trusted');
  const sigZipEntry = byPath.get(R1PT_SIGNATURE_PATH);
  let trustState: R1ptTrustState;
  let signatureVerification: Extract<SignatureVerificationResult, { ok: true }> | undefined;
  let authenticity: R1ptAuthenticityReport;

  if (!sigZipEntry) {
    if (effectivePolicy === 'require-trusted') {
      return {
        ok: false,
        code: 'missing_signature',
        error: 'Package has no META-INF/signature.json and unsigned packages are disabled.',
      };
    }
    trustState = 'unsigned-local';
    authenticity = {
      status: 'unsigned',
      reason: 'Package has no detached META-INF/signature.json signature.',
    };
  } else {
    const sigRead = await readZipEntryBoundedBrowser(
      sigZipEntry,
      limits.maxSignatureBytes,
      limits.maxUncompressedBytes - totalUncompressedRead,
      limits.maxCompressionRatio,
    );
    if (!sigRead.ok) {
      return { ok: false, code: sigRead.code, error: sigRead.error };
    }
    totalUncompressedRead += sigRead.bytes.byteLength;

    let rawSigObj: unknown;
    try {
      rawSigObj = JSON.parse(UTF8_DECODER.decode(sigRead.bytes));
    } catch {
      if (effectivePolicy !== 'inspect-only') {
        return {
          ok: false,
          code: 'signature_rejected',
          error: 'META-INF/signature.json is not valid UTF-8 JSON.',
        };
      }
      rawSigObj = undefined;
    }

    if (rawSigObj === undefined) {
      trustState = 'unsigned-local';
      authenticity = {
        status: 'malformed-signature',
        reason: 'META-INF/signature.json is not valid UTF-8 JSON.',
      };
    } else {
      const sigVerdict = await verifyManifestSignatureWebCrypto({
        canonicalManifestBytes,
        signatureEnvelope: rawSigObj,
        trustStore: options.trustStore,
        now: options.now,
      });
      if (!sigVerdict.ok) {
        if (effectivePolicy !== 'inspect-only') {
          return {
            ok: false,
            code: 'signature_rejected',
            error: `${sigVerdict.code}: ${sigVerdict.error}`,
          };
        }
        const rawKeyId =
          rawSigObj &&
          typeof rawSigObj === 'object' &&
          typeof (rawSigObj as Record<string, unknown>).keyId === 'string'
            ? ((rawSigObj as Record<string, unknown>).keyId as string)
            : undefined;
        const statusMap: Record<
          Extract<SignatureVerificationResult, { ok: false }>['code'],
          Extract<R1ptAuthenticityReport, { reason: string }>['status']
        > = {
          embedded_public_key_forbidden: 'embedded-key-rejected',
          malformed_signature: 'malformed-signature',
          manifest_hash_mismatch: 'invalid-signature',
          untrusted_key: 'untrusted-key',
          revoked_key: 'revoked-key',
          expired_key: 'expired-key',
          not_yet_valid_key: 'not-yet-valid-key',
          invalid_signature: 'invalid-signature',
        };
        trustState = 'unsigned-local';
        authenticity = {
          status: statusMap[sigVerdict.code],
          ...(rawKeyId ? { keyId: rawKeyId } : {}),
          reason: sigVerdict.error,
        };
      } else {
        trustState = 'verified-trusted';
        signatureVerification = sigVerdict;
        authenticity = {
          status: 'verified-publisher',
          keyId: sigVerdict.keyId,
          trustLevel: sigVerdict.trustLevel,
          publisherLabel: sigVerdict.label,
          signedAt: sigVerdict.signedAt,
        };
      }
    }
  }

  const manifestPathSet = new Set(manifest.files.map((f) => f.path));
  for (const entry of fileEntries) {
    if (entry.path === R1PT_MANIFEST_PATH || entry.path === R1PT_SIGNATURE_PATH) continue;
    if (!manifestPathSet.has(entry.path)) {
      return {
        ok: false,
        code: 'unlisted_archive_entry',
        error: `Unlisted archive entry "${entry.path}" is not declared in manifest.json.`,
      };
    }
  }

  const extracted = new Map<string, Uint8Array>();
  for (const decl of manifest.files) {
    const zipEntry = byPath.get(decl.path);
    if (!zipEntry) {
      return {
        ok: false,
        code: 'missing_manifest_file',
        error: `Manifest file "${decl.path}" is missing from archive.`,
      };
    }

    const perEntryMax =
      decl.path === R1PT_PRESENTATION_IR_PATH
        ? Math.min(limits.maxPresentationJsonBytes, limits.maxSingleEntryBytes)
        : limits.maxSingleEntryBytes;
    const remaining = limits.maxUncompressedBytes - totalUncompressedRead;
    const readRes = await readZipEntryBoundedBrowser(
      zipEntry,
      perEntryMax,
      remaining,
      limits.maxCompressionRatio,
    );
    if (!readRes.ok) {
      return { ok: false, code: readRes.code, error: readRes.error };
    }
    totalUncompressedRead += readRes.bytes.byteLength;

    if (readRes.bytes.byteLength !== decl.byteLength) {
      return {
        ok: false,
        code: 'size_mismatch',
        error: `Byte length mismatch for "${decl.path}": expected ${decl.byteLength}, got ${readRes.bytes.byteLength}.`,
      };
    }
    const actualSha = sha256Hex(readRes.bytes);
    if (actualSha !== decl.sha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `SHA-256 mismatch for "${decl.path}": expected ${decl.sha256}, got ${actualSha}.`,
      };
    }
    const safety = scanOfflinePayloadSafety(decl.path, readRes.bytes, decl.role);
    if (!safety.ok) {
      return { ok: false, code: 'unsafe_payload', error: safety.error };
    }
    extracted.set(decl.path, readRes.bytes);
  }

  const mimetypeBytes = extracted.get(R1PT_MIMETYPE_PATH);
  if (mimetypeBytes !== undefined) {
    const mimeText = UTF8_DECODER.decode(mimetypeBytes).trim();
    if (mimeText !== R1PT_MIME_TYPE) {
      return {
        ok: false,
        code: 'invalid_mimetype',
        error: `Invalid mimetype entry "${mimeText}" (expected "${R1PT_MIME_TYPE}").`,
      };
    }
  }

  const irBytes = extracted.get(R1PT_PRESENTATION_IR_PATH);
  if (!irBytes) {
    return {
      ok: false,
      code: 'invalid_ir',
      error: `Missing ${R1PT_PRESENTATION_IR_PATH} payload.`,
    };
  }
  let irRaw: unknown;
  try {
    irRaw = JSON.parse(UTF8_DECODER.decode(irBytes));
  } catch {
    return {
      ok: false,
      code: 'invalid_ir',
      error: 'presentation.json is not valid UTF-8 JSON.',
    };
  }

  let presentation: PresentationIRv4;
  try {
    presentation = parsePresentationIRv4(irRaw);
  } catch (err) {
    return {
      ok: false,
      code: 'invalid_ir',
      error: err instanceof Error ? err.message : 'Invalid presentation.json IR v4.',
    };
  }

  const irCheck = validatePresentationIRv4(presentation, { strictAssetRefs: true });
  if (!irCheck.valid) {
    return {
      ok: false,
      code: 'invalid_ir',
      error: `IR validation failed: ${irCheck.issues[0]?.message ?? 'unknown'}`,
      details: irCheck.issues.map((i) => `${i.path}: ${i.message}`),
    };
  }

  let registry: AssetRegistry;
  try {
    registry = AssetRegistry.fromLocalManifest(presentation.assets, (rec) =>
      extracted.get(rec.packagePath),
    );
  } catch (err) {
    return {
      ok: false,
      code: 'invalid_asset',
      error: err instanceof Error ? err.message : 'Asset verification failed.',
    };
  }

  for (const decl of manifest.files) {
    if (decl.role !== 'asset') continue;
    const bytes = extracted.get(decl.path)!;
    const binCheck = inspectAssetBinary(bytes, decl.mimeType, decl.path);
    if (!binCheck.ok) {
      return {
        ok: false,
        code: 'invalid_asset',
        error: `Asset binary check failed for "${decl.path}": ${binCheck.error}`,
      };
    }
  }

  const assetAudit = auditPresentationAssets(presentation, registry);
  if (!assetAudit.readyForPackaging) {
    return {
      ok: false,
      code: 'invalid_asset',
      error: assetAudit.issues.find((i) => i.severity === 'error')?.message ?? 'Asset audit failed.',
      details: assetAudit.issues.map((i) => `${i.path}: ${i.message}`),
    };
  }

  const themeCssBytes = extracted.get(R1PT_THEME_CSS_PATH);
  const themeBriefBytes = extracted.get(R1PT_THEME_BRIEF_PATH);
  const themeJsonBytes = extracted.get(R1PT_THEME_PATH);

  const fallbackSpec =
    presentation.theme.inlineSpec ??
    themeV3ToSpecV4(presentation.theme.legacyTheme ?? { name: 'R1 Editorial' });
  const freshCompiledTheme = compileThemeV4(fallbackSpec, {
    stage: presentation.stage ?? createDefaultStageConfig('hd-720p'),
    includeFontFaces: false,
  });

  let compiledTheme: CompiledThemeSystem = freshCompiledTheme;
  if (themeJsonBytes) {
    let rawThemeJson: unknown;
    try {
      rawThemeJson = JSON.parse(UTF8_DECODER.decode(themeJsonBytes));
    } catch {
      return {
        ok: false,
        code: 'invalid_manifest',
        error: `${R1PT_THEME_PATH} is not valid UTF-8 JSON.`,
      };
    }
    const parsedThemeArtifact = R1ptCompiledThemeArtifactSchema.safeParse(rawThemeJson);
    if (!parsedThemeArtifact.success) {
      return {
        ok: false,
        code: 'invalid_manifest',
        error: `${R1PT_THEME_PATH} failed schema validation.`,
      };
    }
    const cssText = themeCssBytes
      ? UTF8_DECODER.decode(themeCssBytes)
      : freshCompiledTheme.stylesheetText;
    const briefText = themeBriefBytes
      ? UTF8_DECODER.decode(themeBriefBytes)
      : freshCompiledTheme.frameMarkdown;
    const art = parsedThemeArtifact.data;
    const rawTokGroups = art.tokens as Record<string, unknown>;
    const flattenedTokenVars: Record<string, string> = {};
    for (const groupName of [
      'colors',
      'typography',
      'sizes',
      'spacing',
      'layout',
      'radii',
      'shadows',
      'motion',
      'legacyAliases',
      'semantic',
    ]) {
      const grp = rawTokGroups[groupName];
      if (grp && typeof grp === 'object' && !Array.isArray(grp)) {
        for (const [k, v] of Object.entries(grp as Record<string, unknown>)) {
          if (k.startsWith('--') && typeof v === 'string') {
            flattenedTokenVars[k] = v;
          }
        }
      }
    }
    compiledTheme = {
      spec: art.spec,
      metadata: {
        ...freshCompiledTheme.metadata,
        ...(art.metadata as unknown as CompiledThemeSystem['metadata']),
      },
      tokens: art.tokens as unknown as CompiledThemeSystem['tokens'],
      typography: art.typography as unknown as CompiledThemeSystem['typography'],
      layout: art.layout as unknown as CompiledThemeSystem['layout'],
      motion: art.motion as unknown as CompiledThemeSystem['motion'],
      contrast: art.contrast as unknown as CompiledThemeSystem['contrast'],
      cssCustomProperties: {
        ...freshCompiledTheme.cssCustomProperties,
        ...flattenedTokenVars,
      },
      stylesheetText: cssText,
      fontFaceRuleCount: 0,
      frameMarkdown: briefText,
      agentPromptBrief: briefText,
      contentHash: art.contentHash,
    };
  }

  const themeCss = themeCssBytes
    ? UTF8_DECODER.decode(themeCssBytes)
    : compiledTheme.stylesheetText;
  const themeBrief = themeBriefBytes
    ? UTF8_DECODER.decode(themeBriefBytes)
    : compiledTheme.frameMarkdown;

  const timelineBytes = extracted.get(R1PT_TIMELINE_PATH);
  let timeline: PresentationTimeline;
  if (timelineBytes) {
    let rawTimeline: unknown;
    try {
      rawTimeline = JSON.parse(UTF8_DECODER.decode(timelineBytes));
    } catch {
      return {
        ok: false,
        code: 'invalid_ir',
        error: `${R1PT_TIMELINE_PATH} is not valid UTF-8 JSON.`,
      };
    }
    const parsedTimeline = R1ptTimelineArtifactSchema.safeParse(rawTimeline);
    if (!parsedTimeline.success) {
      return {
        ok: false,
        code: 'invalid_ir',
        error: `${R1PT_TIMELINE_PATH} failed schema validation.`,
      };
    }
    if (parsedTimeline.data.presentationId !== presentation.id) {
      return {
        ok: false,
        code: 'invalid_ir',
        error: `${R1PT_TIMELINE_PATH} presentationId mismatch.`,
      };
    }
    const hydratedSlides: CompiledSlideTimeline[] = parsedTimeline.data.slides.map((rawSlide) => {
      const s = rawSlide as unknown as CompiledSlideTimeline;
      const irSlide = presentation.slides.find((ps) => ps.id === s.slideId);
      const trKind =
        s.transition?.sourceKind && s.transition.sourceKind !== 'none'
          ? s.transition.sourceKind
          : s.transition?.id ?? irSlide?.transition ?? 'fade';
      const resolvedPlan = defaultTransitionRegistry.resolve(
        {
          transition: trKind as NonNullable<typeof irSlide>['transition'],
          transitionSpec: irSlide?.transitionSpec,
        },
        {
          motion: compiledTheme.motion,
          direction: s.transition?.direction ?? 'forward',
          rtl: s.transition?.rtl ?? false,
          reducedMotion: s.transition?.reducedMotionApplied ?? false,
        },
      );
      return {
        ...s,
        transition: {
          ...resolvedPlan,
          ...(s.transition ?? {}),
          evaluateAt: resolvedPlan.evaluateAt,
        },
      };
    });

    timeline = {
      presentationId: parsedTimeline.data.presentationId,
      title: presentation.title,
      totalDurationMs: parsedTimeline.data.totalDurationMs,
      stage: parsedTimeline.data.stage,
      motion: parsedTimeline.data.motion as unknown as CompiledThemeSystem['motion'],
      slides: hydratedSlides,
    };
  } else {
    timeline = compilePresentationTimeline(presentation, compiledTheme);
  }

  let fontLicenses: R1ptFontLicensesManifest | undefined;
  const fontLicBytes = extracted.get(R1PT_FONT_LICENSES_PATH);
  if (fontLicBytes) {
    let rawFontLic: unknown;
    try {
      rawFontLic = JSON.parse(UTF8_DECODER.decode(fontLicBytes));
    } catch {
      return {
        ok: false,
        code: 'invalid_manifest',
        error: `${R1PT_FONT_LICENSES_PATH} is not valid UTF-8 JSON.`,
      };
    }
    const parsedFontLic = R1ptFontLicensesManifestSchema.safeParse(rawFontLic);
    if (!parsedFontLic.success) {
      return {
        ok: false,
        code: 'invalid_manifest',
        error: `${R1PT_FONT_LICENSES_PATH} failed schema validation.`,
      };
    }
    fontLicenses = parsedFontLic.data;
  }

  let integrityArtifact: R1ptIntegrityArtifact | undefined;
  const integrityBytes = extracted.get(R1PT_INTEGRITY_PATH);
  if (integrityBytes) {
    let rawInt: unknown;
    try {
      rawInt = JSON.parse(UTF8_DECODER.decode(integrityBytes));
    } catch {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH} is not valid UTF-8 JSON.`,
      };
    }
    const parsedInt = R1ptIntegrityArtifactSchema.safeParse(rawInt);
    if (!parsedInt.success) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH} failed schema validation.`,
      };
    }
    integrityArtifact = parsedInt.data;

    if (sha256Hex(irBytes) !== integrityArtifact.irSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.irSha256 disagrees with verified ${R1PT_PRESENTATION_IR_PATH}.`,
      };
    }
    if (themeJsonBytes && sha256Hex(themeJsonBytes) !== integrityArtifact.themeSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.themeSha256 disagrees with verified ${R1PT_THEME_PATH}.`,
      };
    }
    if (themeCssBytes && sha256Hex(themeCssBytes) !== integrityArtifact.themeCssSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.themeCssSha256 disagrees with verified ${R1PT_THEME_CSS_PATH}.`,
      };
    }
    if (timelineBytes && sha256Hex(timelineBytes) !== integrityArtifact.timelineSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.timelineSha256 disagrees with verified ${R1PT_TIMELINE_PATH}.`,
      };
    }
    if (fontLicBytes && sha256Hex(fontLicBytes) !== integrityArtifact.fontLicensesSha256) {
      return {
        ok: false,
        code: 'hash_mismatch',
        error: `${R1PT_INTEGRITY_PATH}.fontLicensesSha256 disagrees with verified ${R1PT_FONT_LICENSES_PATH}.`,
      };
    }
    for (const [assetId, digestInfo] of Object.entries(integrityArtifact.assetDigests)) {
      const actualAsset = extracted.get(digestInfo.path);
      if (!actualAsset || sha256Hex(actualAsset) !== digestInfo.sha256) {
        return {
          ok: false,
          code: 'hash_mismatch',
          error: `${R1PT_INTEGRITY_PATH}.assetDigests["${assetId}"] failed integrity check.`,
        };
      }
    }
  }

  if (!compiledTheme.metadata.compilerVersion) {
    compiledTheme = {
      ...compiledTheme,
      metadata: {
        ...compiledTheme.metadata,
        compilerVersion: THEME_COMPILER_VERSION,
      },
    };
  }

  const assetLoader = new PackageAssetLoader(registry);
  const offlineAudit = auditOfflinePackageReadiness({
    presentation,
    registry,
    themeCss,
    extractedFiles: extracted,
  });

  const assetHashesVerified = manifest.files.filter((f) => f.role === 'asset').length;

  return {
    ok: true,
    trustState,
    integrityReport: {
      verified: true,
      manifestSha256,
      filesVerified: manifest.files.length,
      assetHashesVerified,
      totalUncompressedBytes: totalUncompressedRead,
    },
    authenticity,
    ...(signatureVerification ? { signatureVerification } : {}),
    compatibility,
    manifest,
    presentation,
    compiledTheme,
    themeCss,
    themeBrief,
    timeline,
    registry,
    assetLoader,
    assetAudit,
    ...(fontLicenses ? { fontLicenses } : {}),
    ...(integrityArtifact ? { integrityArtifact } : {}),
    offlineAudit,
    sandboxPolicy: {
      sandbox: SCENE_SANDBOX_FLAGS,
      csp: buildSceneCspHeader({ allowBlobMedia: true, allowWebglEval: false }),
      permissions: RUNTIME_PERMISSIONS.sceneSandbox,
    },
    extractedFiles: extracted,
  };
}
