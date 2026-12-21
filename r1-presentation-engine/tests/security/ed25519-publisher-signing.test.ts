import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { afterAll, describe, expect, it } from 'vitest';
import {
  IntegrityError,
  SignatureError,
  type DeckDocument,
  type DesignTokens,
} from '@r1/contracts';
import { openDesktopR1ptPackage } from '@r1/desktop-bridge';
import { buildR1ptPackage, readR1ptPackage } from '@r1/packager';
import { signR1ptArchiveBytes } from '@r1/packager/signer';
import {
  buildTrustProvisioningConfig,
  buildTrustedKeysJsonEnvString,
  containsPrivateKeyMaterial,
  loadPublisherKeyPair,
  resolveDefaultR1KeyPaths,
} from '@r1/security/publisher-signing';
import {
  OFFICIAL_R1_KEY_ID,
  parseTrustedKeysJsonToMap,
  resolveEnvironmentTrustedPublicKeys,
} from '@r1/security/trusted-keys';
import { readR1ptPackageBrowser } from '@r1/web-play';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '../../..');
const SIGN_CLI = path.join(REPO_ROOT, 'scripts/r1pt-sign.mjs');
const KEY_PATHS = resolveDefaultR1KeyPaths();
const HAS_REAL_KEYS =
  fs.existsSync(KEY_PATHS.privateKeyPath) && fs.existsSync(KEY_PATHS.publicKeyPath);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r1-ed25519-pub-'));

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const sampleTokens: DesignTokens = {
  palette: {
    primary: '#FAF8F5',
    secondary: '#1C1917',
    accent: '#166549',
    text: '#1C1917',
    mutedText: '#57534E',
    surface: '#FFFFFF',
    border: '#E7E5E4',
  },
  fonts: {
    latin: 'Inter',
    arabic: 'IBM Plex Sans Arabic',
  },
  baseRadiusPx: 12,
};

const sampleDeck: DeckDocument = {
  schemaVersion: '3.2.1',
  deckId: 'official-signed-audit',
  title: 'Official Signed Audit Deck',
  dir: 'rtl',
  slides: [
    {
      id: 's1',
      dir: 'rtl',
      elements: [
        {
          id: 'e1',
          primitive: 'HeroHeadline',
          gridArea: { colStart: 1, colSpan: 10, rowStart: 1, rowSpan: 2 },
          props: { title: 'عرض رسمي موقّع رقمياً', align: 'start', emphasis: 'display' },
        },
      ],
    },
  ],
};

function scanDirForPrivateKeyPem(rootDir: string): string[] {
  const hits: string[] = [];
  if (!fs.existsSync(rootDir)) return hits;
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        walk(full);
        continue;
      }
      if (!/\.(?:js|mjs|cjs|json|txt|pem|key|html|css)$/i.test(entry.name)) continue;
      if (/^r1-private\.pem$/i.test(entry.name)) {
        hits.push(full);
        continue;
      }
      try {
        const text = fs.readFileSync(full, 'utf8');
        if (containsPrivateKeyMaterial(text)) {
          hits.push(full);
        }
      } catch {
        // ignore unreadable
      }
    }
  };
  walk(rootDir);
  return hits;
}

describe('Production Ed25519 Publisher Signing Integration', () => {
  it.skipIf(!HAS_REAL_KEYS)(
    'loads real %USERPROFILE%\\R1-Keys pair, validates trust schema, signs v3.2.1 & Studio 4.0 v4 via CLI & library, and rejects tamper/unknown keys',
    async () => {
      const keys = loadPublisherKeyPair({
        keyId: OFFICIAL_R1_KEY_ID,
        enforceDefaultLocations: true,
      });
      expect(keys.keyId).toBe('r1-official-2026-01');

      // 1. Validate trust provisioning JSON against Studio 4.0 R1ptTrustProvisioningConfigSchema
      const trustJsonFromLib = buildTrustedKeysJsonEnvString({
        publicKeyPem: keys.publicKeyPem,
        keyId: OFFICIAL_R1_KEY_ID,
        label: 'R1 University Official',
        environment: 'production',
      });
      expect(containsPrivateKeyMaterial(trustJsonFromLib)).toBe(false);

      const trustPath = '../../../src/lib/presentations/v4/r1pt-production-trust';
      const trustMod = (await import(/* @vite-ignore */ trustPath)) as {
        R1ptTrustProvisioningConfigSchema: {
          parse: (v: unknown) => { keys: Array<{ keyId: string; trustLevel: string }> };
        };
        createProductionR1ptTrustStore: (pins: unknown[], opts?: { envJson?: string }) => unknown;
        summarizeTrustStore: (store: unknown) => { activeOfficialCount: number };
      };
      const parsedStudioCfg = trustMod.R1ptTrustProvisioningConfigSchema.parse(
        JSON.parse(trustJsonFromLib),
      );
      expect(parsedStudioCfg.keys).toHaveLength(1);
      expect(parsedStudioCfg.keys[0]?.keyId).toBe('r1-official-2026-01');
      expect(parsedStudioCfg.keys[0]?.trustLevel).toBe('official-r1');

      const studioStore = trustMod.createProductionR1ptTrustStore([], {
        envJson: trustJsonFromLib,
      });
      expect(trustMod.summarizeTrustStore(studioStore).activeOfficialCount).toBe(1);

      const pinnedMap = parseTrustedKeysJsonToMap(trustJsonFromLib);
      expect(Object.keys(pinnedMap)).toEqual(['r1-official-2026-01']);

      // Private key rejected everywhere
      expect(() =>
        buildTrustProvisioningConfig({ publicKeyPem: keys.privateKeyPem }),
      ).toThrow(/Private key/i);
      expect(() =>
        parseTrustedKeysJsonToMap(
          JSON.stringify({
            configVersion: '1.0.0',
            keys: [
              {
                keyId: 'bad',
                algorithm: 'Ed25519',
                publicKeyPem: keys.privateKeyPem,
                trustLevel: 'official-r1',
                label: 'Bad',
                status: 'active',
              },
            ],
          }),
        ),
      ).toThrow(/Private key/i);

      // 2. CLI trust-json reads ONLY public key and matches schema
      const cliTrustRaw = execFileSync(process.execPath, [SIGN_CLI, 'trust-json'], {
        encoding: 'utf8',
      }).trim();
      expect(containsPrivateKeyMaterial(cliTrustRaw)).toBe(false);
      expect(trustMod.R1ptTrustProvisioningConfigSchema.parse(JSON.parse(cliTrustRaw)).keys[0]?.keyId).toBe(
        'r1-official-2026-01',
      );

      // 3. CLI blocks forbidden inline/override private-key flags
      expect(() =>
        execFileSync(process.execPath, [SIGN_CLI, 'sign', 'x.r1pt', '--private-key', 'fake'], {
          stdio: 'pipe',
        }),
      ).toThrow();

      // 4. Engine v3.2.1 unsigned -> library sign & CLI sign -> Node + WebCrypto + Desktop Bridge VERIFIED_OFFICIAL
      const unsignedV321 = await buildR1ptPackage({
        deck: sampleDeck,
        tokens: sampleTokens,
        createdAt: '2026-12-19T00:00:00.000Z',
      });
      const v321InPath = path.join(tmpDir, 'unsigned-v321.r1pt');
      const v321OutPath = path.join(tmpDir, 'signed-v321.r1pt');
      fs.writeFileSync(v321InPath, unsignedV321.bytes);

      const libSignedV321 = await signR1ptArchiveBytes(unsignedV321.bytes, {
        keyId: OFFICIAL_R1_KEY_ID,
        privateKeyPem: keys.privateKeyPem,
        publicKeyPem: keys.publicKeyPem,
      });
      expect(libSignedV321.format).toBe('engine-v3.2.1');
      expect(containsPrivateKeyMaterial(libSignedV321.bytes)).toBe(false);

      const cliSignOut = execFileSync(
        process.execPath,
        [SIGN_CLI, 'sign', v321InPath, '--out', v321OutPath],
        { encoding: 'utf8' },
      );
      expect(containsPrivateKeyMaterial(cliSignOut)).toBe(false);
      const cliSignJson = JSON.parse(cliSignOut) as Record<string, unknown>;
      expect(cliSignJson).toMatchObject({
        ok: true,
        format: 'engine-v3.2.1',
        status: 'VERIFIED_OFFICIAL',
        keyId: 'r1-official-2026-01',
      });

      const cliVerifyJson = JSON.parse(
        execFileSync(
          process.execPath,
          [SIGN_CLI, 'verify', v321OutPath, '--require-trusted'],
          { encoding: 'utf8' },
        ),
      ) as Record<string, unknown>;
      expect(cliVerifyJson.status).toBe('VERIFIED_OFFICIAL');

      const signedV321Bytes = new Uint8Array(fs.readFileSync(v321OutPath));
      expect(containsPrivateKeyMaterial(signedV321Bytes)).toBe(false);

      // Node reader
      const nodeLoaded = await readR1ptPackage(signedV321Bytes, { pinnedKeys: pinnedMap });
      expect(nodeLoaded.authenticity).toEqual({
        status: 'VERIFIED_OFFICIAL',
        keyId: 'r1-official-2026-01',
      });

      // WebCrypto browser reader
      const browserLoaded = await readR1ptPackageBrowser(signedV321Bytes, {
        pinnedKeys: pinnedMap,
        requireTrustedSignature: true,
      });
      expect(browserLoaded.authenticity).toEqual({
        status: 'VERIFIED_OFFICIAL',
        keyId: 'r1-official-2026-01',
      });

      // Desktop Bridge honors NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON automatically
      const prevEnv = process.env.NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON;
      process.env.NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON = trustJsonFromLib;
      try {
        expect(Object.keys(resolveEnvironmentTrustedPublicKeys())).toEqual(['r1-official-2026-01']);
        const desktopRes = await openDesktopR1ptPackage({
          ok: true,
          fileName: 'signed-v321.r1pt',
          byteLength: signedV321Bytes.byteLength,
          bytes: signedV321Bytes,
        });
        expect(desktopRes.kind).toBe('engine-v3.2.1');
        if (desktopRes.kind === 'engine-v3.2.1') {
          expect(desktopRes.pkg.authenticity).toEqual({
            status: 'VERIFIED_OFFICIAL',
            keyId: 'r1-official-2026-01',
          });
        }
      } finally {
        if (prevEnv === undefined) delete process.env.NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON;
        else process.env.NEXT_PUBLIC_R1PT_TRUSTED_KEYS_JSON = prevEnv;
      }

      // Negative checks: unknown key, tampered payload, corrupted signature
      await expect(readR1ptPackage(signedV321Bytes, { pinnedKeys: {} })).rejects.toBeInstanceOf(
        SignatureError,
      );
      await expect(
        readR1ptPackageBrowser(signedV321Bytes, { pinnedKeys: {} }),
      ).rejects.toBeInstanceOf(SignatureError);

      const tamZip = await JSZip.loadAsync(signedV321Bytes);
      tamZip.file('deck.json', JSON.stringify({ ...sampleDeck, title: 'Tampered' }));
      const tamBytes = await tamZip.generateAsync({ type: 'uint8array' });
      await expect(readR1ptPackage(tamBytes, { pinnedKeys: pinnedMap })).rejects.toBeInstanceOf(
        IntegrityError,
      );
      await expect(readR1ptPackageBrowser(tamBytes, { pinnedKeys: pinnedMap })).rejects.toBeInstanceOf(
        IntegrityError,
      );

      const badSigZip = await JSZip.loadAsync(signedV321Bytes);
      const manifestObj = JSON.parse(await badSigZip.file('manifest.json')!.async('string')) as {
        signature: { value: string };
      };
      const sigBuf = Buffer.from(manifestObj.signature.value, 'base64');
      sigBuf[0] = (sigBuf[0] ?? 0) ^ 0xff;
      manifestObj.signature.value = sigBuf.toString('base64');
      badSigZip.file('manifest.json', JSON.stringify(manifestObj));
      const badSigBytes = await badSigZip.generateAsync({ type: 'uint8array' });
      await expect(
        readR1ptPackageBrowser(badSigBytes, { pinnedKeys: pinnedMap }),
      ).rejects.toBeInstanceOf(SignatureError);

      // Zero private-key or public-key PEM embedded inside signed v3.2.1 archive
      const v321ZipCheck = await JSZip.loadAsync(signedV321Bytes);
      for (const [name, entry] of Object.entries(v321ZipCheck.files)) {
        if (entry.dir) continue;
        const txt = await entry.async('string');
        expect(containsPrivateKeyMaterial(txt), `Private key leaked in ${name}`).toBe(false);
        expect(txt, `Public key leaked in ${name}`).not.toContain('BEGIN PUBLIC KEY');
      }

      // 5. Legacy Studio 4.0 v4 compatibility: unsigned -> CLI sign -> Node + WebCrypto verified-publisher
      const schemaPath = '../../../src/lib/presentations/schema';
      const v4ExportPath = '../../../src/lib/presentations/v4/r1pt-export-pipeline';
      const v4SecurityPath = '../../../src/lib/presentations/v4/package-security';
      const v4WebVerifyPath = '../../../src/lib/presentations/v4/r1pt-web-verifier';

      const schemaMod = (await import(/* @vite-ignore */ schemaPath)) as {
        createPresentation: (title: string) => unknown;
      };
      const v4ExportMod = (await import(/* @vite-ignore */ v4ExportPath)) as {
        exportPresentationToR1pt: (opts: { presentation: unknown; signing: { mode: 'none' } }) => Promise<
          { ok: true; buffer: Uint8Array } | { ok: false; error: string }
        >;
      };
      const v4SecurityMod = (await import(/* @vite-ignore */ v4SecurityPath)) as {
        verifyR1ptPackageBuffer: (
          bytes: Uint8Array,
          opts: { trustStore: unknown; signaturePolicy: string },
        ) => Promise<{ ok: true; trustState: string; authenticity: { status: string } } | { ok: false; error: string }>;
      };
      const v4WebVerifyMod = (await import(/* @vite-ignore */ v4WebVerifyPath)) as {
        verifyAndExtractR1ptInBrowser: (
          bytes: Uint8Array,
          opts: { trustStore: unknown; signaturePolicy: string },
        ) => Promise<
          | { ok: true; authenticity: { status: string }; assetLoader: { dispose: () => void } }
          | { ok: false; error: string }
        >;
      };

      const legacyDoc = schemaMod.createPresentation('Legacy Signed Compatibility Deck');
      const legacyExport = await v4ExportMod.exportPresentationToR1pt({
        presentation: legacyDoc,
        signing: { mode: 'none' },
      });
      expect(legacyExport.ok).toBe(true);
      if (!legacyExport.ok) return;

      const v4InPath = path.join(tmpDir, 'unsigned-v4.r1pt');
      const v4OutPath = path.join(tmpDir, 'signed-v4.r1pt');
      fs.writeFileSync(v4InPath, legacyExport.buffer);

      const cliV4Out = JSON.parse(
        execFileSync(
          process.execPath,
          [SIGN_CLI, 'sign', v4InPath, '--out', v4OutPath],
          { encoding: 'utf8' },
        ),
      ) as Record<string, unknown>;
      expect(cliV4Out).toMatchObject({
        ok: true,
        format: 'legacy-studio-v4',
        status: 'VERIFIED_OFFICIAL',
        keyId: 'r1-official-2026-01',
      });

      const signedV4Bytes = new Uint8Array(fs.readFileSync(v4OutPath));
      const v4NodeRes = await v4SecurityMod.verifyR1ptPackageBuffer(signedV4Bytes, {
        trustStore: studioStore,
        signaturePolicy: 'require-trusted',
      });
      expect(v4NodeRes.ok).toBe(true);
      if (v4NodeRes.ok) {
        expect(v4NodeRes.trustState).toBe('verified-trusted');
        expect(v4NodeRes.authenticity.status).toBe('verified-publisher');
      }

      const v4BrowserRes = await v4WebVerifyMod.verifyAndExtractR1ptInBrowser(signedV4Bytes, {
        trustStore: studioStore,
        signaturePolicy: 'require-trusted',
      });
      expect(v4BrowserRes.ok).toBe(true);
      if (v4BrowserRes.ok) {
        expect(v4BrowserRes.authenticity.status).toBe('verified-publisher');
        v4BrowserRes.assetLoader.dispose();
      }

      // Studio 4.0 v4 tamper & unknown-key rejection
      const v4EmptyStore = trustMod.createProductionR1ptTrustStore([], { envJson: '' });
      const v4Untrusted = await v4WebVerifyMod.verifyAndExtractR1ptInBrowser(signedV4Bytes, {
        trustStore: v4EmptyStore,
        signaturePolicy: 'require-trusted',
      });
      expect(v4Untrusted.ok).toBe(false);
    },
  );

  it('keeps browser exports unsigned and verifies Desktop staging guards & zero private-key leaks in build outputs', async () => {
    // 1. Browser export remains strictly unsigned-local
    const browserExportPath = '../../../src/lib/presentations/v4/r1pt-browser-export';
    const schemaPath = '../../../src/lib/presentations/schema';
    const browserExportMod = (await import(/* @vite-ignore */ browserExportPath)) as {
      exportPresentationToR1ptBrowser: (opts: { presentation: unknown }) => Promise<
        { ok: true; signingStatus: string } | { ok: false; error: string }
      >;
    };
    const schemaMod = (await import(/* @vite-ignore */ schemaPath)) as {
      createPresentation: (title: string) => unknown;
    };
    const doc = schemaMod.createPresentation('Browser Unsigned Export Check');
    const exported = await browserExportMod.exportPresentationToR1ptBrowser({
      presentation: doc,
    });
    expect(exported.ok).toBe(true);
    if (exported.ok) {
      expect(exported.signingStatus).toBe('unsigned-local');
    }

    // 2. Desktop packaging script enforces private-key rejection
    const pkgScript = fs.readFileSync(path.join(REPO_ROOT, 'scripts/r1-desktop-package.mjs'), 'utf8');
    expect(pkgScript).toContain('R1PT_SIGNING_PRIVATE_KEY_PEM');
    expect(pkgScript).toContain('R1PT_SIGNING_PRIVATE_KEY_PATH');
    expect(pkgScript).toContain('PRIVATE_KEY_PEM_BLOCK_RE');
    expect(pkgScript).toContain('r1-private\\.pem');

    // 3. Scan built client/runtime outputs (if present) for private-key PEM leaks
    expect(scanDirForPrivateKeyPem(path.join(REPO_ROOT, '.next/static'))).toEqual([]);
    expect(scanDirForPrivateKeyPem(path.join(REPO_ROOT, '.desktop-build/server-runtime'))).toEqual([]);
  });
});
