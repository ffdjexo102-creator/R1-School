import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import type { AuthenticityResult, R1ptManifest } from '@r1/contracts';

/**
 * Pinned Ed25519 public key ring (SPKI PEM, indexed by `keyId`).
 * Production keys are provisioned externally — zero private keys are ever bundled.
 */
export const PINNED_PUBLIC_KEYS: Readonly<Record<string, string>> = Object.freeze({});

/**
 * Deterministic canonical JSON serialization with sorted keys, excluding `signature`.
 */
export function canonicalizeManifestForSigning(manifest: Omit<R1ptManifest, 'signature'> | R1ptManifest): string {
  const withoutSig: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(manifest)) {
    if (k !== 'signature' && v !== undefined) {
      withoutSig[k] = v;
    }
  }
  return stableStringify(withoutSig);
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

/**
 * Strict tri-state package authenticity check against the Pinned Public Key Ring:
 * - `VERIFIED_OFFICIAL`: valid Ed25519 signature matching a pinned keyId
 * - `UNSIGNED_LOCAL`: no signature present (caller must still pass mandatory SHA-256)
 * - `INVALID_SIGNATURE`: signature present but unknown keyId, malformed, or verification failed (HARD REJECT)
 */
export function verifyPackageAuthenticity(
  manifest: R1ptManifest,
  pinnedKeys: Readonly<Record<string, string>> = PINNED_PUBLIC_KEYS,
): AuthenticityResult {
  const sig = manifest.signature;
  if (!sig) {
    return { status: 'UNSIGNED_LOCAL' };
  }
  if (sig.algorithm !== 'Ed25519') {
    return {
      status: 'INVALID_SIGNATURE',
      reasonCode: 'UNSUPPORTED_ALGORITHM',
      reason: `Unsupported algorithm: ${String(sig.algorithm)}`,
      keyId: sig.keyId,
    };
  }
  const publicKeyPem = pinnedKeys[sig.keyId];
  if (!publicKeyPem) {
    return {
      status: 'INVALID_SIGNATURE',
      reasonCode: 'UNKNOWN_KEY',
      reason: `Unknown keyId: ${sig.keyId}`,
      keyId: sig.keyId,
    };
  }
  if (/PRIVATE KEY/i.test(publicKeyPem)) {
    return {
      status: 'INVALID_SIGNATURE',
      reasonCode: 'VERIFICATION_ERROR',
      reason: 'Private key material is forbidden in pinned public key ring',
      keyId: sig.keyId,
    };
  }
  try {
    const publicKey = createPublicKey(publicKeyPem);
    const payload = Buffer.from(canonicalizeManifestForSigning(manifest), 'utf8');
    const signatureBytes = Buffer.from(sig.value, 'base64');
    if (signatureBytes.length !== 64) {
      return {
        status: 'INVALID_SIGNATURE',
        reasonCode: 'MALFORMED_SIGNATURE',
        reason: 'Ed25519 signature must decode to 64 bytes',
        keyId: sig.keyId,
      };
    }
    const ok = verify(null, payload, publicKey, signatureBytes);
    if (!ok) {
      return {
        status: 'INVALID_SIGNATURE',
        reasonCode: 'CRYPTO_VERIFICATION_FAILED',
        reason: 'Cryptographic signature verification failed',
        keyId: sig.keyId,
      };
    }
    return { status: 'VERIFIED_OFFICIAL', keyId: sig.keyId };
  } catch (err) {
    return {
      status: 'INVALID_SIGNATURE',
      reasonCode: 'VERIFICATION_ERROR',
      reason: err instanceof Error ? err.message : 'Signature verification error',
      keyId: sig.keyId,
    };
  }
}

/**
 * Generates an ephemeral Ed25519 key pair (for tests and offline signing CLIs only).
 */
export function generateEd25519KeyPair(): { publicKeyPem: string; privateKeyPem: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKeyPem: publicKey, privateKeyPem: privateKey };
}

/**
 * Signs a manifest using a caller-supplied Ed25519 PKCS#8 private key PEM.
 */
export function signManifest(
  manifest: Omit<R1ptManifest, 'signature'>,
  keyId: string,
  privateKeyPem: string,
): R1ptManifest {
  const privateKey = createPrivateKey(privateKeyPem);
  const payload = Buffer.from(canonicalizeManifestForSigning(manifest), 'utf8');
  const sig = sign(null, payload, privateKey);
  return {
    ...manifest,
    signature: {
      algorithm: 'Ed25519',
      keyId,
      value: sig.toString('base64'),
    },
  };
}
