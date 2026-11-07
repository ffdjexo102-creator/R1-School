// ─── Test fixtures: build real minimal files in-memory ───────────────────────
// DOCX is a ZIP of stored entries (no compression) — hand-rolled here so the
// fixture is a genuinely valid DOCX that mammoth can parse.

import { crc32 } from 'node:zlib';
import * as XLSX from 'xlsx';

function zipStored(entries: Record<string, string>): Buffer {
  const chunks: Buffer[] = [];
  const central: { name: Buffer; crc: number; size: number; offset: number }[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const data = Buffer.from(content, 'utf8');
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0, 6);
    header.writeUInt16LE(0, 8); // stored
    header.writeUInt32LE(crc32(data) >>> 0, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBuf.length, 26);
    header.writeUInt16LE(0, 28);
    central.push({ name: nameBuf, crc: crc32(data) >>> 0, size: data.length, offset });
    chunks.push(header, nameBuf, data);
    offset += header.length + nameBuf.length + data.length;
  }

  const cdStart = offset;
  for (const c of central) {
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt32LE(c.crc, 16);
    header.writeUInt32LE(c.size, 20);
    header.writeUInt32LE(c.size, 24);
    header.writeUInt16LE(c.name.length, 28);
    header.writeUInt32LE(c.offset, 42);
    chunks.push(header, c.name);
    offset += 46 + c.name.length;
  }

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(central.length, 8);
  eocd.writeUInt16LE(central.length, 10);
  eocd.writeUInt32LE(offset - cdStart, 12);
  eocd.writeUInt32LE(cdStart, 16);
  chunks.push(eocd);
  return Buffer.concat(chunks);
}

function docxXml(bodyInner: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyInner}</w:body></w:document>`;
}

function para(text: string, style?: string): string {
  const styleXml = style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : '';
  return `<w:p>${styleXml}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
}

export function makeDocx(): Buffer {
  const table = `<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Revenue</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Growth</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>100</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>12%</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`;
  return zipStored({
    '[Content_Types].xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': docxXml(
      para('Quarterly Performance', 'Heading1') +
        para('Revenue grew twelve percent this quarter.') +
        table
    ),
  });
}

export function makeXlsx(): Buffer {
  const sales = XLSX.utils.aoa_to_sheet([
    ['Quarter', 'Revenue'],
    ['Q1', 100],
    ['Q2', 112],
    ['Q3', null],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sales, 'Sales');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

export function makePdf(): Buffer {
  const content = 'BT /F1 24 Tf 100 700 Td (Quarterly Report) Tj ET';
  const pdf = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${content.length} >> stream`,
    content,
    'endstream endobj',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    'trailer << /Root 1 0 R >>',
    '%%EOF',
  ].join('\n');
  return Buffer.from(pdf, 'utf8');
}

export const CSV_SAMPLE = 'Quarter,Revenue\nQ1,100\nQ2,"1,200"\nQ3,\nQ4,125';
export const SVG_SAMPLE =
  '<svg xmlns="http://www.w3.org/2000/svg"><title>Quarterly chart</title><desc>Revenue by quarter</desc><text>Q1 growth</text></svg>';
