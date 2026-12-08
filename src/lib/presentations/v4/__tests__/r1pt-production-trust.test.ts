import { describe, expect, it } from 'vitest';
import {
  BUILTIN_R1_PRODUCTION_KEYS,
  assertPublicKeyPemOnly,
  createProductionR1ptTrustStore,
  parseProvisionedTrustKeysJson,
  resolveProvisionedTrustKeys,
  summarizeTrustStore,
} from '../r1pt-production-trust';
import { generateEd25519KeyPair } from '../signing';

describe('Phase 7 — Production Ed25519 Trust Provisioning', () => {
  it('keeps BUILTIN_R1_PRODUCTION_KEYS free of generated private keys and accepts valid SPKI public PEMs only', () => {
    expect(BUILTIN_R1_PRODUCTION_KEYS).toEqual([]);

    const kp = generateEd25519KeyPair();
    expect(assertPublicKeyPemOnly(kp.publicKeyPem).ok).toBe(true);

    const privAttempt = assertPublicKeyPemOnly(kp.privateKeyPem);
    expect(privAttempt.ok).toBe(false);
    if (!privAttempt.ok) {
      expect(privAttempt.error).toMatch(/Private key material is forbidden/i);
    }

    const sshPriv = assertPublicKeyPemOnly('-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----');
    expect(sshPriv.ok).toBe(false);
  });

  it('parses provisioned JSON config and gives revoked/expired official keys strict precedence over user pins', () => {
    const kpActive = generateEd25519KeyPair();
    const kpRevoked = generateEd25519KeyPair();

    const configJson = JSON.stringify({
      configVersion: '1.0.0',
      environment: 'production',
      updatedAt: '2026-12-07T00:00:00Z',
      keys: [
        {
          keyId: 'r1-official-2026',
          algorithm: 'Ed25519',
          publicKeyPem: kpActive.publicKeyPem,
          trustLevel: 'official-r1',
          label: 'R1 University Official',
          status: 'active',
        },
        {
          keyId: 'r1-compromised-2025',
          algorithm: 'Ed25519',
          publicKeyPem: kpRevoked.publicKeyPem,
          trustLevel: 'official-r1',
          label: 'Revoked 2025 Key',
          status: 'revoked',
        },
      ],
    });

    const parsed = parseProvisionedTrustKeysJson(configJson);
    expect(parsed).toHaveLength(2);

    // Attempt to sneak the private key into config JSON -> must fail closed
    const badJson = JSON.stringify({
      configVersion: '1.0.0',
      keys: [
        {
          keyId: 'bad-priv',
          algorithm: 'Ed25519',
          publicKeyPem: kpActive.privateKeyPem,
          trustLevel: 'official-r1',
          label: 'Leak',
          status: 'active',
        },
      ],
    });
    expect(() => parseProvisionedTrustKeysJson(badJson)).toThrow(/Private key/i);

    // Attacker / local user attempts to re-pin the revoked official keyId as active -> provisioned revoked wins
    const userKp = generateEd25519KeyPair();
    const store = createProductionR1ptTrustStore(
      [
        {
          keyId: 'r1-compromised-2025',
          algorithm: 'Ed25519',
          publicKeyPem: kpRevoked.publicKeyPem,
          trustLevel: 'user-pinned',
          label: 'User Override Attempt',
          status: 'active',
        },
        {
          keyId: 'faculty-local-pin',
          algorithm: 'Ed25519',
          publicKeyPem: userKp.publicKeyPem,
          trustLevel: 'user-pinned',
          label: 'Faculty Pin',
          status: 'active',
        },
      ],
      { envJson: configJson },
    );

    expect(store.resolve('r1-official-2026')?.status).toBe('active');
    expect(store.resolve('r1-compromised-2025')?.status).toBe('revoked');
    expect(store.resolve('r1-compromised-2025')?.trustLevel).toBe('official-r1');
    expect(store.resolve('faculty-local-pin')?.status).toBe('active');

    const summary = summarizeTrustStore(store);
    expect(summary).toEqual({
      total: 3,
      activeOfficialCount: 1,
      activeInstitutionCount: 0,
      userPinnedCount: 1,
      revokedCount: 1,
      expiredCount: 0,
      hasOfficialProvisioning: true,
    });

    expect(resolveProvisionedTrustKeys({ envJson: '' })).toEqual([]);
  });
});
