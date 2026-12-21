import { z } from 'zod';
import { AssetAttributionSchema, AssetIdSchema, PosixAssetPathSchema } from './assets';

export const SemVerSchema = z
  .string()
  .regex(/^\d+\.\d+\.\d+$/, 'Version must follow strict SemVer (e.g. "3.2.1")');
export type SemVer = z.infer<typeof SemVerSchema>;

export const Sha256HexSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, 'SHA-256 digest must be 64 lowercase hex characters');
export type Sha256Hex = z.infer<typeof Sha256HexSchema>;

export const PackageAuthenticityStatusSchema = z.enum([
  'VERIFIED_OFFICIAL',
  'UNSIGNED_LOCAL',
  'INVALID_SIGNATURE',
]);
export type PackageAuthenticityStatus = z.infer<typeof PackageAuthenticityStatusSchema>;

export const PackageSignatureSchema = z
  .object({
    algorithm: z.literal('Ed25519'),
    keyId: z.string().min(1).max(128),
    value: z.string().min(1).max(256),
  })
  .strict();
export type PackageSignature = z.infer<typeof PackageSignatureSchema>;

export const R1ptManifestSchema = z
  .object({
    schemaVersion: SemVerSchema,
    minPlayerVersion: SemVerSchema,
    deckId: z.string().min(1).max(128),
    title: z.string().min(1).max(300),
    createdAt: z.string().datetime(),
    /** Maps assetId -> POSIX relative path inside the archive (e.g. "assets/media/img_hero_01.webp"). */
    assets: z.record(AssetIdSchema, PosixAssetPathSchema),
    /** Mandatory SHA-256 hex digest for every non-manifest file inside the archive. */
    files: z.record(PosixAssetPathSchema, Sha256HexSchema),
    /** Inert attribution metadata (never fetched automatically). */
    attributions: z.record(AssetIdSchema, AssetAttributionSchema).optional(),
    /** Optional Ed25519 signature over canonical manifest JSON (excluding `signature`). */
    signature: PackageSignatureSchema.optional(),
  })
  .strict();
export type R1ptManifest = z.infer<typeof R1ptManifestSchema>;

export const SignatureFailureReasonCodeSchema = z.enum([
  'UNKNOWN_KEY',
  'CRYPTO_VERIFICATION_FAILED',
  'MALFORMED_SIGNATURE',
  'UNSUPPORTED_ALGORITHM',
  'VERIFICATION_ERROR',
]);
export type SignatureFailureReasonCode = z.infer<typeof SignatureFailureReasonCodeSchema>;

export type AuthenticityResult =
  | { status: 'VERIFIED_OFFICIAL'; keyId: string }
  | { status: 'UNSIGNED_LOCAL' }
  | { status: 'INVALID_SIGNATURE'; reasonCode: SignatureFailureReasonCode; reason: string; keyId?: string };
