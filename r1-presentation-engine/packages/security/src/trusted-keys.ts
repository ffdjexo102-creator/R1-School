import { z } from 'zod';

export const OFFICIAL_R1_KEY_ID = 'r1-official-2026-01' as const;

const SPKI_HEADER = '-----BEGIN PUBLIC KEY-----';
const SPKI_FOOTER = '-----END PUBLIC KEY-----';
const FORBIDDEN_PRIVATE_MARKERS = [
  'BEGIN PRIVATE KEY',
  'BEGIN ENCRYPTED PRIVATE KEY',
  'BEGIN EC PRIVATE KEY',
  'BEGIN RSA PRIVATE KEY',
  'BEGIN OPENSSH PRIVATE KEY',
  'PRIVATE KEY-----',
] as const;

const StableKeyIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/, 'keyId must contain only alphanumeric, underscore, or hyphen characters');

export function validateSpkiPublicKeyPem(rawPem: string): { ok: true; pem: string } | { ok: false; error: string } {
  const normalized = rawPem.replace(/\r\n/g, '\n').trim();
  const upper = normalized.toUpperCase();
  for (const marker of FORBIDDEN_PRIVATE_MARKERS) {
    if (upper.includes(marker)) {
      return {
        ok: false,
        error: 'Private key material is forbidden in public trust configuration; provide SPKI public key only.',
      };
    }
  }
  if (!normalized.startsWith(SPKI_HEADER) || !normalized.endsWith(SPKI_FOOTER)) {
    return {
      ok: false,
      error: `Expected SPKI public key delimited by "${SPKI_HEADER}" and "${SPKI_FOOTER}".`,
    };
  }
  const body = normalized
    .slice(SPKI_HEADER.length, normalized.length - SPKI_FOOTER.length)
    .replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body) || body.length < 44) {
    return {
      ok: false,
      error: 'Malformed base64 SPKI public key payload.',
    };
  }
  return { ok: true, pem: normalized };
}

export const TrustedProvisionedKeySchema = z
  .object({
    keyId: StableKeyIdSchema,
    algorithm: z.literal('Ed25519'),
    publicKeyPem: z
      .string()
      .trim()
      .min(32)
      .max(2000)
      .superRefine((pem, ctx) => {
        const res = validateSpkiPublicKeyPem(pem);
        if (!res.ok) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: res.error,
          });
        }
      }),
    trustLevel: z.enum(['official-r1', 'institution', 'user-pinned']),
    label: z.string().trim().min(1).max(160),
    status: z.enum(['active', 'revoked', 'expired']).default('active'),
    notBefore: z.string().trim().max(64).optional(),
    notAfter: z.string().trim().max(64).optional(),
  })
  .strict();

export const TrustedProvisioningConfigSchema = z
  .object({
    configVersion: z.literal('1.0.0'),
    environment: z.enum(['production', 'staging', 'development']).optional(),
    updatedAt: z.string().trim().min(1).max(64).optional(),
    keys: z.array(TrustedProvisionedKeySchema).max(200),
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

export type TrustedProvisioningConfig = z.infer<typeof TrustedProvisioningConfigSchema>;

/**
 * Browser-safe & Node-safe parser matching Studio 4.0 `R1ptTrustProvisioningConfigSchema`.
 * Returns ONLY currently active SPKI public keys indexed by `keyId`.
 * Fails closed on private keys, malformed JSON, or duplicate keyIds.
 */
export function parseTrustedKeysJsonToMap(
  rawJson: string,
  now: Date = new Date(),
): Readonly<Record<string, string>> {
  const trimmed = rawJson.trim();
  if (!trimmed) return Object.freeze({});

  let decoded: unknown;
  try {
    decoded = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(
      `Invalid R1PT trust provisioning JSON: ${err instanceof Error ? err.message : 'parse error'}`,
    );
  }

  const records = Array.isArray(decoded)
    ? z.array(TrustedProvisionedKeySchema).max(200).parse(decoded)
    : TrustedProvisioningConfigSchema.parse(decoded).keys;

  const seen = new Set<string>();
  const map: Record<string, string> = {};
  const nowMs = now.getTime();

  for (const rec of records) {
    if (seen.has(rec.keyId)) {
      throw new Error(`Duplicate keyId "${rec.keyId}" in trust configuration.`);
    }
    seen.add(rec.keyId);

    if (rec.status !== 'active') continue;
    if (rec.notBefore) {
      const nb = Date.parse(rec.notBefore);
      if (Number.isFinite(nb) && nowMs < nb) continue;
    }
    if (rec.notAfter) {
      const na = Date.parse(rec.notAfter);
      if (Number.isFinite(na) && nowMs > na) continue;
    }
    const clean = validateSpkiPublicKeyPem(rec.publicKeyPem);
    if (!clean.ok) {
      throw new Error(clean.error);
    }
    map[rec.keyId] = clean.pem;
  }

  return Object.freeze(map);
}

/**
 * Reads `NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON` safely when provisioned.
 * Returns an empty frozen map when unprovisioned; fails closed if malformed.
 */
export function resolveEnvironmentTrustedPublicKeys(
  envJson?: string,
  now: Date = new Date(),
): Readonly<Record<string, string>> {
  const raw =
    envJson !== undefined
      ? envJson
      : typeof process !== 'undefined' && process.env
        ? process.env.NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON ?? ''
        : '';
  if (!raw.trim()) return Object.freeze({});
  return parseTrustedKeysJsonToMap(raw, now);
}
