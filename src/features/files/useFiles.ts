// ─── R1 File System: browser client hook ─────────────────────────────────────
// Typed fetch wrapper for /api/files. Same-origin, cookie auth. No agent
// involvement; pure UI data layer.

import { useCallback, useEffect, useState } from 'react';

export interface R1FileSummary {
  id: string;
  ownerId: string;
  originalName: string;
  sanitizedName: string;
  mimeType: string;
  extension: string;
  kind: string;
  sizeBytes: number;
  currentVersion: number;
  processingStatus: string;
  createdAt: string;
  updatedAt: string;
}

async function readJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => null)) as T | { error?: string } | null;
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error ?? 'Request failed.');
  return data as T;
}

export function useFiles(kind?: string) {
  const [files, setFiles] = useState<R1FileSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (kind) params.set('kind', kind);
      const data = await readJson<{ files: R1FileSummary[] }>(
        await fetch(`/api/files?${params.toString()}`)
      );
      setFiles(data.files);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load files.');
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (kind) params.set('kind', kind);
    fetch(`/api/files?${params.toString()}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as { files: R1FileSummary[] } | { error?: string } | null;
        if (!res.ok) throw new Error((data as { error?: string } | null)?.error ?? 'Request failed.');
        if (!cancelled) setFiles((data as { files: R1FileSummary[] }).files);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load files.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const upload = useCallback(
    async (file: File) => {
      const form = new FormData();
      form.append('file', file);
      const data = await readJson<{ file: R1FileSummary }>(await fetch('/api/files', { method: 'POST', body: form }));
      await refresh();
      return data.file;
    },
    [refresh]
  );

  const extract = useCallback(async (fileId: string) => {
    const data = await readJson<{ ok: boolean; chunks: number; error?: string }>(
      await fetch(`/api/files/${fileId}/extract`, { method: 'POST' })
    );
    if (!data.ok) throw new Error(data.error ?? 'Extraction failed.');
    await refresh();
    return data;
  }, [refresh]);

  const softDelete = useCallback(
    async (fileId: string) => {
      await readJson(await fetch(`/api/files/${fileId}`, { method: 'DELETE' }));
      await refresh();
    },
    [refresh]
  );

  const restore = useCallback(
    async (fileId: string) => {
      await readJson(await fetch(`/api/files/${fileId}?action=restore`, { method: 'POST' }));
      await refresh();
    },
    [refresh]
  );

  return { files, loading, error, refresh, upload, extract, softDelete, restore };
}
