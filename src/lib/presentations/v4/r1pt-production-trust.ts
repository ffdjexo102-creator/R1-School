// ─── R1 Presentation Studio 4.0: Production Ed25519 Trust Store Provisioning ───
// Browser-safe (zero `node:*`) public-key-only trust store provisioning for Web,
// Desktop Electron, and offline `.r1pt` verification.
//
// SECURITY INVARIANT:
//   This module NEVER generates, requests, accepts, or bundles Ed25519 private
//   signing keys. Only SubjectPublicKeyInfo (SPKI) PEM public keys are accepted.

import { z } from 'zod';
import {
  TrustedKeyRecordSchema,
  createDefaultR1ptTrustStore,
  type R1ptTrustStore,
  type TrustedKeyRecord,
} from './r1pt-trust-and-sandbox';

export const SPKI_PUBLIC_KEY_HEADER = '-----BEGIN PUBLIC KEY-----';
export const SPKI_PUBLIC_KEY_FOOTER = '-----END PUBLIC KEY-----';

const FORBIDDEN_PRIVATE_KEY_MARKERS = [
  'BEGIN PRIVATE KEY',
  'BEGIN ENCRYPTED PRIVATE KEY',
  'BEGIN EC PRIVATE KEY',
  'BEGIN RSA PRIVATE KEY',
  'BEGIN OPENSSH PRIVATE KEY',
  'PRIVATE KEY-----',
] as const;

export type PublicKeyValidationResult =
  | { readonly ok: true; readonly pem: string }
  | { readonly ok: false; readonly error: string };

/**
 * Verify that a PEM string contains strictly a non-secret SPKI public key
 * (`-----BEGIN PUBLIC KEY----- ... -----END PUBLIC KEY-----`) and zero private
 * key headers or PKCS#8 material.
 */
export function assertPublicKeyPemOnly(rawPem: string): PublicKeyValidationResult {
  const normalized = rawPem.replace(/\r\n/g, '\n').trim();
  const upper = normalized.toUpperCase();
  for (const marker of FORBIDDEN_PRIVATE_KEY_MARKERS) {
    if (upper.includes(marker)) {
      return {
        ok: false,
        error: 'Private key material is forbidden in production trust stores; provide an SPKI public key only.',
      };
    }
  }
  if (
    !normalized.startsWith(SPKI_PUBLIC_KEY_HEADER) ||
    !normalized.endsWith(SPKI_PUBLIC_KEY_FOOTER)
  ) {
    return {
      ok: false,
      error: `Expected an SPKI public key delimited by "${SPKI_PUBLIC_KEY_HEADER}" and "${SPKI_PUBLIC_KEY_FOOTER}".`,
    };
  }
  const body = normalized
    .slice(SPKI_PUBLIC_KEY_HEADER.length, normalized.length - SPKI_PUBLIC_KEY_FOOTER.length)
    .replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body) || body.length < 44) {
    return {
      ok: false,
      error: 'Malformed base64 SPKI public key payload.',
    };
  }
  return { ok: true, pem: normalized };
}

export function requirePublicKeyPemOnly(rawPem: string): string {
  const res = assertPublicKeyPemOnly(rawPem);
  if (!res.ok) throw new Error(res.error);
  return res.pem;
}

export const ProvisionedTrustKeyRecordSchema = TrustedKeyRecordSchema.superRefine((rec, ctx) => {
  const check = assertPublicKeyPemOnly(rec.publicKeyPem);
  if (!check.ok) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['publicKeyPem'],
      message: check.error,
    });
  }
});

export const R1ptTrustProvisioningConfigSchema = z
  .object({
    configVersion: z.literal('1.0.0'),
    environment: z.enum(['production', 'staging', 'development']).optional(),
    updatedAt: z.string().trim().min(1).max(64).optional(),
    keys: z.array(ProvisionedTrustKeyRecordSchema).max(200),
  })
  .strict()
  .superRefine((cfg, ctx) => {
    const seen = new Set<string>();
    cfg.keys.forEach((k, idx) => {
      if (seen.has(k.keyId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['keys', idx, 'keyId'],
          message: `Duplicate keyId "${k.keyId}" in trust provisioning config.`,
        });
      }
      seen.add(k.keyId);
    });
  });

export type R1ptTrustProvisioningConfig = z.infer<typeof R1ptTrustProvisioningConfigSchema>;

/**
 * Built-in R1 official publisher SPKI public keys.
 *
 * Intentionally empty until R1 operations provisions air-gapped Ed25519
 * SubjectPublicKeyInfo (SPKI) public keys. Runtime environments can supply keys
 * dynamically via `NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON` without touching code.
 */
export const BUILTIN_R1_PRODUCTION_KEYS: readonly TrustedKeyRecord[] = Object.freeze([]);

function normalizeKeyRecord(raw: unknown): TrustedKeyRecord {
  const parsed = ProvisionedTrustKeyRecordSchema.parse(raw);
  return {
    ...parsed,
    publicKeyPem: requirePublicKeyPemOnly(parsed.publicKeyPem),
  };
}

/**
 * Strictly parse provisioned trust JSON (either an `R1ptTrustProvisioningConfig`
 * object `{ configVersion: "1.0.0", keys: [...] }` or an array of key records).
 * Fails closed on malformed JSON, unsupported version, duplicate keyIds, or private keys.
 */
export function parseProvisionedTrustKeysJson(rawJson: string): TrustedKeyRecord[] {
  const trimmed = rawJson.trim();
  if (!trimmed) return [];

  let decoded: unknown;
  try {
    decoded = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(
      `Invalid R1PT trust configuration JSON: ${err instanceof Error ? err.message : 'parse error'}`,
    );
  }

  if (Array.isArray(decoded)) {
    const records = decoded.map(normalizeKeyRecord);
    const seen = new Set<string>();
    for (const r of records) {
      if (seen.has(r.keyId)) {
        throw new Error(`Duplicate keyId "${r.keyId}" in trust configuration.`);
      }
      seen.add(r.keyId);
    }
    return records;
  }

  const parsedConfig = R1ptTrustProvisioningConfigSchema.parse(decoded);
  return parsedConfig.keys.map(normalizeKeyRecord);
}

export interface ResolveProvisionedTrustOptions {
  readonly envJson?: string;
  readonly extraRecords?: readonly TrustedKeyRecord[];
  readonly throwOnInvalidEnv?: boolean;
}

/**
 * Resolve application-provisioned public keys from built-in records, runtime
 * `NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON`, and optional programmatic records.
 */
export function resolveProvisionedTrustKeys(
  options: ResolveProvisionedTrustOptions = {},
): TrustedKeyRecord[] {
  const byId = new Map<string, TrustedKeyRecord>();

  for (const builtin of BUILTIN_R1_PRODUCTION_KEYS) {
    const norm = normalizeKeyRecord(builtin);
    byId.set(norm.keyId, norm);
  }

  const rawEnv =
    options.envJson !== undefined
      ? options.envJson
      : typeof process !== 'undefined' && process.env
        ? process.env.NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON ?? ''
        : '';

  if (rawEnv.trim()) {
    try {
      for (const rec of parseProvisionedTrustKeysJson(rawEnv)) {
        byId.set(rec.keyId, rec);
      }
    } catch (err) {
      if (options.throwOnInvalidEnv) throw err;
    }
  }

  if (options.extraRecords) {
    for (const rec of options.extraRecords) {
      const norm = normalizeKeyRecord(rec);
      byId.set(norm.keyId, norm);
    }
  }

  return [...byId.values()];
}

/**
 * Build the effective application TrustStore merging provisioned production keys
 * and locally pinned public keys.
 *
 * SECURITY PRECEDENCE: Provisioned keys (including revoked/expired entries) take
 * strict precedence over `userPinnedRecords` on identical `keyId`, preventing a
 * local user pin from un-revoking a compromised or expired official publisher key.
 */
export function createProductionR1ptTrustStore(
  userPinnedRecords: readonly TrustedKeyRecord[] = [],
  options: ResolveProvisionedTrustOptions = {},
): R1ptTrustStore {
  const byId = new Map<string, TrustedKeyRecord>();
  const provisioned = resolveProvisionedTrustKeys(options);

  for (const rec of provisioned) {
    byId.set(rec.keyId, rec);
  }

  for (const rawUser of userPinnedRecords) {
    const check = assertPublicKeyPemOnly(rawUser.publicKeyPem);
    if (!check.ok) continue;
    const norm = normalizeKeyRecord({ ...rawUser, publicKeyPem: check.pem });
    // Provisioned key records (active, revoked, or expired) cannot be shadowed
    if (!byId.has(norm.keyId)) {
      byId.set(norm.keyId, norm);
    }
  }

  return createDefaultR1ptTrustStore([...byId.values()]);
}

export interface TrustStoreSummary {
  readonly total: number;
  readonly activeOfficialCount: number;
  readonly activeInstitutionCount: number;
  readonly userPinnedCount: number;
  readonly revokedCount: number;
  readonly expiredCount: number;
  readonly hasOfficialProvisioning: boolean;
}

export function summarizeTrustStore(store: R1ptTrustStore): TrustStoreSummary {
  const keys = store.listKeys();
  let activeOfficialCount = 0;
  let activeInstitutionCount = 0;
  let userPinnedCount = 0;
  let revokedCount = 0;
  let expiredCount = 0;

  for (const k of keys) {
    if (k.status === 'revoked') {
      revokedCount += 1;
      continue;
    }
    if (k.status === 'expired') {
      expiredCount += 1;
      continue;
    }
    if (k.trustLevel === 'official-r1') activeOfficialCount += 1;
    else if (k.trustLevel === 'institution') activeInstitutionCount += 1;
    else userPinnedCount += 1;
  }

  return {
    total: keys.length,
    activeOfficialCount,
    activeInstitutionCount,
    userPinnedCount,
    revokedCount,
    expiredCount,
    hasOfficialProvisioning: activeOfficialCount > 0 || activeInstitutionCount > 0,
  };
}
