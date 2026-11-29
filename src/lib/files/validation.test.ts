import { describe, expect, it } from 'vitest';
import { extensionOf, sanitizeFilename, validateUpload } from './validation';
import { formatByExtension, formatByMime, SUPPORTED_FORMATS } from './types';

describe('sanitizeFilename', () => {
  it('strips path separators and control chars', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('a/b\\c d.pdf')).toBe('c d.pdf');
  });

  it('never returns empty', () => {
    expect(sanitizeFilename('')).toBe('r1-file');
    expect(sanitizeFilename('...---')).toBe('r1-file');
  });

  it('caps length at 180', () => {
    expect(sanitizeFilename('a'.repeat(300)).length).toBeLessThanOrEqual(180);
  });

  it('replaces unsupported chars with underscore', () => {
    expect(sanitizeFilename('report!?.docx')).toBe('report__.docx');
  });
});

describe('extensionOf / format lookup', () => {
  it('parses extensions case-insensitively', () => {
    expect(extensionOf('REPORT.PDF')).toBe('pdf');
    expect(extensionOf('noext')).toBe('');
  });

  it('finds formats by extension and mime', () => {
    expect(formatByExtension('pdf')?.mime).toBe('application/pdf');
    expect(formatByMime('image/png')?.kind).toBe('image');
    expect(formatByExtension('exe')).toBeUndefined();
  });

  it('covers all 16 registered formats including txt, md, and webp', () => {
    const exts = SUPPORTED_FORMATS.map((f) => f.extension).sort();
    expect(exts).toEqual(
      ['csv', 'docx', 'jpeg', 'jpg', 'md', 'mp3', 'mp4', 'pdf', 'png', 'pptx', 'svg', 'txt', 'wav', 'webm', 'webp', 'xlsx']
        .filter((_, i, a) => a.indexOf(_) === i)
        .sort(),
    );
  });

  it('normalizes Android/browser application/octet-stream and markdown quirks without relaxing concrete MIME mismatches', () => {
    const md = validateUpload({ filename: 'notes.md', mimeType: 'text/plain', sizeBytes: 120 });
    expect(md.ok).toBe(true);
    expect(md.mimeType).toBe('text/markdown');

    const safPptx = validateUpload({ filename: 'deck.pptx', mimeType: 'application/octet-stream', sizeBytes: 4096 });
    expect(safPptx.ok).toBe(true);
    expect(safPptx.kind).toBe('presentation');

    const webp = validateUpload({ filename: 'hero.webp', mimeType: 'image/webp', sizeBytes: 2048 });
    expect(webp.ok).toBe(true);
    expect(webp.kind).toBe('image');
  });
});

describe('validateUpload', () => {
  it('accepts a valid PDF', () => {
    const r = validateUpload({ filename: 'notes.pdf', mimeType: 'application/pdf', sizeBytes: 1024 });
    expect(r.ok).toBe(true);
    expect(r.kind).toBe('document');
    expect(r.extension).toBe('pdf');
  });

  it('rejects unsupported formats', () => {
    const r = validateUpload({ filename: 'run.exe', mimeType: 'application/octet-stream', sizeBytes: 10 });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('Unsupported');
  });

  it('rejects MIME mismatch (one format under another identity)', () => {
    const r = validateUpload({ filename: 'notes.pdf', mimeType: 'image/png', sizeBytes: 10 });
    expect(r.ok).toBe(false);
  });

  it('normalizes CSV text/plain quirk', () => {
    const r = validateUpload({ filename: 'data.csv', mimeType: 'text/plain', sizeBytes: 10 });
    expect(r.ok).toBe(true);
    expect(r.mimeType).toBe('text/csv');
  });

  it('rejects empty and oversized files', () => {
    expect(validateUpload({ filename: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 0 }).ok).toBe(false);
    const r = validateUpload({ filename: 'big.pdf', mimeType: 'application/pdf', sizeBytes: 26 * 1024 * 1024 });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('exceeds');
  });

  it('accepts video within its larger cap', () => {
    const r = validateUpload({ filename: 'clip.mp4', mimeType: 'video/mp4', sizeBytes: 50 * 1024 * 1024 });
    expect(r.ok).toBe(true);
    expect(r.kind).toBe('video');
  });
});
