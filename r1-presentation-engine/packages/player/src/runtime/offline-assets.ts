import { sanitizeSvg } from '@r1/security/svg-sanitizer';

export interface BinaryAssetInput {
  bytes: Uint8Array;
  mimeType: 'image/webp' | 'image/avif' | 'image/svg+xml';
}

export interface OfflineAssetStats {
  createdCount: number;
  revokedCount: number;
  activeCount: number;
}

/**
 * In-memory offline asset store converting package bytes into local `blob:` URLs
 * with defense-in-depth SVG sanitization and deterministic `revokeObjectURL` cleanup.
 */
export class OfflineAssetStore {
  private readonly urls = new Map<string, string>();
  private created = 0;
  private revoked = 0;

  constructor(assets?: Map<string, BinaryAssetInput> | Record<string, BinaryAssetInput>) {
    if (!assets) return;
    const entries = assets instanceof Map ? [...assets.entries()] : Object.entries(assets);
    for (const [assetId, asset] of entries) {
      this.register(assetId, asset);
    }
  }

  register(assetId: string, asset: BinaryAssetInput): string {
    const existing = this.urls.get(assetId);
    if (existing) {
      this.revokeUrl(existing);
    }

    let safeBytes: Uint8Array = asset.bytes;
    if (asset.mimeType === 'image/svg+xml') {
      const text = new TextDecoder().decode(asset.bytes);
      const sanitized = sanitizeSvg(text);
      safeBytes = new TextEncoder().encode(sanitized.sanitizedSvg);
    }

    const blobPart = new Uint8Array(safeBytes).buffer as ArrayBuffer;
    const blob = new Blob([blobPart], { type: asset.mimeType });
    const url = URL.createObjectURL(blob);
    this.urls.set(assetId, url);
    this.created += 1;
    return url;
  }

  resolve(assetId: string): string | undefined {
    return this.urls.get(assetId);
  }

  getStats(): OfflineAssetStats {
    return {
      createdCount: this.created,
      revokedCount: this.revoked,
      activeCount: this.urls.size,
    };
  }

  private revokeUrl(url: string): void {
    try {
      URL.revokeObjectURL(url);
    } finally {
      this.revoked += 1;
    }
  }

  revokeAll(): void {
    for (const url of this.urls.values()) {
      this.revokeUrl(url);
    }
    this.urls.clear();
  }
}
