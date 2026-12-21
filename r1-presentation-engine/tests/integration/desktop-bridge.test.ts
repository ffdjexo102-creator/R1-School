import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { afterAll, describe, expect, it } from 'vitest';
import { buildR1ptPackage } from '@r1/packager';
import { inspectDesktopR1ptPayload, openDesktopR1ptPackage } from '@r1/desktop-bridge';
import { GOLDEN_TOKENS } from '../golden-decks/fixtures';
import type { DeckDocument } from '@r1/contracts';

const require = createRequire(import.meta.url);
const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '../../..');
const r1ptNative = require(path.join(REPO_ROOT, 'desktop/r1pt-native.cjs')) as {
  extractR1ptPathFromArgv: (argv: string[]) => string | null;
  readValidatedR1ptFile: (p: string) => { ok: boolean; code?: string; fileName?: string; byteLength?: number; bytes?: Uint8Array; error?: string };
  writeValidatedR1ptFile: (p: string, b: Uint8Array) => { ok: boolean; code?: string; fileName?: string; byteLength?: number; error?: string };
  createR1ptNativeController: (deps: Record<string, unknown>) => {
    stagePendingFile: (p: string) => { ok: boolean; fileName?: string };
    consumePendingFile: () => { ok: boolean; code?: string; fileName?: string; byteLength?: number; bytes?: Uint8Array };
  };
};

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r1-desktop-p5-'));

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const sampleV321Deck: DeckDocument = {
  schemaVersion: '3.2.1',
  deckId: 'desk-v321',
  title: 'Desktop Engine v3.2.1 Deck',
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
          props: { title: 'تشغيل محلي على سطح المكتب', align: 'start', emphasis: 'display' },
        },
      ],
    },
  ],
};

describe('Phase 5 Integration — Desktop Native Bridge & IPC Security', () => {
  it('saves and opens v3.2.1 .r1pt packages via desktop/r1pt-native.cjs + Explorer launch without exposing host paths', async () => {
    const built = await buildR1ptPackage({
      deck: sampleV321Deck,
      tokens: GOLDEN_TOKENS,
      createdAt: '2026-12-19T00:00:00.000Z',
    });

    const targetPath = path.join(tmpDir, 'lesson-v321.r1pt');
    const writeRes = r1ptNative.writeValidatedR1ptFile(targetPath, built.bytes);
    expect(writeRes.ok).toBe(true);
    expect(writeRes.fileName).toBe('lesson-v321.r1pt');
    // Host path must NEVER be returned in IPC payload
    expect('resolvedPath' in writeRes).toBe(false);

    // Explorer double-click argv extraction + pending handoff
    const extracted = r1ptNative.extractR1ptPathFromArgv(['electron.exe', '--flag', targetPath]);
    expect(extracted).toBe(path.resolve(targetPath));

    const ctrl = r1ptNative.createR1ptNativeController({});
    expect(ctrl.stagePendingFile(targetPath).ok).toBe(true);
    const consumed = ctrl.consumePendingFile();
    expect(consumed.ok).toBe(true);
    expect(consumed.fileName).toBe('lesson-v321.r1pt');
    expect('resolvedPath' in consumed).toBe(false);

    // Route through @r1/desktop-bridge
    const opened = await openDesktopR1ptPackage({
      ok: true,
      fileName: consumed.fileName!,
      byteLength: consumed.byteLength!,
      bytes: consumed.bytes!,
    });
    expect(opened.kind).toBe('engine-v3.2.1');
    if (opened.kind === 'engine-v3.2.1') {
      expect(opened.pkg.deck.title).toBe('Desktop Engine v3.2.1 Deck');
      expect(opened.pkg.authenticity).toEqual({ status: 'UNSIGNED_LOCAL' });
    }
  });

  it('preserves legacy Studio 4.0 v4 .r1pt archives intact without rewriting user bytes', async () => {
    const legacyZip = new JSZip();
    legacyZip.file(
      'manifest.json',
      JSON.stringify({ format: 'r1pt', formatVersion: '4.0.0', packageVersion: '1.0.0' }),
    );
    legacyZip.file('presentation.json', JSON.stringify({ id: 'legacy-1', title: 'Legacy Deck', slides: [] }));
    const legacyBytes = await legacyZip.generateAsync({ type: 'uint8array' });

    const legacyPath = path.join(tmpDir, 'legacy-v4.r1pt');
    expect(r1ptNative.writeValidatedR1ptFile(legacyPath, legacyBytes).ok).toBe(true);

    const readRes = r1ptNative.readValidatedR1ptFile(legacyPath);
    expect(readRes.ok).toBe(true);

    const fmt = await inspectDesktopR1ptPayload({
      ok: true,
      fileName: 'legacy-v4.r1pt',
      byteLength: readRes.byteLength!,
      bytes: readRes.bytes!,
    });
    expect(fmt.kind).toBe('legacy-studio');

    const opened = await openDesktopR1ptPackage({
      ok: true,
      fileName: 'legacy-v4.r1pt',
      byteLength: readRes.byteLength!,
      bytes: readRes.bytes!,
    });
    expect(opened.kind).toBe('legacy-studio');
    if (opened.kind === 'legacy-studio') {
      expect(Buffer.from(opened.bytes).equals(Buffer.from(legacyBytes))).toBe(true);
    }
  });

  it('blocks IPC attacks: wrong extension, UNC path, non-ZIP bytes, and raw ZIP path traversal', async () => {
    // Disallowed extension
    expect(r1ptNative.readValidatedR1ptFile(path.join(tmpDir, 'evil.exe')).ok).toBe(false);
    // UNC path
    expect(r1ptNative.readValidatedR1ptFile('\\\\attacker\\share\\x.r1pt').ok).toBe(false);
    // Non-ZIP payload
    expect(
      r1ptNative.writeValidatedR1ptFile(
        path.join(tmpDir, 'fake.r1pt'),
        new Uint8Array(Buffer.from('not-a-zip-file-at-all-padding-bytes')),
      ).ok,
    ).toBe(false);

    // Raw ZIP path traversal (`../escape.txt`)
    const evilZip = new JSZip();
    evilZip.file('../escape.txt', 'malicious');
    const evilBytes = await evilZip.generateAsync({ type: 'uint8array' });
    const evilWrite = r1ptNative.writeValidatedR1ptFile(path.join(tmpDir, 'evil-trav.r1pt'), evilBytes);
    expect(evilWrite.ok).toBe(false);
    expect(evilWrite.code).toBe('zip_traversal');
  });

  it('verifies .r1pt file association in electron-builder.yml and zero API keys in desktop shell', () => {
    const builderYml = fs.readFileSync(path.join(REPO_ROOT, 'desktop/electron-builder.yml'), 'utf8');
    expect(builderYml).toContain('ext: r1pt');
    expect(builderYml).toContain('application/vnd.r1.presentation+zip');

    const pkgScript = fs.readFileSync(path.join(REPO_ROOT, 'scripts/r1-desktop-package.mjs'), 'utf8');
    expect(pkgScript).toContain('GEMINI_API_KEY');
    expect(pkgScript).toContain('PEXELS_API_KEY');
  });
});
