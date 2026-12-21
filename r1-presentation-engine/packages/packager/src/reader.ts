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
import {
  PINNED_PUBLIC_KEYS,
  validateZipEntries,
  verifyPackageAuthenticity,
  verifySha256Hex,
  type ZipEntryMetadata,
} from '@r1/security';
import { CURRENT_PLAYER_VERSION, migrateDeckSchema, type MigrationReport } from './migrator';

export interface ReadR1ptOptions {
  pinnedKeys?: Readonly<Record<string, string>>;
  currentPlayerVersion?: SemVer;
}

export interface LoadedR1ptPackage {
  manifest: R1ptManifest;
  tokens: DesignTokens;
  deck: DeckDocument;
  assets: Map<string, { path: string; bytes: Uint8Array }>;
  authenticity: AuthenticityResult;
  migration: MigrationReport;
}

/**
 * Untrusted `.r1pt` reader enforcing the locked Zero-Trust pipeline (Spec §4.6 & §6.4):
 * 1. ZIP entry path / duplicate / size / bomb guard
 * 2. Strict `manifest.json` Zod validation
 * 3. Mandatory SHA-256 verification on every non-manifest file (and no undeclared files)
 * 4. Pinned Ed25519 authenticity check (HARD REJECT on `INVALID_SIGNATURE`)
 * 5. SemVer Schema Migrator + strict `tokens.json` & `deck.json` validation
 */
/**
 * Inspects raw ZIP central-directory filenames BEFORE `JSZip.loadAsync` because
 * JSZip silently strips leading `../` segments when normalizing paths.
 */
function assertNoRawZipTraversal(zipBytes: Uint8Array): void {
  const buf = Buffer.from(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  let offset = 0;
  const CEN_SIG = 0x02014b50;
  const LOC_SIG = 0x04034b50;

  while (offset + 30 <= buf.length) {
    const sig = buf.readUInt32LE(offset);
    if (sig === LOC_SIG) {
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      const nameStart = offset + 30;
      const nameEnd = nameStart + nameLen;
      if (nameEnd <= buf.length) {
        const rawName = buf.subarray(nameStart, nameEnd).toString('utf8');
        checkRawZipEntryName(rawName);
      }
      offset = nameEnd + extraLen;
      // Search forward safely via central directory below if compressed bytes contain signatures
      break;
    }
    offset += 1;
  }

  // Always scan the End of Central Directory & every Central Directory entry
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return;

  const cdOffset = buf.readUInt32LE(eocd + 16);
  const cdSize = buf.readUInt32LE(eocd + 12);
  let cdPos = cdOffset;
  const cdEnd = Math.min(buf.length, cdOffset + cdSize);
  while (cdPos + 46 <= cdEnd) {
    if (buf.readUInt32LE(cdPos) !== CEN_SIG) break;
    const nameLen = buf.readUInt16LE(cdPos + 28);
    const extraLen = buf.readUInt16LE(cdPos + 30);
    const commentLen = buf.readUInt16LE(cdPos + 32);
    const nameStart = cdPos + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > buf.length) break;
    const rawName = buf.subarray(nameStart, nameEnd).toString('utf8');
    checkRawZipEntryName(rawName);
    cdPos = nameEnd + extraLen + commentLen;
  }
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

export async function readR1ptPackage(
  zipBytes: Uint8Array,
  options: ReadR1ptOptions = {},
): Promise<LoadedR1ptPackage> {
  assertNoRawZipTraversal(zipBytes);

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBytes);
  } catch (err) {
    throw new ZipSecurityError(
      `Malformed .r1pt ZIP archive: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const fileEntries = Object.values(zip.files).filter((entry) => !entry.dir);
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

  // Step 1: ZIP security guard
  validateZipEntries(meta);

  // Step 2: Strict manifest validation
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

  const manifestParsed = R1ptManifestSchema.safeParse(rawManifest);
  if (!manifestParsed.success) {
    throw new SchemaValidationError('manifest.json failed strict schema validation', {
      issues: manifestParsed.error.issues,
    });
  }
  const manifest = manifestParsed.data;

  // Step 3: Mandatory SHA-256 verification (every declared file + reject unexpected files)
  for (const fileName of entryBuffers.keys()) {
    if (fileName === 'manifest.json') continue;
    if (!(fileName in manifest.files)) {
      throw new IntegrityError(`Undeclared file found inside archive: ${fileName}`, { path: fileName });
    }
  }

  for (const [declaredPath, expectedHash] of Object.entries(manifest.files)) {
    const bytes = entryBuffers.get(declaredPath);
    if (!bytes) {
      throw new IntegrityError(`Declared file missing from archive: ${declaredPath}`, { path: declaredPath });
    }
    if (!verifySha256Hex(bytes, expectedHash)) {
      throw new IntegrityError(`SHA-256 integrity check failed for ${declaredPath}`, { path: declaredPath });
    }
  }

  // Step 4: Ed25519 authenticity check against Pinned Public Key Ring
  const authenticity = verifyPackageAuthenticity(manifest, options.pinnedKeys ?? PINNED_PUBLIC_KEYS);
  if (authenticity.status === 'INVALID_SIGNATURE') {
    throw new SignatureError(`Package signature rejected: ${authenticity.reason}`, {
      keyId: authenticity.keyId,
      reasonCode: authenticity.reasonCode,
      reason: authenticity.reason,
    });
  }

  // Step 5: Parse tokens.json and migrate/validate deck.json
  const tokensBytes = entryBuffers.get('tokens.json');
  const deckBytes = entryBuffers.get('deck.json');
  if (!tokensBytes || !deckBytes) {
    throw new SchemaValidationError('Package must contain both tokens.json and deck.json');
  }

  let rawTokens: unknown;
  let rawDeck: unknown;
  try {
    rawTokens = JSON.parse(Buffer.from(tokensBytes).toString('utf8'));
    rawDeck = JSON.parse(Buffer.from(deckBytes).toString('utf8'));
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

  // Resolve asset map
  const assets = new Map<string, { path: string; bytes: Uint8Array }>();
  for (const [assetId, assetPath] of Object.entries(manifest.assets)) {
    const assetBytes = entryBuffers.get(assetPath);
    if (!assetBytes) {
      throw new IntegrityError(`Asset "${assetId}" points to missing archive file "${assetPath}"`, {
        assetId,
        path: assetPath,
      });
    }
    assets.set(assetId, { path: assetPath, bytes: assetBytes });
  }

  return {
    manifest,
    tokens: tokensParsed.data,
    deck,
    assets,
    authenticity,
    migration,
  };
}
