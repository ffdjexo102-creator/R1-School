import { createPrivateKey, createPublicKey, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  OFFICIAL_R1_KEY_ID,
  TrustedProvisioningConfigSchema,
  validateSpkiPublicKeyPem,
  type TrustedProvisioningConfig,
} from './trusted-keys';

export const R1_KEYS_DIR_NAME = 'R1-Keys' as const;
export const R1_PRIVATE_KEY_FILENAME = 'r1-private.pem' as const;
export const R1_PUBLIC_KEY_FILENAME = 'r1-public.pem' as const;

export interface R1KeyPaths {
  readonly directory: string;
  readonly privateKeyPath: string;
  readonly publicKeyPath: string;
}

export interface LoadedPublisherKeys {
  readonly keyId: string;
  readonly privateKeyPath: string;
  readonly publicKeyPath: string;
  readonly privateKeyPem: string;
  readonly publicKeyPem: string;
}

export interface LoadPublisherKeyOptions {
  keyId?: string;
  privateKeyPath?: string;
  publicKeyPath?: string;
  enforceDefaultLocations?: boolean;
}

const PRIVATE_KEY_PEM_RE =
  /-----BEGIN\s+(?:[A-Z0-9]+\s+)*PRIVATE\s+KEY-----/i;

export function containsPrivateKeyMaterial(textOrBytes: string | Uint8Array): boolean {
  const text =
    typeof textOrBytes === 'string'
      ? textOrBytes
      : Buffer.from(textOrBytes.buffer, textOrBytes.byteOffset, textOrBytes.byteLength).toString('utf8');
  return PRIVATE_KEY_PEM_RE.test(text);
}

/**
 * Resolves the local publisher keypair directory under `%USERPROFILE%\R1-Keys`
 * (or `$HOME/R1-Keys` on POSIX hosts).
 */
export function resolveDefaultR1KeyPaths(): R1KeyPaths {
  const userProfile =
    (typeof process !== 'undefined' && process.env && process.env.USERPROFILE?.trim()) || os.homedir();
  const directory = path.resolve(userProfile, R1_KEYS_DIR_NAME);
  return {
    directory,
    privateKeyPath: path.join(directory, R1_PRIVATE_KEY_FILENAME),
    publicKeyPath: path.join(directory, R1_PUBLIC_KEY_FILENAME),
  };
}

/**
 * Loads the Ed25519 signing keypair from `%USERPROFILE%\R1-Keys\r1-private.pem`
 * and `%USERPROFILE%\R1-Keys\r1-public.pem` (server/CLI Node-only; never for client bundles).
 *
 * Verifies cryptographically that the private and public keys form an exact
 * Ed25519 pair without ever logging, returning in errors, or exposing key contents.
 */
export function loadPublisherKeyPair(options: LoadPublisherKeyOptions = {}): LoadedPublisherKeys {
  const defaults = resolveDefaultR1KeyPaths();
  const privateKeyPath = path.resolve(options.privateKeyPath ?? defaults.privateKeyPath);
  const publicKeyPath = path.resolve(options.publicKeyPath ?? defaults.publicKeyPath);

  if (options.enforceDefaultLocations) {
    if (privateKeyPath.toLowerCase() !== defaults.privateKeyPath.toLowerCase()) {
      throw new Error(
        `Signing private key must reside exclusively at default location "${defaults.privateKeyPath}".`,
      );
    }
    if (publicKeyPath.toLowerCase() !== defaults.publicKeyPath.toLowerCase()) {
      throw new Error(
        `Signing public key must reside exclusively at default location "${defaults.publicKeyPath}".`,
      );
    }
  }

  if (!fs.existsSync(privateKeyPath)) {
    throw new Error(`Ed25519 private signing key not found at "${privateKeyPath}".`);
  }
  if (!fs.existsSync(publicKeyPath)) {
    throw new Error(`Ed25519 public verification key not found at "${publicKeyPath}".`);
  }

  const rawPrivatePem = fs.readFileSync(privateKeyPath, 'utf8').replace(/\r\n/g, '\n').trim();
  const rawPublicPem = fs.readFileSync(publicKeyPath, 'utf8').replace(/\r\n/g, '\n').trim();

  const pubCheck = validateSpkiPublicKeyPem(rawPublicPem);
  if (!pubCheck.ok) {
    throw new Error(`Invalid SPKI public key at "${publicKeyPath}": ${pubCheck.error}`);
  }

  let privateObj: ReturnType<typeof createPrivateKey>;
  let publicObj: ReturnType<typeof createPublicKey>;
  try {
    privateObj = createPrivateKey(rawPrivatePem);
  } catch {
    throw new Error(`Failed parsing Ed25519 private key at "${privateKeyPath}".`);
  }
  try {
    publicObj = createPublicKey(pubCheck.pem);
  } catch {
    throw new Error(`Failed parsing Ed25519 SPKI public key at "${publicKeyPath}".`);
  }

  if (privateObj.asymmetricKeyType !== 'ed25519') {
    throw new Error(
      `Signing key must be Ed25519 (got ${privateObj.asymmetricKeyType ?? 'unknown'}).`,
    );
  }
  if (publicObj.asymmetricKeyType !== 'ed25519') {
    throw new Error(
      `Public verification key must be Ed25519 (got ${publicObj.asymmetricKeyType ?? 'unknown'}).`,
    );
  }

  const derivedSpki = createPublicKey(privateObj).export({ type: 'spki', format: 'der' });
  const expectedSpki = publicObj.export({ type: 'spki', format: 'der' });
  if (
    derivedSpki.byteLength !== expectedSpki.byteLength ||
    !timingSafeEqual(derivedSpki, expectedSpki)
  ) {
    throw new Error(
      `Ed25519 public key at "${publicKeyPath}" does not match private key at "${privateKeyPath}".`,
    );
  }

  const keyId = (options.keyId ?? OFFICIAL_R1_KEY_ID).trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(keyId)) {
    throw new Error(`Invalid signing keyId "${keyId}" (expected alphanumeric/-/_ up to 80 chars).`);
  }

  return {
    keyId,
    privateKeyPath,
    publicKeyPath,
    privateKeyPem: rawPrivatePem,
    publicKeyPem: pubCheck.pem,
  };
}

export interface BuildTrustConfigOptions {
  publicKeyPem: string;
  keyId?: string;
  label?: string;
  environment?: 'production' | 'staging' | 'development';
  updatedAt?: string;
}

/**
 * Generates an `R1ptTrustProvisioningConfig`-compatible JSON object using
 * ONLY the public SPKI key (never private key material).
 */
export function buildTrustProvisioningConfig(
  options: BuildTrustConfigOptions,
): TrustedProvisioningConfig {
  const pubCheck = validateSpkiPublicKeyPem(options.publicKeyPem);
  if (!pubCheck.ok) {
    throw new Error(pubCheck.error);
  }

  return TrustedProvisioningConfigSchema.parse({
    configVersion: '1.0.0',
    environment: options.environment ?? 'production',
    updatedAt: options.updatedAt ?? new Date().toISOString(),
    keys: [
      {
        keyId: (options.keyId ?? OFFICIAL_R1_KEY_ID).trim(),
        algorithm: 'Ed25519',
        publicKeyPem: pubCheck.pem,
        trustLevel: 'official-r1',
        label: options.label ?? 'R1 University Official',
        status: 'active',
      },
    ],
  });
}

export function buildTrustedKeysJsonEnvString(options: BuildTrustConfigOptions): string {
  return JSON.stringify(buildTrustProvisioningConfig(options));
}
