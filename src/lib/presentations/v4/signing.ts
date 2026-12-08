// ─── R1 Presentation Studio 4.0: Digital Signatures & Trust Store ────────────
// Implements detached Ed25519 signatures over canonical `.r1pt` manifest.json
// bytes. Public keys MUST come exclusively from an application-controlled trust
// registry — package-supplied public keys or key certificates are rejected.

import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
} from 'node:crypto';
import { stableId } from '../schema';
import { canonicalizeJson, sha256Hex } from './canonical-json';
import {
  EMBEDDED_KEY_FIELDS,
  R1PT_SIGNATURE_ALGORITHM,
  R1PT_SIGNATURE_DOMAIN_PREFIX,
  R1PT_SIGNATURE_VERSION,
  R1ptSignatureEnvelopeSchema,
  TrustedKeyRecordSchema,
  buildSigningMessage,
  createTrustStore,
  type R1ptSignatureEnvelope,
  type R1ptTrustStore,
  type SignatureFailureCode,
  type SignatureVerificationResult,
  type TrustedKeyRecord,
} from './r1pt-trust-and-sandbox';

export {
  EMBEDDED_KEY_FIELDS,
  R1PT_SIGNATURE_ALGORITHM,
  R1PT_SIGNATURE_DOMAIN_PREFIX,
  R1PT_SIGNATURE_VERSION,
  R1ptSignatureEnvelopeSchema,
  TrustedKeyRecordSchema,
  buildSigningMessage,
  createTrustStore,
  type R1ptSignatureEnvelope,
  type R1ptTrustStore,
  type SignatureFailureCode,
  type SignatureVerificationResult,
  type TrustedKeyRecord,
};

// ─── Key Generation & Signing Payload ──────────────────────────────────────────

export function generateEd25519KeyPair(): { publicKeyPem: string; privateKeyPem: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKeyPem: publicKey, privateKeyPem: privateKey };
}

export interface SignManifestInput {
  canonicalManifestBytes: Uint8Array;
  privateKeyPem: string;
  keyId: string;
  signedAt?: string;
}

/**
 * Sign canonical UTF-8 manifest.json bytes using an Ed25519 private key.
 * Produces a detached `META-INF/signature.json` envelope containing only
 * `keyId`, never embedding any public key inside the signed package.
 */
export function signCanonicalManifest(input: SignManifestInput): R1ptSignatureEnvelope {
  const idCheck = stableId.safeParse(input.keyId);
  if (!idCheck.success) {
    throw new Error(`Invalid signing keyId "${input.keyId}".`);
  }
  const keyObj = createPrivateKey(input.privateKeyPem);
  if (keyObj.asymmetricKeyType !== 'ed25519') {
    throw new Error(`Signing key must be Ed25519 (got ${keyObj.asymmetricKeyType ?? 'unknown'}).`);
  }

  const manifestSha256 = sha256Hex(input.canonicalManifestBytes);
  const message = buildSigningMessage(input.canonicalManifestBytes);
  const rawSig = cryptoSign(null, message, keyObj);

  return R1ptSignatureEnvelopeSchema.parse({
    signatureVersion: R1PT_SIGNATURE_VERSION,
    algorithm: R1PT_SIGNATURE_ALGORITHM,
    keyId: idCheck.data,
    signedAt: input.signedAt ?? new Date().toISOString(),
    manifestSha256,
    signature: Buffer.from(rawSig).toString('base64url'),
  });
}

export function serializeSignatureEnvelope(envelope: R1ptSignatureEnvelope): string {
  const parsed = R1ptSignatureEnvelopeSchema.parse(envelope);
  return canonicalizeJson(parsed);
}

// ─── Verification Against Application-Controlled Trust Store ───────────────────

export interface VerifyManifestSignatureInput {
  canonicalManifestBytes: Uint8Array;
  signatureEnvelope: unknown;
  trustStore: R1ptTrustStore;
  now?: Date;
}

/**
 * Verify a detached `.r1pt` signature envelope against canonical manifest bytes
 * using ONLY keys from the application-controlled `trustStore`.
 */
export function verifyManifestSignature(
  input: VerifyManifestSignatureInput,
): SignatureVerificationResult {
  if (
    !input.signatureEnvelope ||
    typeof input.signatureEnvelope !== 'object' ||
    Array.isArray(input.signatureEnvelope)
  ) {
    return {
      ok: false,
      code: 'malformed_signature',
      error: 'Signature envelope is missing or not a JSON object.',
    };
  }

  const rawObj = input.signatureEnvelope as Record<string, unknown>;
  for (const forbidden of EMBEDDED_KEY_FIELDS) {
    if (forbidden in rawObj) {
      return {
        ok: false,
        code: 'embedded_public_key_forbidden',
        error: `Signature envelope supplied forbidden "${forbidden}" field; public keys must come from the application trust store.`,
      };
    }
  }

  const parsed = R1ptSignatureEnvelopeSchema.safeParse(rawObj);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      code: 'malformed_signature',
      error: `Malformed signature envelope${first ? `: ${first.path.join('.')} ${first.message}` : ''}.`,
    };
  }

  const env = parsed.data;
  const computedManifestSha = sha256Hex(input.canonicalManifestBytes);
  if (env.manifestSha256 !== computedManifestSha) {
    return {
      ok: false,
      code: 'manifest_hash_mismatch',
      error: `Signature manifestSha256 (${env.manifestSha256}) does not match computed digest (${computedManifestSha}).`,
    };
  }

  const trustedKey = input.trustStore.resolve(env.keyId);
  if (!trustedKey) {
    return {
      ok: false,
      code: 'untrusted_key',
      error: `Signing key "${env.keyId}" is not present in the application trust store.`,
    };
  }

  if (trustedKey.status === 'revoked') {
    return {
      ok: false,
      code: 'revoked_key',
      error: `Signing key "${env.keyId}" has been revoked.`,
    };
  }

  if (trustedKey.status === 'expired') {
    return {
      ok: false,
      code: 'expired_key',
      error: `Signing key "${env.keyId}" is marked expired.`,
    };
  }

  const nowMs = (input.now ?? new Date()).getTime();
  if (trustedKey.notBefore) {
    const nb = Date.parse(trustedKey.notBefore);
    if (Number.isFinite(nb) && nowMs < nb) {
      return {
        ok: false,
        code: 'not_yet_valid_key',
        error: `Signing key "${env.keyId}" is not valid before ${trustedKey.notBefore}.`,
      };
    }
  }
  if (trustedKey.notAfter) {
    const na = Date.parse(trustedKey.notAfter);
    if (Number.isFinite(na) && nowMs > na) {
      return {
        ok: false,
        code: 'expired_key',
        error: `Signing key "${env.keyId}" expired at ${trustedKey.notAfter}.`,
      };
    }
  }

  let sigBytes: Buffer;
  try {
    sigBytes = Buffer.from(env.signature, 'base64url');
  } catch {
    return { ok: false, code: 'malformed_signature', error: 'Signature base64url decoding failed.' };
  }
  if (sigBytes.byteLength !== 64) {
    return {
      ok: false,
      code: 'invalid_signature',
      error: `Ed25519 signature must decode to 64 bytes (got ${sigBytes.byteLength}).`,
    };
  }

  try {
    const pubKey = createPublicKey(trustedKey.publicKeyPem);
    const message = buildSigningMessage(input.canonicalManifestBytes);
    const verified = cryptoVerify(null, message, pubKey, sigBytes);
    if (!verified) {
      return {
        ok: false,
        code: 'invalid_signature',
        error: `Cryptographic Ed25519 signature verification failed for key "${env.keyId}".`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      code: 'invalid_signature',
      error: `Cryptographic verification error: ${err instanceof Error ? err.message : 'unknown'}.`,
    };
  }

  return {
    ok: true,
    keyId: trustedKey.keyId,
    trustLevel: trustedKey.trustLevel,
    label: trustedKey.label,
    manifestSha256: env.manifestSha256,
    signedAt: env.signedAt,
  };
}
