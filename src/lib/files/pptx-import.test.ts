import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { importPptx } from './pptx-import';

async function makePptx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    'ppt/slides/slide1.xml',
    '<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:txBody><a:p><a:r><a:t>Quarterly Review</a:t></a:r></a:p><a:p><a:r><a:t>Revenue grew 12 percent</a:t></a:r></a:p></p:txBody></p:sld>'
  );
  zip.file(
    'ppt/slides/slide2.xml',
    '<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:txBody><a:p><a:r><a:t>Outlook</a:t></a:r></a:p><a:p><a:r><a:t>We expect steady growth</a:t></a:r></a:p></p:txBody></p:sld>'
  );
  zip.file('ppt/media/image1.png', 'fake-png-bytes');
  return Buffer.from(await zip.generateAsync({ type: 'nodebuffer' }));
}

describe('importPptx (real PPTX bytes)', () => {
  it('imports slides as editable text', async () => {
    const out = await importPptx(await makePptx(), { title: 'Quarterly Review' });
    expect(out.document.slides.length).toBe(2);
    expect(out.document.slides[0].name).toBe('Quarterly Review');
    const bodyText = JSON.stringify(out.document.slides[0].elements);
    expect(bodyText).toContain('Revenue grew 12 percent');
    expect(out.document.slides[1].name).toBe('Outlook');
    expect(out.parts.length).toBe(2);
    expect(out.warnings.join()).toMatch(/not preserved/i);
  });

  it('throws on a file with no slides', async () => {
    const zip = new JSZip();
    zip.file('readme.txt', 'hello');
    await expect(importPptx(Buffer.from(await zip.generateAsync({ type: 'nodebuffer' })))).rejects.toThrow(/No slides/);
  });

  it('decodes XML entities in slide text', async () => {
    const zip = new JSZip();
    zip.file('ppt/slides/slide1.xml', '<a:t>R&amp;D spend</a:t>');
    const out = await importPptx(Buffer.from(await zip.generateAsync({ type: 'nodebuffer' })));
    expect(out.parts[0].paragraphs[0]).toBe('R&D spend');
  });
});
