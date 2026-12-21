import JSZip from 'jszip';
import {
  AssetAttributionSchema,
  DeckDocumentSchema,
  DesignTokensSchema,
  PosixAssetPathSchema,
  R1ptManifestSchema,
  SchemaValidationError,
  type AssetAttribution,
  type DeckDocument,
  type DesignTokens,
  type R1ptManifest,
  type ResolvedAsset,
  type SlideElement,
} from '@r1/contracts';
import { computeSha256Hex, sanitizeSvg, signManifest, validateZipEntries } from '@r1/security';
import { CURRENT_SCHEMA_VERSION } from './migrator';

export interface BuildR1ptOptions {
  deck: DeckDocument;
  tokens: DesignTokens;
  assets?: ResolvedAsset[];
  attributions?: Record<string, AssetAttribution>;
  createdAt?: string;
  minPlayerVersion?: string;
  signingKey?: { keyId: string; privateKeyPem: string };
}

function collectReferencedAssetIds(elements: SlideElement[], out: Set<string>): void {
  for (const el of elements) {
    if (el.primitive === 'MediaFrame') {
      out.add(el.props.assetId);
    } else if (el.primitive === 'BentoCard') {
      collectReferencedAssetIds(el.props.childrenPrimitives as SlideElement[], out);
    }
  }
}

function hasForbiddenDeckUrl(value: unknown): boolean {
  if (typeof value === 'string') {
    return /^(?:https?:\/\/|file:\/\/|[a-zA-Z]:\\|\\\\)/i.test(value.trim());
  }
  if (Array.isArray(value)) {
    return value.some(hasForbiddenDeckUrl);
  }
  if (value && typeof value === 'object') {
    return Object.values(value).some(hasForbiddenDeckUrl);
  }
  return false;
}

/**
 * Deterministic `.r1pt` thin-package builder (Spec §4.6).
 * Produces a ZIP containing:
 *   - `manifest.json`
 *   - `tokens.json`
 *   - `deck.json`
 *   - `assets/...`
 */
export async function buildR1ptPackage(options: BuildR1ptOptions): Promise<{
  bytes: Uint8Array;
  manifest: R1ptManifest;
}> {
  const deckParsed = DeckDocumentSchema.safeParse(options.deck);
  if (!deckParsed.success) {
    throw new SchemaValidationError('Invalid deck document', { issues: deckParsed.error.issues });
  }
  const tokensParsed = DesignTokensSchema.safeParse(options.tokens);
  if (!tokensParsed.success) {
    throw new SchemaValidationError('Invalid design tokens', { issues: tokensParsed.error.issues });
  }

  const deck = deckParsed.data;
  const tokens = tokensParsed.data;

  if (hasForbiddenDeckUrl(deck)) {
    throw new SchemaValidationError(
      'deck.json must not contain http/https URLs or local OS filesystem paths; use assetId references only',
    );
  }

  const assetsMap: Record<string, string> = {};
  const attributions: Record<string, AssetAttribution> = {};
  const filePayloads = new Map<string, Uint8Array>();

  if (options.attributions) {
    for (const [assetId, attr] of Object.entries(options.attributions)) {
      attributions[assetId] = AssetAttributionSchema.parse(attr);
    }
  }

  for (const asset of options.assets ?? []) {
    const pathCheck = PosixAssetPathSchema.safeParse(asset.packagePath);
    if (!pathCheck.success || !asset.packagePath.startsWith('assets/')) {
      throw new SchemaValidationError(
        `Asset "${asset.assetId}" must use a POSIX relative path under "assets/", got ${JSON.stringify(asset.packagePath)}`,
      );
    }
    let bytes = asset.bytes;
    if (asset.mimeType === 'image/svg+xml') {
      const sanitized = sanitizeSvg(Buffer.from(bytes).toString('utf8'));
      bytes = new Uint8Array(Buffer.from(sanitized.sanitizedSvg, 'utf8'));
    }
    assetsMap[asset.assetId] = asset.packagePath;
    filePayloads.set(asset.packagePath, bytes);
    if (asset.attribution) {
      attributions[asset.assetId] = AssetAttributionSchema.parse(asset.attribution);
    }
  }

  // Ensure every MediaFrame.assetId resolves to a packaged asset
  const referenced = new Set<string>();
  for (const slide of deck.slides) {
    collectReferencedAssetIds(slide.elements, referenced);
  }
  for (const id of referenced) {
    if (!assetsMap[id]) {
      throw new SchemaValidationError(`Slide references missing assetId "${id}" not bundled in package`);
    }
  }

  const deckBytes = new Uint8Array(Buffer.from(JSON.stringify(deck, null, 2), 'utf8'));
  const tokensBytes = new Uint8Array(Buffer.from(JSON.stringify(tokens, null, 2), 'utf8'));
  filePayloads.set('deck.json', deckBytes);
  filePayloads.set('tokens.json', tokensBytes);

  // Enforce archive size & path guards before sealing
  const entryMeta = [...filePayloads.entries()].map(([p, b]) => ({
    path: p,
    uncompressedBytes: b.byteLength,
  }));
  validateZipEntries([...entryMeta, { path: 'manifest.json', uncompressedBytes: 1024 }]);

  // Mandatory SHA-256 over every non-manifest file in sorted key order
  const sortedPaths = [...filePayloads.keys()].sort();
  const filesDigests: Record<string, string> = {};
  for (const p of sortedPaths) {
    filesDigests[p] = computeSha256Hex(filePayloads.get(p)!);
  }

  const baseManifest: Omit<R1ptManifest, 'signature'> = {
    schemaVersion: deck.schemaVersion,
    minPlayerVersion: options.minPlayerVersion ?? CURRENT_SCHEMA_VERSION,
    deckId: deck.deckId,
    title: deck.title,
    createdAt: options.createdAt ?? new Date().toISOString(),
    assets: assetsMap,
    files: filesDigests,
    ...(Object.keys(attributions).length > 0 ? { attributions } : {}),
  };

  const manifest: R1ptManifest = options.signingKey
    ? signManifest(baseManifest, options.signingKey.keyId, options.signingKey.privateKeyPem)
    : baseManifest;

  R1ptManifestSchema.parse(manifest);

  const zip = new JSZip();
  const fixedDate = new Date(manifest.createdAt);
  zip.file('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'), { date: fixedDate });
  for (const p of sortedPaths) {
    zip.file(p, filePayloads.get(p)!, { date: fixedDate });
  }

  const out = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return { bytes: out, manifest };
}
