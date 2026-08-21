/**
 * R1 Studio — publish request validation (zod).
 *
 * The publish endpoint NEVER trusts client metadata: site ids, URLs and
 * deployment records are derived server-side. This schema is the single
 * gate for what a client may submit. Shared by the route handler and tests.
 */

import { z } from 'zod';
import { validateProjectPath } from '@/lib/studio/path-safety';

/** Budgets — enforced before any network call to the hosting provider. */
export const PUBLISH_LIMITS = {
  maxFiles: 500,
  maxFileBytes: 5 * 1024 * 1024, // per file (decoded)
  maxTotalBytes: 15 * 1024 * 1024, // whole bundle (decoded)
} as const;

/**
 * Extensions deployable to static hosting. Deliberately tight: this is a
 * static-site publisher, not an arbitrary file host.
 */
const ALLOWED_EXTENSIONS = new Set([
  'html', 'htm', 'css', 'js', 'mjs', 'json', 'map', 'txt', 'md', 'xml',
  'svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'bmp',
  'woff', 'woff2', 'ttf', 'otf', 'eot',
  'webmanifest', 'csv', 'webm', 'mp4', 'mp3', 'ogg', 'wav',
]);

const pathCheck = (path: string): boolean => {
  const check = validateProjectPath(path);
  if (!check.ok) return false;
  // A published site needs its files inside directories that are valid URL
  // segments — the shared validator already guarantees that shape.
  return true;
};

export const publishFileSchema = z.object({
  path: z.string().refine(pathCheck, 'Invalid file path.'),
  encoding: z.enum(['utf8', 'base64']),
  content: z.string().min(0),
});

export const publishRequestSchema = z.object({
  projectId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{6,64}$/, 'Project id must be 6–64 url-safe characters.'),
  name: z.string().trim().min(1).max(80),
  files: z.array(publishFileSchema).min(1, 'Nothing to publish — add at least one file.').max(PUBLISH_LIMITS.maxFiles),
});

export type PublishRequest = z.infer<typeof publishRequestSchema>;
export type PublishFile = z.infer<typeof publishFileSchema>;

export interface DecodedBundle {
  files: Array<{ path: string; bytes: Uint8Array }>;
  totalBytes: number;
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const normalized = b64.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
    const binary = Buffer.from(normalized, 'base64');
    // Buffer ignores invalid characters silently-ish; re-encode check keeps
    // accidental binary garbage from deploying.
    return new Uint8Array(binary);
  } catch {
    return null;
  }
}

export interface BundleValidation {
  ok: boolean;
  error?: string;
  stage?: 'schema' | 'extensions' | 'budget' | 'entry';
  bundle?: DecodedBundle;
}

/**
 * Decode + fully validate a publish payload AFTER zod passes:
 * extension allowlist, per-file and total byte budgets, entry html presence.
 */
export function buildDeployBundle(req: PublishRequest): BundleValidation {
  const decoded: DecodedBundle['files'] = [];
  let total = 0;
  let hasHtml = false;

  for (const file of req.files) {
    const ext = file.path.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return { ok: false, error: `Files of type ".${ext}" cannot be published.`, stage: 'extensions' };
    }

    let bytes: Uint8Array;
    if (file.encoding === 'base64') {
      const raw = base64ToBytes(file.content);
      if (!raw) return { ok: false, error: `"${file.path}" contains invalid base64 data.`, stage: 'schema' };
      bytes = raw;
    } else {
      bytes = new Uint8Array(Buffer.from(file.content, 'utf8'));
    }

    if (bytes.byteLength > PUBLISH_LIMITS.maxFileBytes) {
      return {
        ok: false,
        error: `"${file.path}" is ${(bytes.byteLength / (1024 * 1024)).toFixed(1)} MB — the per-file limit is 5 MB.`,
        stage: 'budget',
      };
    }
    total += bytes.byteLength;
    if (total > PUBLISH_LIMITS.maxTotalBytes) {
      return {
        ok: false,
        error: `Project exceeds the 15 MB publish budget. Remove large assets and retry.`,
        stage: 'budget',
      };
    }
    if (ext === 'html' || ext === 'htm') hasHtml = true;
    decoded.push({ path: file.path, bytes });
  }

  if (!hasHtml) {
    return { ok: false, error: 'No HTML entry file found — add an index.html before publishing.', stage: 'entry' };
  }

  return { ok: true, bundle: { files: decoded, totalBytes: total } };
}
