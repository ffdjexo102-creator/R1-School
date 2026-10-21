import { describe, expect, it } from 'vitest';
import { buildChatContentParts, toGeminiParts } from '@/lib/ai/gemini';

const PDF_DATA_URL = 'data:application/pdf;base64,JVBERi0=';

describe('buildChatContentParts', () => {
  it('keeps the user text first, then the attachments', () => {
    const parts = buildChatContentParts('Explain this', [
      { kind: 'image', dataUrl: 'data:image/png;base64,AAA' },
      { kind: 'pdf', dataUrl: PDF_DATA_URL },
      { kind: 'text', name: 'notes.docx', text: 'Extracted body' },
    ]);

    expect(parts[0]).toEqual({ type: 'text', text: 'Explain this' });
    expect(parts[1]).toEqual({ type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } });
    expect(parts[2]).toEqual({ type: 'pdf_url', pdf_url: { url: PDF_DATA_URL } });
    expect(parts[3]).toEqual({
      type: 'document_text',
      document: { name: 'notes.docx', text: 'Extracted body' },
    });
  });

  it('omits the text part for an attachment-only message', () => {
    const parts = buildChatContentParts('', [{ kind: 'pdf', dataUrl: PDF_DATA_URL }]);
    expect(parts).toHaveLength(1);
    expect(parts[0].type).toBe('pdf_url');
  });

  it('drops empty document text', () => {
    const parts = buildChatContentParts('Hi', [{ kind: 'text', name: 'empty.txt', text: '  ' }]);
    expect(parts).toHaveLength(1);
    expect(parts[0].type).toBe('text');
  });
});

describe('toGeminiParts', () => {
  it('sends a PDF as native inline data', () => {
    const parts = toGeminiParts([{ type: 'pdf_url', pdf_url: { url: PDF_DATA_URL } }]);
    expect(parts).toEqual([{ inlineData: { mimeType: 'application/pdf', data: 'JVBERi0=' } }]);
  });

  it('sends an extracted document as labelled text', () => {
    const parts = toGeminiParts([
      { type: 'document_text', document: { name: 'notes.docx', text: 'Extracted body' } },
    ]);
    expect(parts).toHaveLength(1);
    expect(String(parts[0].text)).toContain('notes.docx');
    expect(String(parts[0].text)).toContain('Extracted body');
  });
});
