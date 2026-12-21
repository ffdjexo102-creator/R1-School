import { z } from 'zod';

/**
 * Portable POSIX relative asset path inside `.r1pt` packages.
 * Rejects path traversal, absolute paths, backslashes, drive letters, and URLs.
 */
export const PosixAssetPathSchema = z
  .string()
  .min(1)
  .max(256)
  .refine((p) => !p.includes('\0'), 'Null byte is forbidden')
  .refine((p) => !p.includes('\\'), 'Backslashes are forbidden; use POSIX "/" separators')
  .refine((p) => !p.startsWith('/'), 'Absolute paths are forbidden')
  .refine((p) => !/^[a-zA-Z]:/.test(p), 'Windows drive paths are forbidden')
  .refine((p) => !/^(?:https?|data|blob|file|javascript):/i.test(p), 'URL schemes are forbidden in package paths')
  .refine(
    (p) => p.split('/').every((seg) => seg.length > 0 && seg !== '.' && seg !== '..'),
    'Empty segments and path traversal (./ or ../) are forbidden',
  );
export type PosixAssetPath = z.infer<typeof PosixAssetPathSchema>;

export const AssetIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, 'assetId must be a simple identifier (no slashes, URLs, or colons)');
export type AssetId = z.infer<typeof AssetIdSchema>;

export const AssetMimeTypeSchema = z.enum(['image/webp', 'image/avif', 'image/svg+xml']);
export type AssetMimeType = z.infer<typeof AssetMimeTypeSchema>;

export const AssetSourceSchema = z.enum(['cache', 'pexels', 'procedural_svg']);
export type AssetSource = z.infer<typeof AssetSourceSchema>;

/** Inert metadata only — never fetched automatically by the runtime. */
export const AssetAttributionSchema = z
  .object({
    author: z.string().min(1).max(200),
    sourceUrl: z.string().url().max(1024),
  })
  .strict();
export type AssetAttribution = z.infer<typeof AssetAttributionSchema>;

export interface ResolvedAsset {
  assetId: string;
  packagePath: string;
  bytes: Uint8Array;
  mimeType: AssetMimeType;
  source: AssetSource;
  attribution?: AssetAttribution;
}

export interface IAssetResolver {
  resolve(queries: Array<{ assetId: string; query: string }>): Promise<ResolvedAsset[]>;
}
