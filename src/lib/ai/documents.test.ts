import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import {
  detectChatDocumentType,
  extractChatDocumentText,
  fileToDataUrl,
  formatDocumentText,
  resolveFileMimeType,
  validateChatDocument,
} from '@/lib/ai/documents';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// ── Minimal ZIP writer (a .docx is a ZIP) ───────────────────────────────────

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return ~crc >>> 0;
}

function makeZip(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const compressed = new Uint8Array(deflateRawSync(entry.data));
    const crc = crc32(entry.data);

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 8, true); // deflate
    lv.setUint32(14, crc, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);

    locals.push(local, compressed);
    centrals.push(central);
    offset += local.length + compressed.length;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const all = [...locals, ...centrals, eocd];
  const total = all.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of all) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function docxFile(documentXml: string, name = 'notes.docx'): File {
  const zip = makeZip([
    { name: '[Content_Types].xml', data: new TextEncoder().encode('<Types/>') },
    { name: 'word/document.xml', data: new TextEncoder().encode(documentXml) },
  ]);
  return new File([zip.slice().buffer], name, { type: DOCX_MIME });
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('detectChatDocumentType', () => {
  it('detects PDFs, Word and text documents', () => {
    expect(detectChatDocumentType(new File([''], 'paper.pdf'))).toBe('pdf');
    expect(detectChatDocumentType(new File([''], 'essay.docx'))).toBe('docx');
    expect(detectChatDocumentType(new File([''], 'notes.txt'))).toBe('text');
    expect(detectChatDocumentType(new File([''], 'README.md'))).toBe('text');
  });

  it('falls back to the MIME type when the extension is missing', () => {
    const file = new File([''], 'download', { type: DOCX_MIME });
    expect(detectChatDocumentType(file)).toBe('docx');
  });

  it('flags legacy .doc and unsupported files', () => {
    expect(detectChatDocumentType(new File([''], 'old.doc'))).toBe('legacy-doc');
    expect(detectChatDocumentType(new File([''], 'sheet.xlsx'))).toBe('unsupported');
  });
});

describe('validateChatDocument', () => {
  it('accepts supported documents', () => {
    expect(validateChatDocument(new File(['x'], 'paper.pdf'))).toBeNull();
    expect(validateChatDocument(new File(['x'], 'essay.docx'))).toBeNull();
    expect(validateChatDocument(new File(['x'], 'notes.txt'))).toBeNull();
  });

  it('rejects legacy .doc with actionable guidance', () => {
    const error = validateChatDocument(new File(['x'], 'old.doc'));
    expect(error).toBeTruthy();
    expect(error).toContain('.docx');
  });

  it('rejects empty and oversized files', () => {
    expect(validateChatDocument(new File([], 'paper.pdf'))).toContain('empty');
    const big = { name: 'paper.pdf', size: 21 * 1024 * 1024, type: 'application/pdf' } as File;
    expect(validateChatDocument(big)).toContain('20 MB');
  });

  it('rejects unsupported file types', () => {
    expect(validateChatDocument(new File(['x'], 'photo.heic'))).toContain('not a supported file');
  });
});

describe('extractChatDocumentText', () => {
  it('reads the text of a .docx', async () => {
    const file = docxFile(
      '<w:document><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t>World</w:t></w:r></w:p></w:body></w:document>'
    );
    const text = await extractChatDocumentText(file);
    expect(text).toContain('Hello');
    expect(text).toContain('World');
  });

  it('decodes entities and keeps paragraph breaks', async () => {
    const file = docxFile(
      '<w:document><w:body><w:p><w:r><w:t>Tom &amp; Jerry &lt;3</w:t></w:r></w:p>' +
        '<w:p/></w:body></w:document>'
    );
    const text = await extractChatDocumentText(file);
    expect(text).toContain('Tom & Jerry <3');
  });

  it('reads plain text files', async () => {
    const file = new File(['# Notes\nSome content'], 'notes.md', { type: 'text/markdown' });
    const text = await extractChatDocumentText(file);
    expect(text).toContain('# Notes');
    expect(text).toContain('Some content');
  });

  it('reports a readable error for a file that is not a .docx', async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'broken.docx', { type: DOCX_MIME });
    await expect(extractChatDocumentText(file)).rejects.toThrow(/could not be read/i);
  });
});

describe('formatDocumentText', () => {
  it('labels the document for the model', () => {
    expect(formatDocumentText('essay.docx', 'Body')).toContain('essay.docx');
    expect(formatDocumentText('essay.docx', 'Body')).toContain('Body');
  });

  it('falls back to a generic label for an unnamed document', () => {
    expect(formatDocumentText('', 'Body')).toContain('attachment');
  });
});

describe('resolveFileMimeType', () => {
  it('uses the reported type when the browser has one', () => {
    expect(resolveFileMimeType(new File([''], 'paper.pdf', { type: 'application/pdf' }))).toBe(
      'application/pdf',
    );
  });

  it('falls back to the extension when the type is empty', () => {
    expect(resolveFileMimeType(new File([''], 'paper.pdf'))).toBe('application/pdf');
    expect(resolveFileMimeType(new File([''], 'essay.docx'))).toBe(DOCX_MIME);
    expect(resolveFileMimeType(new File([''], 'photo.png'))).toBe('image/png');
  });

  it('returns an empty type for an unknown extension', () => {
    expect(resolveFileMimeType(new File([''], 'data.bin'))).toBe('');
  });
});

describe('fileToDataUrl', () => {
  it('encodes the bytes with the requested MIME type', async () => {
    const url = await fileToDataUrl(new File(['hello'], 'greeting.txt'), 'text/plain');
    expect(url).toBe(`data:text/plain;base64,${btoa('hello')}`);
  });

  it('labels a PDF as application/pdf even when the browser reports none', async () => {
    const url = await fileToDataUrl(new File(['%PDF-1.4'], 'paper.pdf'), 'application/pdf');
    expect(url.startsWith('data:application/pdf;base64,')).toBe(true);
  });
});
