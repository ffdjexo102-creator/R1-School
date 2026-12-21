import { createPrivateKey, createPublicKey, sign as cryptoSign, verify as cryptoVerify } from 'node:crypto';
import JSZip from 'jszip';
import {
  IntegrityError,
  R1ptManifestSchema,
  SchemaValidationError,
  SignatureError,
  ZipSecurityError,
} from '@r1/contracts';
import {
  computeSha256Hex,
  signManifest,
  validateZipEntries,
  verifySha256Hex,
  type ZipEntryMetadata,
} from '@r1/security';
import { containsPrivateKeyMaterial } from '@r1/security/publisher-signing';
import { OFFICIAL_R1_KEY_ID } from '@r1/security/trusted-keys';
import { readR1ptPackage } from './reader';

const STUDIO_V4_SIGNATURE_PATH = 'META-INF/signature.json';
const STUDIO_V4_DOMAIN_PREFIX = Buffer.from('R1PT-MANIFEST-SIG-V1\n', 'utf8');
const STUDIO_V4_DETERMINISTIC_DATE = new Date('2026-01-01T00:00:00.000Z');
const FORBIDDEN_EMBEDDED_KEY_FIELDS = [
  'publicKey',
  'publicKeyPem',
  'pubKey',
  'privateKey',
  'privateKeyPem',
  'jwk',
  'certificate',
  'cert',
  'x5c',
] as const;

export type SignableR1ptFormat = 'engine-v3.2.1' | 'legacy-studio-v4';

export interface SignR1ptArchiveOptions {
  keyId?: string;
  privateKeyPem: string;
  publicKeyPem: string;
  signedAt?: string;
}

export interface SignR1ptArchiveResult {
  readonly format: SignableR1ptFormat;
  readonly keyId: string;
  readonly bytes: Uint8Array;
  readonly packageSha256: string;
  readonly manifestSha256: string;
  readonly signedAt: string;
}

function checkRawZipEntryName(rawName: string): void {
  const clean = rawName.endsWith('/') ? rawName.slice(0, -1) : rawName;
  if (!clean) return;
  if (
    clean.includes('\0') ||
    clean.includes('\\') ||
    clean.startsWith('/') ||
    /^[a-zA-Z]:/.test(clean) ||
    clean.split('/').some((seg) => seg === '..' || seg === '.')
  ) {
    throw new ZipSecurityError(`Path traversal or unsafe raw ZIP entry detected: ${JSON.stringify(rawName)}`, {
      path: rawName,
    });
  }
}

function assertNoRawZipTraversal(zipBytes: Uint8Array): void {
  if (zipBytes.byteLength < 22) {
    throw new ZipSecurityError('Archive is too small to be a valid ZIP file');
  }
  const buf = Buffer.from(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  if (
    buf[0] !== 0x50 ||
    buf[1] !== 0x4b ||
    !((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06))
  ) {
    throw new ZipSecurityError('File is not a valid ZIP/.r1pt archive');
  }

  if (buf.readUInt32LE(0) === 0x04034b50 && buf.length >= 30) {
    const nameLen = buf.readUInt16LE(26);
    if (30 + nameLen <= buf.length) {
      checkRawZipEntryName(buf.subarray(30, 30 + nameLen).toString('utf8'));
    }
  }

  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) {
    throw new ZipSecurityError('Missing ZIP End of Central Directory record');
  }

  const cdOffset = buf.readUInt32LE(eocd + 16);
  const cdSize = buf.readUInt32LE(eocd + 12);
  let cdPos = cdOffset;
  const cdEnd = Math.min(buf.length, cdOffset + cdSize);
  while (cdPos + 46 <= cdEnd) {
    if (buf.readUInt32LE(cdPos) !== 0x02014b50) break;
    const nameLen = buf.readUInt16LE(cdPos + 28);
    const extraLen = buf.readUInt16LE(cdPos + 30);
    const commentLen = buf.readUInt16LE(cdPos + 32);
    const nameStart = cdPos + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > buf.length) break;
    checkRawZipEntryName(buf.subarray(nameStart, nameEnd).toString('utf8'));
    cdPos = nameEnd + extraLen + commentLen;
  }
}

function isZipSymlink(entry: JSZip.JSZipObject): boolean {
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

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function canonicalizeStudioJson(value: unknown, ancestors = new WeakSet<object>()): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) {
        throw new Error(`Canonical JSON cannot encode non-finite number: ${String(value)}`);
      }
      return Object.is(value, -0) ? '0' : JSON.stringify(value);
    case 'string':
      return JSON.stringify(value);
    case 'object': {
      const obj = value as object;
      if (ancestors.has(obj)) throw new Error('Canonical JSON cannot encode circular references');
      ancestors.add(obj);
      try {
        if (Array.isArray(obj)) {
          return `[${obj.map((item) => (item === undefined ? 'null' : canonicalizeStudioJson(item, ancestors))).join(',')}]`;
        }
        const record = obj as Record<string, unknown>;
        const keys = Object.keys(record).sort(compareCodeUnits);
        const parts: string[] = [];
        for (const key of keys) {
          const prop = record[key];
          if (prop === undefined) continue;
          parts.push(`${JSON.stringify(key)}:${canonicalizeStudioJson(prop, ancestors)}`);
        }
        return `{${parts.join(',')}}`;
      } finally {
        ancestors.delete(obj);
      }
    }
    default:
      throw new Error(`Canonical JSON cannot encode value of type ${typeof value}`);
  }
}

function assertArchiveHasNoPrivateKey(entries: Map<string, Uint8Array>): void {
  for (const [entryPath, bytes] of entries.entries()) {
    if (/\.(?:png|jpe?g|webp|avif|gif|ico|woff2?|ttf|wasm|mp4|webm|glb)$/i.test(entryPath)) continue;
    if (containsPrivateKeyMaterial(bytes)) {
      throw new SchemaValidationError(`Refusing to sign archive containing private key material in "${entryPath}".`);
    }
  }
}

function assertEnvelopeNoEmbeddedKeys(obj: Record<string, unknown>): void {
  for (const key of FORBIDDEN_EMBEDDED_KEY_FIELDS) {
    if (key in obj) {
      throw new SchemaValidationError(`Signature object must not contain forbidden field "${key}".`);
    }
  }
}

/**
 * Signs an existing validated `.r1pt` archive buffer (supporting both Engine v3.2.1
 * inline `manifest.signature` and legacy Studio 4.0 v4 detached `META-INF/signature.json`)
 * and immediately self-verifies the signed output against `publicKeyPem`.
 */
export async function signR1ptArchiveBytes(
  zipBytes: Uint8Array,
  options: SignR1ptArchiveOptions,
): Promise<SignR1ptArchiveResult> {
  const keyId = (options.keyId ?? OFFICIAL_R1_KEY_ID).trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(keyId)) {
    throw new SchemaValidationError(`Invalid signing keyId "${keyId}".`);
  }

  assertNoRawZipTraversal(zipBytes);

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBytes, { createFolders: false });
  } catch (err) {
    throw new ZipSecurityError(
      `Malformed .r1pt ZIP archive: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const allEntries = Object.values(zip.files);
  const entryBuffers = new Map<string, Uint8Array>();
  const meta: ZipEntryMetadata[] = [];
  const seenLower = new Set<string>();

  for (const entry of allEntries) {
    const rawName = (entry as { unsafeOriginalName?: string }).unsafeOriginalName ?? entry.name;
    if (isZipSymlink(entry)) {
      throw new ZipSecurityError(`Symbolic link entries are forbidden in .r1pt archives: "${rawName}"`);
    }
    if (entry.dir) continue;
    checkRawZipEntryName(rawName);
    const lower = rawName.toLowerCase();
    if (seenLower.has(lower)) {
      throw new ZipSecurityError(`Duplicate or case-colliding archive entry: "${rawName}"`);
    }
    seenLower.add(lower);
    const bytes = await entry.async('uint8array');
    const rawCompressed = (entry as unknown as { _data?: { compressedSize?: number } })._data?.compressedSize;
    meta.push({
      path: rawName,
      uncompressedBytes: bytes.byteLength,
      compressedBytes: typeof rawCompressed === 'number' ? rawCompressed : undefined,
    });
    entryBuffers.set(rawName, bytes);
  }

  validateZipEntries(meta);
  assertArchiveHasNoPrivateKey(entryBuffers);

  const manifestBytes = entryBuffers.get('manifest.json');
  if (!manifestBytes) {
    throw new SchemaValidationError('Package is missing required manifest.json');
  }

  let rawManifest: unknown;
  try {
    rawManifest = JSON.parse(Buffer.from(manifestBytes).toString('utf8'));
  } catch {
    throw new SchemaValidationError('manifest.json is not valid JSON');
  }
  if (!rawManifest || typeof rawManifest !== 'object' || Array.isArray(rawManifest)) {
    throw new SchemaValidationError('manifest.json must be a JSON object');
  }
  const manifestObj = rawManifest as Record<string, unknown>;
  const signedAt = options.signedAt ?? new Date().toISOString();

  // ── Path A: Engine v3.2.1 (.r1pt with `schemaVersion` + `deck.json` + `tokens.json`) ──
  if (
    typeof manifestObj.schemaVersion === 'string' &&
    entryBuffers.has('deck.json') &&
    entryBuffers.has('tokens.json')
  ) {
    const parsed = R1ptManifestSchema.safeParse(manifestObj);
    if (!parsed.success) {
      throw new SchemaValidationError('v3.2.1 manifest.json failed strict schema validation', {
        issues: parsed.error.issues,
      });
    }
    const baseManifest = { ...parsed.data };
    delete (baseManifest as { signature?: unknown }).signature;

    // Verify all files and SHA-256 digests BEFORE signing
    for (const fileName of entryBuffers.keys()) {
      if (fileName === 'manifest.json') continue;
      if (!(fileName in baseManifest.files)) {
        throw new IntegrityError(`Refusing to sign archive with undeclared file: ${fileName}`, { path: fileName });
      }
    }
    for (const [declaredPath, expectedHash] of Object.entries(baseManifest.files)) {
      const bytes = entryBuffers.get(declaredPath);
      if (!bytes) {
        throw new IntegrityError(`Refusing to sign archive missing declared file: ${declaredPath}`, {
          path: declaredPath,
        });
      }
      if (!verifySha256Hex(bytes, expectedHash)) {
        throw new IntegrityError(`Refusing to sign archive with SHA-256 mismatch on ${declaredPath}`, {
          path: declaredPath,
        });
      }
    }

    const signedManifest = signManifest(baseManifest, keyId, options.privateKeyPem);
    assertEnvelopeNoEmbeddedKeys(signedManifest.signature as unknown as Record<string, unknown>);
    R1ptManifestSchema.parse(signedManifest);

    const signedManifestBytes = new Uint8Array(Buffer.from(JSON.stringify(signedManifest, null, 2), 'utf8'));
    if (containsPrivateKeyMaterial(signedManifestBytes)) {
      throw new SignatureError('Aborting: private key material detected in signed manifest.');
    }

    const fixedDate = new Date(signedManifest.createdAt);
    const outZip = new JSZip();
    outZip.file('manifest.json', signedManifestBytes, {
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
      createFolders: false,
      date: fixedDate,
    });
    const sortedPayloadPaths = [...entryBuffers.keys()].filter((p) => p !== 'manifest.json').sort();
    for (const p of sortedPayloadPaths) {
      outZip.file(p, entryBuffers.get(p)!, {
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
        createFolders: false,
        date: fixedDate,
      });
    }
    const signedBytes = await outZip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    // Self-verify signed archive against caller-supplied public key
    const selfCheck = await readR1ptPackage(signedBytes, {
      pinnedKeys: { [keyId]: options.publicKeyPem },
    });
    if (selfCheck.authenticity.status !== 'VERIFIED_OFFICIAL' || selfCheck.authenticity.keyId !== keyId) {
      throw new SignatureError('Post-sign self-verification failed for Engine v3.2.1 archive.');
    }

    return {
      format: 'engine-v3.2.1',
      keyId,
      bytes: signedBytes,
      packageSha256: computeSha256Hex(signedBytes),
      manifestSha256: computeSha256Hex(signedManifestBytes),
      signedAt,
    };
  }

  // ── Path B: Legacy Studio 4.0 v4 (`format: "r1pt"` + `presentation.json`) ──
  if (manifestObj.format === 'r1pt' && entryBuffers.has('presentation.json') && Array.isArray(manifestObj.files)) {
    const fileEntries = manifestObj.files as Array<{ path?: string; sha256?: string; byteLength?: number; role?: string }>;
    const declaredPaths = new Set<string>();
    const roleByPath = new Map<string, string>();

    for (const item of fileEntries) {
      if (!item || typeof item.path !== 'string' || typeof item.sha256 !== 'string') {
        throw new SchemaValidationError('Invalid file entry inside Studio 4.0 manifest.json');
      }
      declaredPaths.add(item.path);
      roleByPath.set(item.path, typeof item.role === 'string' ? item.role : '');
      const bytes = entryBuffers.get(item.path);
      if (!bytes) {
        throw new IntegrityError(`Refusing to sign archive missing declared file: ${item.path}`, {
          path: item.path,
        });
      }
      if (typeof item.byteLength === 'number' && bytes.byteLength !== item.byteLength) {
        throw new IntegrityError(`Refusing to sign archive with size mismatch on ${item.path}`, {
          path: item.path,
        });
      }
      if (!verifySha256Hex(bytes, item.sha256)) {
        throw new IntegrityError(`Refusing to sign archive with SHA-256 mismatch on ${item.path}`, {
          path: item.path,
        });
      }
    }

    for (const fileName of entryBuffers.keys()) {
      if (fileName === 'manifest.json' || fileName === STUDIO_V4_SIGNATURE_PATH) continue;
      if (!declaredPaths.has(fileName)) {
        throw new IntegrityError(`Refusing to sign archive with undeclared file: ${fileName}`, {
          path: fileName,
        });
      }
    }

    const canonicalManifestBytes = Buffer.from(canonicalizeStudioJson(manifestObj), 'utf8');
    const manifestSha256 = computeSha256Hex(canonicalManifestBytes);
    const signingMessage = Buffer.concat([STUDIO_V4_DOMAIN_PREFIX, canonicalManifestBytes]);
    const privKeyObj = createPrivateKey(options.privateKeyPem);
    const rawSig = cryptoSign(null, signingMessage, privKeyObj);

    const envelope = {
      algorithm: 'Ed25519',
      keyId,
      manifestSha256,
      signature: rawSig.toString('base64url'),
      signatureVersion: '1.0.0',
      signedAt,
    };
    assertEnvelopeNoEmbeddedKeys(envelope);
    const envelopeBytes = Buffer.from(canonicalizeStudioJson(envelope), 'utf8');
    if (containsPrivateKeyMaterial(envelopeBytes)) {
      throw new SignatureError('Aborting: private key material detected in detached signature.');
    }

    const outZip = new JSZip();
    const mimetypeBytes = entryBuffers.get('mimetype');
    if (mimetypeBytes) {
      outZip.file('mimetype', mimetypeBytes, {
        compression: 'STORE',
        createFolders: false,
        date: STUDIO_V4_DETERMINISTIC_DATE,
      });
    }

    const sortedPaths = [...declaredPaths].filter((p) => p !== 'mimetype').sort(compareCodeUnits);
    for (const p of sortedPaths) {
      const role = roleByPath.get(p) ?? '';
      const useStore = role === 'asset' || role === 'thumbnail';
      outZip.file(p, entryBuffers.get(p)!, {
        compression: useStore ? 'STORE' : 'DEFLATE',
        ...(useStore ? {} : { compressionOptions: { level: 6 } }),
        createFolders: false,
        date: STUDIO_V4_DETERMINISTIC_DATE,
      });
    }

    outZip.file('manifest.json', canonicalManifestBytes, {
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
      createFolders: false,
      date: STUDIO_V4_DETERMINISTIC_DATE,
    });
    outZip.file(STUDIO_V4_SIGNATURE_PATH, envelopeBytes, {
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
      createFolders: false,
      date: STUDIO_V4_DETERMINISTIC_DATE,
    });
    for (const e of Object.values(outZip.files)) {
      e.date = STUDIO_V4_DETERMINISTIC_DATE;
    }

    const signedBytes = await outZip.generateAsync({ type: 'uint8array', platform: 'UNIX' });

    // Self-verify signature immediately using publicKeyPem
    const pubKeyObj = createPublicKey(options.publicKeyPem);
    const ok = cryptoVerify(null, signingMessage, pubKeyObj, rawSig);
    if (!ok) {
      throw new SignatureError('Post-sign self-verification failed for Studio 4.0 v4 archive.');
    }

    return {
      format: 'legacy-studio-v4',
      keyId,
      bytes: signedBytes,
      packageSha256: computeSha256Hex(signedBytes),
      manifestSha256,
      signedAt,
    };
  }

  throw new SchemaValidationError(
    'Unsupported .r1pt archive format; expected Engine v3.2.1 (deck.json + tokens.json) or Studio 4.0 v4 (presentation.json).',
  );
}
