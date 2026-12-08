// ─── R1 Presentation Studio 4.0: Package Verification, Anti-Zip-Bomb & Sandbox Contracts ───
// Safe `.r1pt` verification BEFORE extraction or scene execution:
//   1. Compressed & ZIP header bounds
//   2. Zip-Slip / unsafe path / symlink / case-collision detection (inspecting JSZip unsafeOriginalName!)
//   3. Streaming uncompressed quota & Zip-Bomb compression ratio enforcement
//   4. Manifest schema, SemVer + Player compatibility checks
//   5. Digital signature verification against application-controlled TrustStore
//   6. Per-file SHA-256 + byte-length + zero-stray-entry verification
//   7. IR v4 schema/semantic validation + AssetRegistry binary magic checks
// Also defines Scene Sandbox flags, zero-network CSP, Bridge IPC contract, and Runtime Permissions.

import JSZip from 'jszip';
import {
  AssetRegistry,
  auditPresentationAssets,
  inspectAssetBinary,
  type AssetAuditReport,
} from './asset-registry';
import { canonicalizeJsonBytes, sha256Hex } from './canonical-json';
import {
  parsePresentationIRv4,
  validatePresentationIRv4,
  type PresentationIRv4,
} from './ir';
import {
  R1PT_LIMITS,
  R1PT_MANIFEST_PATH,
  R1PT_MIME_TYPE,
  R1PT_MIMETYPE_PATH,
  R1PT_PRESENTATION_IR_PATH,
  R1PT_SIGNATURE_PATH,
  R1ptManifestSchema,
  buildCanonicalR1ptManifest,
  checkR1ptCompatibility,
  validatePackageDirectoryPath,
  validatePackageEntryPath,
  type CompatibilityVerdict,
  type PackageFilePayload,
  type R1ptManifest,
  type R1ptResourceLimits,
} from './package-contract';
import {
  BRIDGE_PROTOCOL_VERSION,
  FORBIDDEN_SANDBOX_FLAGS,
  RUNTIME_PERMISSIONS,
  RuntimeBridgeMessageSchema,
  SCENE_SANDBOX_FLAGS,
  buildSceneCspHeader,
  validateRuntimeBridgeMessage,
  type R1ptAuthenticityReport,
  type R1ptIntegrityReport,
  type R1ptSignaturePolicy,
  type R1ptTrustState,
  type R1ptVerificationFailureCode,
  type RuntimeBridgeMessage,
  type SceneCspOptions,
} from './r1pt-trust-and-sandbox';
import { inspectRawZipArchive, scanOfflinePayloadSafety } from './r1pt-zip-audit';
import {
  serializeSignatureEnvelope,
  signCanonicalManifest,
  verifyManifestSignature,
  type R1ptSignatureEnvelope,
  type R1ptTrustStore,
  type SignatureVerificationResult,
} from './signing';

export {
  BRIDGE_PROTOCOL_VERSION,
  FORBIDDEN_SANDBOX_FLAGS,
  RUNTIME_PERMISSIONS,
  RuntimeBridgeMessageSchema,
  SCENE_SANDBOX_FLAGS,
  buildSceneCspHeader,
  validateRuntimeBridgeMessage,
  type R1ptAuthenticityReport,
  type R1ptIntegrityReport,
  type R1ptSignaturePolicy,
  type R1ptTrustState,
  type R1ptVerificationFailureCode,
  type RuntimeBridgeMessage,
  type SceneCspOptions,
};

// ─── Safe Streaming ZIP Entry Reader (Anti-Zip-Bomb) ──────────────────────────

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

function readCompressedSizeFromEntry(entry: JSZip.JSZipObject): number {
  const internal = entry as unknown as {
    _data?: { compressedSize?: number; uncompressedSize?: number };
  };
  const c = internal._data?.compressedSize;
  return typeof c === 'number' && Number.isFinite(c) && c >= 0 ? c : 0;
}

async function readZipEntryBounded(
  entry: JSZip.JSZipObject,
  maxEntryBytes: number,
  remainingTotalBytes: number,
  maxCompressionRatio: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; code: 'zip_bomb' | 'read_error'; error: string }> {
  const compressedSize = readCompressedSizeFromEntry(entry);
  const internal = entry as unknown as { _data?: { uncompressedSize?: number } };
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

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let readBytes = 0;
    let settled = false;
    const stream = entry.nodeStream('nodebuffer') as NodeJS.ReadableStream & {
      destroy?: () => void;
    };

    const fail = (code: 'zip_bomb' | 'read_error', error: string) => {
      if (settled) return;
      settled = true;
      try {
        stream.destroy?.();
      } catch {
        // ignore cleanup failure
      }
      resolve({ ok: false, code, error });
    };

    stream.on('data', (chunk: Buffer | Uint8Array) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      readBytes += buf.byteLength;
      if (readBytes > maxEntryBytes || readBytes > remainingTotalBytes) {
        fail('zip_bomb', `Entry "${entry.name}" decompressed size exceeded resource limit.`);
        return;
      }
      // Enforce ratio check once stream passes small header noise (16 KiB)
      if (readBytes > 16 * 1024 && compressedSize > 0 && readBytes / compressedSize > maxCompressionRatio) {
        fail(
          'zip_bomb',
          `Entry "${entry.name}" compression ratio (${Math.round(readBytes / compressedSize)}:1) exceeds ${maxCompressionRatio}:1 limit.`,
        );
        return;
      }
      chunks.push(buf);
    });

    stream.on('error', (err: Error) => {
      fail('read_error', `Failed decompressing entry "${entry.name}": ${err.message}`);
    });

    stream.on('end', () => {
      if (settled) return;
      settled = true;
      const merged = Buffer.concat(chunks);
      resolve({ ok: true, bytes: new Uint8Array(merged.buffer, merged.byteOffset, merged.byteLength) });
    });
  });
}

// ─── Complete .r1pt Untrusted Package Verification Pipeline ────────────────────

export interface VerifyR1ptOptions {
  profile?: 'desktop' | 'mobile';
  limits?: Partial<R1ptResourceLimits>;
  trustStore: R1ptTrustStore;
  allowUnsignedLocal?: boolean;
  signaturePolicy?: R1ptSignaturePolicy;
  playerVersion?: string;
  readerFormatVersion?: string;
  supportedCapabilities?: readonly string[];
  now?: Date;
}

export type VerifyR1ptResult =
  | {
      ok: true;
      trustState: R1ptTrustState;
      signatureVerification?: Extract<SignatureVerificationResult, { ok: true }>;
      integrityReport: R1ptIntegrityReport;
      authenticity: R1ptAuthenticityReport;
      compatibility: Extract<CompatibilityVerdict, { compatible: true }>;
      manifest: R1ptManifest;
      presentation: PresentationIRv4;
      registry: AssetRegistry;
      assetAudit: AssetAuditReport;
      extractedFiles: ReadonlyMap<string, Uint8Array>;
    }
  | {
      ok: false;
      code: R1ptVerificationFailureCode;
      error: string;
      details?: string[];
    };

function hasZipSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  return (
    (bytes[2] === 0x03 && bytes[3] === 0x04) ||
    (bytes[2] === 0x05 && bytes[3] === 0x06)
  );
}

/**
 * Inspect, authenticate, and validate an untrusted `.r1pt` ZIP buffer BEFORE
 * extraction or execution. Rejects Zip-Slip, symlinks, case collisions,
 * Zip-Bombs, untrusted/spoofed keys, hash tampering, unlisted files, and bad IR.
 */
export async function verifyR1ptPackageBuffer(
  archiveBytes: Uint8Array,
  options: VerifyR1ptOptions,
): Promise<VerifyR1ptResult> {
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

  // Locate and safely read manifest.json first (within tight manifest cap)
  const manifestZipEntry = byPath.get(R1PT_MANIFEST_PATH);
  if (!manifestZipEntry) {
    return { ok: false, code: 'missing_manifest', error: 'Missing required manifest.json.' };
  }

  let totalUncompressedRead = 0;
  const manifestRead = await readZipEntryBounded(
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
    manifestRaw = JSON.parse(new TextDecoder().decode(manifestRead.bytes));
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

  // Verify version & capability compatibility before payload processing
  const compatibility = checkR1ptCompatibility(manifest, {
    playerVersion: options.playerVersion,
    readerFormatVersion: options.readerFormatVersion,
    supportedCapabilities: options.supportedCapabilities,
    hasEmbeddedFallback: Boolean(byPath.get(manifest.entrypoints.offlinePlayer ?? '')),
  });
  if (!compatibility.compatible) {
    return { ok: false, code: 'incompatible_version', error: compatibility.message };
  }

  // Verify digital signature BEFORE trusting/extracting presentation & asset files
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
    const sigRead = await readZipEntryBounded(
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
      rawSigObj = JSON.parse(new TextDecoder().decode(sigRead.bytes));
    } catch {
      if (effectivePolicy === 'inspect-only') {
        trustState = 'unsigned-local';
        authenticity = {
          status: 'malformed-signature',
          reason: 'META-INF/signature.json is not valid UTF-8 JSON.',
        };
        rawSigObj = undefined;
      } else {
        return {
          ok: false,
          code: 'signature_rejected',
          error: 'META-INF/signature.json is not valid UTF-8 JSON.',
        };
      }
    }

    if (rawSigObj === undefined) {
      trustState = 'unsigned-local';
      authenticity = {
        status: 'malformed-signature',
        reason: 'META-INF/signature.json is not valid UTF-8 JSON.',
      };
    } else {
      const sigVerdict = verifyManifestSignature({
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

  // Reject any unlisted stray file hidden in the ZIP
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

  // Extract and hash-verify every declared manifest file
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
    const readRes = await readZipEntryBounded(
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
      return {
        ok: false,
        code: 'unsafe_payload',
        error: safety.error,
      };
    }
    extracted.set(decl.path, readRes.bytes);
  }

  // Validate mimetype entry if included
  const mimetypeBytes = extracted.get(R1PT_MIMETYPE_PATH);
  if (mimetypeBytes !== undefined) {
    const mimeText = new TextDecoder().decode(mimetypeBytes).trim();
    if (mimeText !== R1PT_MIME_TYPE) {
      return {
        ok: false,
        code: 'invalid_mimetype',
        error: `Invalid mimetype entry "${mimeText}" (expected "${R1PT_MIME_TYPE}").`,
      };
    }
  }

  // Validate presentation.json IR v4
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
    irRaw = JSON.parse(new TextDecoder().decode(irBytes));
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

  // Hydrate AssetRegistry from verified archive files & check asset binary magic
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

  const assetHashesVerified = manifest.files.filter((f) => f.role === 'asset').length;

  return {
    ok: true,
    trustState,
    ...(signatureVerification ? { signatureVerification } : {}),
    integrityReport: {
      verified: true,
      manifestSha256,
      filesVerified: manifest.files.length,
      assetHashesVerified,
      totalUncompressedBytes: totalUncompressedRead,
    },
    authenticity,
    compatibility,
    manifest,
    presentation,
    registry,
    assetAudit,
    extractedFiles: extracted,
  };
}

// ─── Test / Contract Assembly Helper ──────────────────────────────────────────

export interface AssembleR1ptArchiveInput {
  presentation: PresentationIRv4;
  registry: AssetRegistry;
  extraFiles?: PackageFilePayload[];
  signing?: {
    keyId: string;
    privateKeyPem: string;
    signedAt?: string;
  };
  formatVersion?: string;
  minReaderFormatVersion?: string;
  minCompatiblePlayerVersion?: string;
  entrypoints?: R1ptManifest['entrypoints'];
}

/**
 * Contract test helper to build spec-compliant `.r1pt` ZIP archives in memory.
 * (Not a production Studio exporter UI/route — Phase 5 handles production export.)
 */
export async function assembleR1ptTestArchive(
  input: AssembleR1ptArchiveInput,
): Promise<{ buffer: Uint8Array; manifest: R1ptManifest; signature?: R1ptSignatureEnvelope }> {
  const irJsonBytes = canonicalizeJsonBytes(input.presentation);
  const files: PackageFilePayload[] = [
    {
      path: R1PT_MIMETYPE_PATH,
      bytes: new TextEncoder().encode(R1PT_MIME_TYPE),
      mimeType: 'text/plain',
      role: 'mimetype',
    },
    {
      path: R1PT_PRESENTATION_IR_PATH,
      bytes: irJsonBytes,
      mimeType: 'application/json',
      role: 'ir',
    },
  ];

  for (const rec of input.registry.listRecords()) {
    const bytes = input.registry.getBytes(rec.assetId);
    if (!bytes) {
      throw new Error(`Missing bytes in AssetRegistry for "${rec.assetId}" while assembling test archive.`);
    }
    files.push({
      path: rec.packagePath,
      bytes,
      mimeType: rec.mimeType,
      role: 'asset',
    });
  }

  if (input.extraFiles) {
    files.push(...input.extraFiles);
  }

  const canonical = buildCanonicalR1ptManifest({
    formatVersion: input.formatVersion,
    minReaderFormatVersion: input.minReaderFormatVersion,
    minCompatiblePlayerVersion: input.minCompatiblePlayerVersion,
    createdAt: input.presentation.metadata.createdAt || '2026-12-06T00:00:00.000Z',
    updatedAt: input.presentation.metadata.updatedAt || '2026-12-06T00:00:00.000Z',
    presentation: {
      id: input.presentation.id,
      title: input.presentation.title,
      slideCount: input.presentation.slides.length,
      stage: {
        width: input.presentation.stage.width,
        height: input.presentation.stage.height,
        aspectRatio: input.presentation.stage.aspectRatio,
      },
    },
    runtime: input.presentation.runtime,
    entrypoints: input.entrypoints,
    files,
  });

  const zip = new JSZip();
  zip.file(R1PT_MIMETYPE_PATH, new TextEncoder().encode(R1PT_MIME_TYPE), {
    compression: 'STORE',
  });
  for (const f of files) {
    if (f.path === R1PT_MIMETYPE_PATH) continue;
    zip.file(f.path, f.bytes, {
      compression: f.role === 'asset' || f.role === 'thumbnail' ? 'STORE' : 'DEFLATE',
    });
  }
  zip.file(R1PT_MANIFEST_PATH, canonical.canonicalBytes, { compression: 'DEFLATE' });

  let signature: R1ptSignatureEnvelope | undefined;
  if (input.signing) {
    signature = signCanonicalManifest({
      canonicalManifestBytes: canonical.canonicalBytes,
      privateKeyPem: input.signing.privateKeyPem,
      keyId: input.signing.keyId,
      signedAt: input.signing.signedAt,
    });
    zip.file(R1PT_SIGNATURE_PATH, serializeSignatureEnvelope(signature), {
      compression: 'DEFLATE',
    });
  }

  const buffer = await zip.generateAsync({ type: 'uint8array' });
  return { buffer, manifest: canonical.manifest, signature };
}
