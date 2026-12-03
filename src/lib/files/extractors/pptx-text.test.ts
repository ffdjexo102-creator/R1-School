import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { extractFile } from './index';
import { extractPptx } from './pptx';
import { extractTextFile } from './text';

async function buildSamplePptx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    'ppt/slides/slide1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
      <p:cSld>
        <p:spTree>
          <p:sp><p:txBody><a:p><a:r><a:t>Q3 Clinical Trial Results</a:t></a:r></a:p></p:txBody></p:sp>
          <p:sp><p:txBody><a:p><a:r><a:t>Primary endpoint met across 612 patients.</a:t></a:r></a:p></p:txBody></p:sp>
          <p:graphicFrame><a:graphic><a:graphicData><a:tbl>
            <a:tr><a:tc><a:txBody><a:p><a:r><a:t>Cohort</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>ResponseRate</a:t></a:r></a:p></a:txBody></a:tc></a:tr>
            <a:tr><a:tc><a:txBody><a:p><a:r><a:t>Treatment</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>68%</a:t></a:r></a:p></a:txBody></a:tc></a:tr>
            <a:tr><a:tc><a:txBody><a:p><a:r><a:t>Control</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>31%</a:t></a:r></a:p></a:txBody></a:tc></a:tr>
          </a:tbl></a:graphicData></a:graphic></p:graphicFrame>
        </p:spTree>
      </p:cSld>
    </p:sld>`,
  );
  zip.file(
    'ppt/notesSlides/notesSlide1.xml',
    `<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
      <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Speaker note: p &lt; 0.001 statistically significant.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
    </p:notes>`,
  );
  zip.file('ppt/media/image1.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]));
  return zip.generateAsync({ type: 'nodebuffer' });
}

function buildSampleWebpVp8x(width: number, height: number): Buffer {
  const buf = Buffer.alloc(32);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(24, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  buf.writeUIntLE(width - 1, 24, 3);
  buf.writeUIntLE(height - 1, 27, 3);
  return buf;
}

describe('extractPptx', () => {
  it('extracts slide copy, tables, speaker notes, and embedded image count', async () => {
    const buf = await buildSamplePptx();
    const out = await extractPptx(buf);

    expect(out.blocks.length).toBeGreaterThanOrEqual(2);
    const joined = out.blocks.map((b) => b.text).join('\n');
    expect(joined).toContain('Q3 Clinical Trial Results');
    expect(joined).toContain('Primary endpoint met across 612 patients.');
    expect(out.blocks.some((b) => String(b.section).includes('Speaker Notes'))).toBe(true);
    expect(joined).toContain('p < 0.001 statistically significant');

    expect(out.tables).toHaveLength(1);
    expect(out.tables[0]?.headers).toEqual(['Cohort', 'ResponseRate']);
    expect(out.tables[0]?.rows).toHaveLength(2);
    expect(out.images).toBe(1);
    expect(out.metadata?.slideCount).toBe(1);
  });
});

describe('extractTextFile', () => {
  it('parses Markdown headings and pipe tables with numeric columns', () => {
    const md = [
      '# Renewable Transition',
      '',
      'Solar LCOE fell dramatically over the decade.',
      '',
      '## Regional Generation',
      '',
      '| Region | CapacityGW | SharePct |',
      '| --- | ---: | ---: |',
      '| Europe | 260 | 24 |',
      '| Asia | 710 | 49 |',
    ].join('\n');

    const out = extractTextFile(Buffer.from(md, 'utf8'), 'text/markdown');
    expect(out.blocks.map((b) => b.text).join('\n')).toContain('Solar LCOE fell dramatically');
    expect(out.tables).toHaveLength(1);
    expect(out.tables[0]?.headers).toEqual(['Region', 'CapacityGW', 'SharePct']);
    expect(out.tables[0]?.rows[0]).toEqual(['Europe', 260, 24]);
  });

  it('extracts plain text cleanly and handles empty input safely', () => {
    const plain = extractTextFile(Buffer.from('First paragraph.\n\nSecond paragraph.', 'utf8'), 'text/plain');
    expect(plain.blocks.length).toBeGreaterThanOrEqual(1);
    expect(plain.warnings).toEqual([]);

    const empty = extractTextFile(Buffer.from('   \n  ', 'utf8'), 'text/plain');
    expect(empty.blocks).toHaveLength(0);
    expect(empty.warnings.length).toBeGreaterThan(0);
  });
});

describe('extractFile dispatcher', () => {
  it('dispatches pptx, markdown, and webp dimension headers cleanly', async () => {
    const pptxRes = await extractFile(
      await buildSamplePptx(),
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    );
    expect(pptxRes.ok).toBe(true);
    if (pptxRes.ok) {
      expect(pptxRes.extraction.tables).toHaveLength(1);
    }

    const mdRes = await extractFile(Buffer.from('# Brief\n\nFacts only.', 'utf8'), 'text/markdown');
    expect(mdRes.ok).toBe(true);

    const webpRes = await extractFile(buildSampleWebpVp8x(1920, 1080), 'image/webp');
    expect(webpRes.ok).toBe(true);
    if (webpRes.ok) {
      expect(webpRes.extraction.metadata?.width).toBe(1920);
      expect(webpRes.extraction.metadata?.height).toBe(1080);
    }
  });
});
