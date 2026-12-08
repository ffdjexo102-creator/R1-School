/**
 * Android Storage Access Framework (SAF) + Pure-TS Mobile `.r1pt` Package Tests
 *
 * Tests `expo-document-picker`, Expo SDK 58 `File`/`Directory` SAF contracts,
 * bounded RFC 1951 DEFLATE decompression, SHA-256 verification, ZIP security
 * checks (Zip-Slip, duplicate, case collision, encrypted, Zip-Bomb), and
 * Arabic/720p/1080p offline extraction.
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  extractAndVerifyR1ptMobile,
  MOBILE_R1PT_LIMITS,
  sha256HexMobile,
} from '../r1pt-mobile-package';

declare const require: (id: string) => unknown;
const { deflateRawSync } = require('node:zlib') as {
  deflateRawSync: (buf: Uint8Array) => Uint8Array;
};

// ─── Mock Expo DocumentPicker & FileSystem v58 SAF ────────────────────────────

const mockGetDocumentAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockPickDirectoryAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockUriBytesMap = new Map<string, Uint8Array>();
const mockWrittenFiles: Array<{ uri: string; name: string; mimeType: string | null; bytes: Uint8Array }> = [];

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: (...args: unknown[]) => mockGetDocumentAsync(...args),
}));

jest.mock('expo-file-system', () => {
  class MockFile {
    uri: string;
    constructor(...uris: string[]) {
      this.uri = uris.join('/');
    }
    async bytes(): Promise<Uint8Array> {
      const hit = mockUriBytesMap.get(this.uri);
      if (!hit) throw new Error(`File not found for URI: ${this.uri}`);
      return hit;
    }
    write(data: Uint8Array): void {
      mockUriBytesMap.set(this.uri, data);
      const tail = this.uri.split('/').pop() ?? 'file.r1pt';
      mockWrittenFiles.push({
        uri: this.uri,
        name: tail,
        mimeType: 'application/vnd.r1.presentation+zip',
        bytes: data,
      });
    }
  }
  class MockDirectory {
    static pickDirectoryAsync = (...args: unknown[]) => mockPickDirectoryAsync(...args);
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    createFile(name: string, mimeType: string | null) {
      return new MockFile(`${this.uri}/${name}`);
    }
  }
  return { File: MockFile, Directory: MockDirectory };
});

import { exportR1ptViaSaf, importR1ptViaSaf, readR1ptFromContentUri } from '../r1pt-saf';

// ─── Minimal Spec-Compliant ZIP Builder for Unit Tests (Stored & Deflate) ────

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function writeU16LE(arr: number[], v: number) {
  arr.push(v & 0xff, (v >>> 8) & 0xff);
}
function writeU32LE(arr: number[], v: number) {
  arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
}

interface ZipInputEntry {
  name: string;
  data: Uint8Array;
  deflate?: boolean;
  flags?: number;
  externalAttr?: number;
}

function buildTestZip(entries: ZipInputEntry[]): Uint8Array {
  const enc = new TextEncoder();
  const out: number[] = [];
  const cd: number[] = [];

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const compressed = e.deflate ? new Uint8Array(deflateRawSync(e.data)) : e.data;
    const method = e.deflate ? 8 : 0;
    const flags = e.flags ?? 0;
    const crc = crc32(e.data);
    const localOffset = out.length;

    writeU32LE(out, 0x04034b50);
    writeU16LE(out, 20);
    writeU16LE(out, flags);
    writeU16LE(out, method);
    writeU16LE(out, 0);
    writeU16LE(out, 0);
    writeU32LE(out, crc);
    writeU32LE(out, compressed.byteLength);
    writeU32LE(out, e.data.byteLength);
    writeU16LE(out, nameBytes.byteLength);
    writeU16LE(out, 0);
    for (const b of nameBytes) out.push(b);
    for (const b of compressed) out.push(b);

    writeU32LE(cd, 0x02014b50);
    writeU16LE(cd, 0x031e);
    writeU16LE(cd, 20);
    writeU16LE(cd, flags);
    writeU16LE(cd, method);
    writeU16LE(cd, 0);
    writeU16LE(cd, 0);
    writeU32LE(cd, crc);
    writeU32LE(cd, compressed.byteLength);
    writeU32LE(cd, e.data.byteLength);
    writeU16LE(cd, nameBytes.byteLength);
    writeU16LE(cd, 0);
    writeU16LE(cd, 0);
    writeU16LE(cd, 0);
    writeU16LE(cd, 0);
    writeU32LE(cd, e.externalAttr ?? 0);
    writeU32LE(cd, localOffset);
    for (const b of nameBytes) cd.push(b);
  }

  const cdOffset = out.length;
  for (const b of cd) out.push(b);

  writeU32LE(out, 0x06054b50);
  writeU16LE(out, 0);
  writeU16LE(out, 0);
  writeU16LE(out, entries.length);
  writeU16LE(out, entries.length);
  writeU32LE(out, cd.length);
  writeU32LE(out, cdOffset);
  writeU16LE(out, 0);

  return new Uint8Array(out);
}

function makeSampleMobileR1pt(opts: { stageW?: number; stageH?: number; arabic?: boolean } = {}): Uint8Array {
  const enc = new TextEncoder();
  const stageW = opts.stageW ?? 1280;
  const stageH = opts.stageH ?? 720;
  const irObj = {
    schemaVersion: 4,
    id: 'deck-mobile-1',
    title: opts.arabic ? 'درس الكيمياء — Mobile' : 'Chemistry Mobile Deck',
    stage: { width: stageW, height: stageH },
    slides: [
      {
        id: 's-1',
        transition: 'fade',
        animation: { fragments: [{ index: 0, targetElementIds: ['el-2'] }] },
        elements: [
          {
            id: 'el-1',
            kind: 'heading',
            x: 80,
            y: 80,
            w: 800,
            h: 120,
            text: {
              alignment: 'start',
              lineHeight: 1.4,
              paragraphs: [
                {
                  runs: [
                    {
                      text: opts.arabic ? 'مرحبا بكم في جامعة R1' : 'Welcome to R1 Studio 4.0',
                      fontSize: 42,
                      weight: 'bold',
                    },
                  ],
                },
              ],
            },
          },
          {
            id: 'el-2',
            kind: 'paragraph',
            x: 80,
            y: 260,
            w: 700,
            h: 100,
            text: {
              alignment: 'start',
              lineHeight: 1.4,
              paragraphs: [{ runs: [{ text: 'Step 1 fragment', fontSize: 24 }] }],
            },
          },
        ],
      },
    ],
    assets: { assets: {} },
  };
  const mimetypeBytes = enc.encode('application/vnd.r1.presentation+zip');
  const irBytes = enc.encode(JSON.stringify(irObj));
  const themeCssBytes = enc.encode(':root { --r1-bg: #111614; }');
  const manifestObj = {
    formatVersion: '1.0.0',
    presentation: {
      id: irObj.id,
      title: irObj.title,
      slideCount: 1,
      stage: { width: stageW, height: stageH, aspectRatio: '16:9' },
    },
    files: [
      {
        path: 'mimetype',
        byteLength: mimetypeBytes.byteLength,
        sha256: sha256HexMobile(mimetypeBytes),
        mimeType: 'text/plain',
        role: 'mimetype',
      },
      {
        path: 'presentation.json',
        byteLength: irBytes.byteLength,
        sha256: sha256HexMobile(irBytes),
        mimeType: 'application/json',
        role: 'ir',
      },
      {
        path: 'theme/theme.css',
        byteLength: themeCssBytes.byteLength,
        sha256: sha256HexMobile(themeCssBytes),
        mimeType: 'text/css',
        role: 'theme',
      },
    ],
  };
  const manifestBytes = enc.encode(JSON.stringify(manifestObj));
  return buildTestZip([
    { name: 'mimetype', data: mimetypeBytes, deflate: false },
    { name: 'presentation.json', data: irBytes, deflate: true },
    { name: 'theme/theme.css', data: themeCssBytes, deflate: true },
    { name: 'manifest.json', data: manifestBytes, deflate: true },
  ]);
}

describe('Android SAF .r1pt handlers & Pure-TS mobile package verification', () => {
  beforeEach(() => {
    mockGetDocumentAsync.mockReset();
    mockPickDirectoryAsync.mockReset();
    mockUriBytesMap.clear();
    mockWrittenFiles.length = 0;
  });

  it('imports and exports .r1pt through Android SAF and handles cancellation & invalid inputs', async () => {
    const sample = makeSampleMobileR1pt({ arabic: true, stageW: 1920, stageH: 1080 });

    // Cancel handling
    mockGetDocumentAsync.mockResolvedValueOnce({ canceled: true, assets: null });
    expect(await importR1ptViaSaf()).toMatchObject({ ok: false, canceled: true, code: 'canceled' });

    // Disallowed non-r1pt extension handling
    mockGetDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'content://doc/1', name: 'notes.txt', size: 120 }],
    });
    expect(await importR1ptViaSaf()).toMatchObject({ ok: false, code: 'invalid_extension' });

    // Oversized (> 75 MiB) archive blocked before reading
    mockGetDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'content://doc/big', name: 'huge.r1pt', size: MOBILE_R1PT_LIMITS.maxCompressedBytes + 1 }],
    });
    expect(await importR1ptViaSaf()).toMatchObject({ ok: false, code: 'archive_too_large' });

    // Valid content URI import via DocumentPicker + Expo File
    const pickUri = 'content://com.android.providers.downloads/document/raw_lesson.r1pt';
    mockUriBytesMap.set(pickUri, sample);
    mockGetDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: pickUri, name: 'raw_lesson.r1pt', size: sample.byteLength }],
    });
    const imported = await importR1ptViaSaf();
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.fileName).toBe('raw_lesson.r1pt');
      expect(sha256HexMobile(imported.bytes)).toBe(sha256HexMobile(sample));
    }

    // Incoming content:// VIEW intent reader + remote http:// rejection
    expect(await readR1ptFromContentUri(pickUri, 'intent.r1pt')).toMatchObject({
      ok: true,
      fileName: 'intent.r1pt',
    });
    expect(await readR1ptFromContentUri('https://evil.example/a.r1pt')).toMatchObject({
      ok: false,
      code: 'unsupported_uri_scheme',
    });

    // Export cancel + export success
    mockPickDirectoryAsync.mockRejectedValueOnce(new Error('User canceled folder picker'));
    expect(await exportR1ptViaSaf('arabic lesson?.r1pt', sample)).toMatchObject({
      ok: false,
      canceled: true,
      code: 'canceled',
    });

    mockPickDirectoryAsync.mockResolvedValueOnce(new (jest.requireMock('expo-file-system') as { Directory: new (u: string) => unknown }).Directory('content://tree/downloads'));
    const exported = await exportR1ptViaSaf('درس الكيمياء?.r1pt', sample);
    expect(exported).toMatchObject({
      ok: true,
      fileName: 'درس الكيمياء_.r1pt',
      byteLength: sample.byteLength,
    });
    expect(mockWrittenFiles).toHaveLength(1);
    expect(sha256HexMobile(mockWrittenFiles[0].bytes)).toBe(sha256HexMobile(sample));
  });

  it('inflates real DEFLATE entries, verifies SHA-256 digests, and blocks tampered, Zip-Slip, duplicate, encrypted, and Zip-Bomb packages', async () => {
    const valid = makeSampleMobileR1pt({ arabic: true, stageW: 1920, stageH: 1080 });
    const parsed = await extractAndVerifyR1ptMobile(valid);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.trustState).toBe('unsigned-local');
      expect(parsed.presentation.stage).toEqual({ width: 1920, height: 1080 });
      expect(parsed.filesVerified).toBe(3);
    }

    // Tampered archive bytes (alter presentation content without updating manifest hash)
    const enc = new TextEncoder();
    const tamperedIr = enc.encode('{"schemaVersion":4,"id":"tamper","title":"X","stage":{"width":1280,"height":720},"slides":[{"id":"s1","elements":[]}]}');
    const cleanIr = enc.encode('{"schemaVersion":4,"id":"clean","title":"Y","stage":{"width":1280,"height":720},"slides":[{"id":"s1","elements":[]}]}');
    const mime = enc.encode('application/vnd.r1.presentation+zip');
    const badManifest = enc.encode(
      JSON.stringify({
        formatVersion: '1.0.0',
        presentation: { id: 'clean', title: 'Y', slideCount: 1, stage: { width: 1280, height: 720 } },
        files: [
          { path: 'mimetype', byteLength: mime.byteLength, sha256: sha256HexMobile(mime), mimeType: 'text/plain', role: 'mimetype' },
          { path: 'presentation.json', byteLength: tamperedIr.byteLength, sha256: sha256HexMobile(cleanIr), mimeType: 'application/json', role: 'ir' },
        ],
      }),
    );
    const tamperedZip = buildTestZip([
      { name: 'mimetype', data: mime },
      { name: 'presentation.json', data: tamperedIr, deflate: true },
      { name: 'manifest.json', data: badManifest, deflate: true },
    ]);
    expect(await extractAndVerifyR1ptMobile(tamperedZip)).toMatchObject({
      ok: false,
      code: 'hash_mismatch',
    });

    // Zip-Slip path traversal
    const slipZip = buildTestZip([{ name: '../etc/passwd', data: enc.encode('root'), deflate: false }]);
    expect(await extractAndVerifyR1ptMobile(slipZip)).toMatchObject({ ok: false, code: 'zip_slip' });

    // Duplicate & case-collision entries
    const dupZip = buildTestZip([
      { name: 'manifest.json', data: enc.encode('{}') },
      { name: 'MANIFEST.json', data: enc.encode('{}') },
    ]);
    expect(await extractAndVerifyR1ptMobile(dupZip)).toMatchObject({
      ok: false,
      code: 'case_collision',
    });

    // Encrypted entry rejected
    const encZip = buildTestZip([{ name: 'manifest.json', data: enc.encode('{}'), flags: 0x0001 }]);
    expect(await extractAndVerifyR1ptMobile(encZip)).toMatchObject({
      ok: false,
      code: 'encrypted_entry',
    });

    // Zip-Bomb ratio limit enforced cleanly
    const hugeZeros = new Uint8Array(64 * 1024);
    const bombZip = buildTestZip([{ name: 'manifest.json', data: hugeZeros, deflate: true }]);
    expect(
      await extractAndVerifyR1ptMobile(bombZip, { limits: { maxCompressionRatio: 5 } }),
    ).toMatchObject({ ok: false, code: 'zip_bomb' });

    // Unsupported future format major rejected cleanly
    const futureManifest = enc.encode(
      JSON.stringify({
        formatVersion: '99.0.0',
        presentation: { id: 'p', title: 'Future', slideCount: 1, stage: { width: 1280, height: 720 } },
        files: [],
      }),
    );
    const futureZip = buildTestZip([{ name: 'manifest.json', data: futureManifest }]);
    expect(await extractAndVerifyR1ptMobile(futureZip)).toMatchObject({
      ok: false,
      code: 'incompatible_version',
    });
  });
});
