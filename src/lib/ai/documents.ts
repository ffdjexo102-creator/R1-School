/**
 * R1 University — Chat document attachments
 *
 * The AI Tutor composer accepts more than images:
 *
 *   • PDF  → sent to Gemini as native bytes (inlineData, application/pdf).
 *            The model reads the page layout, tables and figures itself.
 *   • DOCX → the text is extracted locally (a .docx is a ZIP holding
 *            word/document.xml), so no Word binary ever travels to the
 *            provider and no server-side parser is needed.
 *   • TXT/MD → read as plain text.
 *
 * Everything here is dependency-free and browser-safe: no Node API is used
 * at module scope, so client components can import it directly.
 */

export type ChatDocumentType = 'pdf' | 'docx' | 'text' | 'legacy-doc' | 'unsupported';

const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const LEGACY_DOC_MIME = 'application/msword';

/** Documents share the image budget: 20 MB per file. */
export const MAX_DOCUMENT_SIZE_BYTES = 20 * 1024 * 1024;

/** How many documents may ride along with a single message. */
export const MAX_DOCUMENTS_PER_MESSAGE = 3;

/** Extracted text is capped so one huge document cannot flood the context. */
export const MAX_DOCUMENT_TEXT_CHARS = 120_000;

/** `accept` attribute for the composer's file input. */
export const CHAT_FILE_ACCEPT = 'image/*,.pdf,.docx,.txt,.md,.markdown';

function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

/** MIME types for the extensions the tutor accepts. */
const EXTENSION_MIME: Record<string, string> = {
  pdf: PDF_MIME,
  docx: DOCX_MIME,
  doc: LEGACY_DOC_MIME,
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  heic: 'image/heic',
  avif: 'image/avif',
};

/**
 * The file's MIME type, falling back to its extension. Browsers report an
 * empty type for some files, and FileReader would then label the data URL
 * application/octet-stream — which the API contract rejects.
 */
export function resolveFileMimeType(file: File): string {
  const reported = (file.type || '').toLowerCase();
  // Some systems report every file as octet-stream — the extension knows better.
  if (reported && reported !== 'application/octet-stream') return reported;
  return EXTENSION_MIME[fileExtension(file.name)] ?? reported;
}

/**
 * Read a file as a data URL with an explicit MIME type, so the payload the
 * API receives always carries the type the contract expects.
 */
export async function fileToDataUrl(file: File, mimeType: string): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(
      null,
      Array.from(bytes.subarray(i, i + chunkSize)) as number[]
    );
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

/**
 * Classify a picked file. The MIME type wins when the browser reports a
 * known document type; the extension is the fallback (drag & drop and some
 * browsers report an empty type for .docx/.md).
 */
export function detectChatDocumentType(file: File): ChatDocumentType {
  const mime = resolveFileMimeType(file).toLowerCase();
  const ext = fileExtension(file.name);

  if (mime === PDF_MIME || ext === 'pdf') return 'pdf';
  if (mime === DOCX_MIME || ext === 'docx') return 'docx';
  if (mime === LEGACY_DOC_MIME || ext === 'doc') return 'legacy-doc';
  if (
    mime === 'text/plain' ||
    mime === 'text/markdown' ||
    ext === 'txt' ||
    ext === 'md' ||
    ext === 'markdown'
  ) {
    return 'text';
  }
  return 'unsupported';
}

/**
 * Reject files the tutor cannot read. Returns a user-facing message, or
 * null when the file is acceptable.
 */
export function validateChatDocument(file: File): string | null {
  const type = detectChatDocumentType(file);
  if (type === 'unsupported') {
    return `"${file.name}" is not a supported file — upload a PDF, a Word document (.docx), or a text file (.txt, .md).`;
  }
  if (type === 'legacy-doc') {
    return `Legacy .doc files are not supported — open "${file.name}", save it as .docx or PDF, then upload it again.`;
  }
  if (file.size === 0) {
    return `"${file.name}" is empty.`;
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB — documents must be under 20 MB.`;
  }
  return null;
}

/**
 * Read a document as plain text. PDFs are excluded on purpose: the model
 * reads those natively, so their bytes are sent untouched.
 */
export async function extractChatDocumentText(file: File): Promise<string> {
  const type = detectChatDocumentType(file);
  if (type === 'text') {
    return truncateDocumentText(await file.text());
  }
  if (type === 'docx') {
    const xml = await readDocxDocumentXml(await file.arrayBuffer());
    return truncateDocumentText(docxXmlToText(xml));
  }
  throw new Error('This file type cannot be read as text.');
}

/**
 * Label a document block for the model. Applied server-side (once) so the
 * provider, the legacy Gemini path and the chat history all phrase the
 * attachment identically.
 */
export function formatDocumentText(name: string, text: string): string {
  const label = String(name ?? '').trim() || 'attachment';
  return `--- Attached document: ${label} ---\n${text}`;
}

function truncateDocumentText(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (normalized.length <= MAX_DOCUMENT_TEXT_CHARS) return normalized;
  return `${normalized.slice(0, MAX_DOCUMENT_TEXT_CHARS)}\n\n[Document truncated at ${MAX_DOCUMENT_TEXT_CHARS.toLocaleString()} characters.]`;
}

// ── DOCX (ZIP → word/document.xml → text) ───────────────────────────────────

const DOCX_ENTRY_NAME = 'word/document.xml';
const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CENTRAL_SIGNATURE = 0x02014b50;

function findEndOfCentralDirectory(view: DataView): number {
  const min = Math.max(0, view.byteLength - 22 - 0xffff);
  for (let i = view.byteLength - 22; i >= min; i -= 1) {
    if (view.getUint32(i, true) === ZIP_EOCD_SIGNATURE) return i;
  }
  return -1;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot read .docx files — save the document as PDF or paste its text instead.');
  }
  // Copy into a standalone buffer so the Blob owns exactly these bytes.
  const blob = new Blob([data.slice().buffer as ArrayBuffer]);
  const stream = blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const inflated = await new Response(stream).arrayBuffer();
  return new Uint8Array(inflated);
}

/**
 * Minimal ZIP reader: locate the central directory, find the requested
 * entry and inflate it. Enough for a .docx, small enough to ship.
 */
async function readZipEntry(buffer: ArrayBuffer, entryName: string): Promise<Uint8Array | null> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const eocd = findEndOfCentralDirectory(view);
  if (eocd === -1) return null;

  const entryCount = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  for (let i = 0; i < entryCount; i += 1) {
    const entry = readCentralEntry(view, offset);
    if (!entry) return null;
    const name = new TextDecoder().decode(
      bytes.subarray(offset + 46, offset + 46 + entry.nameLength),
    );
    if (name === entryName) return readEntryData(view, bytes, entry);
    offset = entry.nextOffset;
  }
  return null;
}

interface ZipCentralEntry {
  method: number;
  compressedSize: number;
  localOffset: number;
  nameLength: number;
  nextOffset: number;
}

function readCentralEntry(view: DataView, offset: number): ZipCentralEntry | null {
  if (offset + 46 > view.byteLength) return null;
  if (view.getUint32(offset, true) !== ZIP_CENTRAL_SIGNATURE) return null;
  const nameLength = view.getUint16(offset + 28, true);
  const extraLength = view.getUint16(offset + 30, true);
  const commentLength = view.getUint16(offset + 32, true);
  return {
    method: view.getUint16(offset + 10, true),
    compressedSize: view.getUint32(offset + 20, true),
    localOffset: view.getUint32(offset + 42, true),
    nameLength,
    nextOffset: offset + 46 + nameLength + extraLength + commentLength,
  };
}

async function readEntryData(
  view: DataView,
  bytes: Uint8Array,
  entry: ZipCentralEntry
): Promise<Uint8Array | null> {
  if (entry.localOffset + 30 > view.byteLength) return null;
  const nameLength = view.getUint16(entry.localOffset + 26, true);
  const extraLength = view.getUint16(entry.localOffset + 28, true);
  const start = entry.localOffset + 30 + nameLength + extraLength;
  const data = bytes.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return data;
  if (entry.method === 8) return inflateRaw(data);
  return null; // unsupported compression method
}

async function readDocxDocumentXml(buffer: ArrayBuffer): Promise<string> {
  const entry = await readZipEntry(buffer, DOCX_ENTRY_NAME);
  if (!entry) {
    throw new Error('This file could not be read as a Word document (.docx).');
  }
  return new TextDecoder().decode(entry);
}

/** Turn WordprocessingML into readable text: paragraphs become lines. */
function docxXmlToText(xml: string): string {
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<w:cr\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<w:noBreakHyphen\b[^>]*\/>/g, '-');
  return decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ''));
}

const XML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeXmlEntity(entity: string, match: string): string {
  const known = XML_ENTITIES[entity];
  if (known) return known;
  const code = entity.startsWith('#x')
    ? parseInt(entity.slice(2), 16)
    : parseInt(entity.slice(1), 10);
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match;
  try {
    return String.fromCodePoint(code);
  } catch {
    return match;
  }
}

function decodeXmlEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (match, entity: string) => decodeXmlEntity(entity, match)
  );
}
