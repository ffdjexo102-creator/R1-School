'use client';

/**
 * Work Mode — Preview pane. Renders the current project through the R1
 * Preview Engine: assembled Blob URLs inside a tightly sandboxed iframe.
 * No terminal, no dev server, no build step.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { listWorkFiles, readWorkFile } from '@/features/work/api';
import {
  PREVIEW_SANDBOX,
  buildPreviewDocument,
  rewriteAssetUrls,
  type PreviewInputFile,
} from '@/features/work/preview';

interface Props {
  projectId: string;
  /** Increment to trigger a refresh (e.g. after agent edits + request_preview). */
  refreshSignal: number;
}

function previewSettingKey(projectId: string): string {
  return `r1-work-preview:${projectId}`;
}

export function PreviewPane({ projectId, refreshSignal }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [entry, setEntry] = useState('index.html');
  const [reactCdn, setReactCdn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const [frameKey, setFrameKey] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const ownedUrls = useRef<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(previewSettingKey(projectId));
      if (raw) {
        const parsed = JSON.parse(raw) as { entry?: string; reactCdn?: boolean };
        if (typeof parsed.entry === 'string' && parsed.entry) setEntry(parsed.entry);
        if (typeof parsed.reactCdn === 'boolean') setReactCdn(parsed.reactCdn);
      } else {
        setEntry('index.html');
        setReactCdn(false);
      }
    } catch {
      setEntry('index.html');
      setReactCdn(false);
    }
    setUrl(null);
    setError(null);
    setWarnings([]);
    setRuntimeErrors([]);
  }, [projectId]);

  const revokeOwned = useCallback(() => {
    for (const u of ownedUrls.current) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // Already revoked — harmless.
      }
    }
    ownedUrls.current = [];
  }, []);

  useEffect(() => revokeOwned, [revokeOwned]);

  const build = useCallback(async () => {
    setLoading(true);
    setError(null);
    setWarnings([]);
    setRuntimeErrors([]);
    try {
      try {
        window.localStorage.setItem(previewSettingKey(projectId), JSON.stringify({ entry, reactCdn }));
      } catch {
        // UX cache only — preview still works without it.
      }
      const listed = await listWorkFiles(projectId);
      if (listed.error || !listed.files || listed.files.length === 0) {
        setError('This project has no files yet.');
        setLoading(false);
        return;
      }
      // Load text contents needed for the preview (bounded).
      const inputs: PreviewInputFile[] = [];
      let budget = 400 * 1024;
      for (const meta of listed.files) {
        if (budget <= 0) break;
        if (meta.size_bytes > 200 * 1024) continue;
        if (!/\.(html?|css|js|mjs|svg|json)$/i.test(meta.path)) continue;
        const read = await readWorkFile(projectId, meta.path);
        if (read.error || read.content === undefined) continue;
        inputs.push({ path: meta.path, content: read.content.slice(0, budget) });
        budget -= read.content.length;
      }
      const built = buildPreviewDocument(inputs, { entry: entry || 'index.html', reactCdn });
      if (!built.ok) {
        setError(built.error);
        setLoading(false);
        return;
      }
      // Materialize per-file Blob URLs, then rewrite relative references.
      revokeOwned();
      const blobFor = new Map<string, string>();
      for (const f of inputs) {
        const blob = new Blob([f.content], { type: 'text/plain' });
        const objectUrl = URL.createObjectURL(blob);
        ownedUrls.current.push(objectUrl);
        blobFor.set(f.path, objectUrl);
      }
      const html = rewriteAssetUrls(built.html, built.entry, (resolved) => blobFor.get(resolved) ?? null);
      const docUrl = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      ownedUrls.current.push(docUrl);
      setUrl(docUrl);
      setWarnings(built.warnings);
      setFrameKey((k) => k + 1);
    } catch {
      setError('Preview failed to build. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [projectId, entry, reactCdn, revokeOwned]);

  // Rebuild when the project, settings, or agent refresh signal changes.
  useEffect(() => {
    void build();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, refreshSignal]);

  // Runtime errors forwarded by the preview error hook (validated origin).
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = iframeRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const data = event.data as { source?: string; message?: string } | null;
      if (!data || data.source !== 'r1-preview-error') return;
      const message = String(data.message ?? 'Unknown preview error').slice(0, 300);
      setRuntimeErrors((prev) => (prev.includes(message) ? prev : [...prev.slice(-4), message]));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [frameKey]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 py-2">
        <Input
          value={entry}
          onChange={(e) => setEntry(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void build();
          }}
          aria-label="Preview entry file"
          className="h-7 min-w-[120px] flex-1 font-mono text-[11px]"
        />
        <label className="flex cursor-pointer items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400" title="Inject a React 18 runtime (esm.sh CDN) for React projects">
          <input
            type="checkbox"
            checked={reactCdn}
            onChange={(e) => {
              setReactCdn(e.target.checked);
            }}
            className="h-3.5 w-3.5 rounded"
          />
          React
        </label>
        <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => void build()} aria-label="Reload preview" title="Reload preview">
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
        </Button>
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open preview in new tab"
            title="Open preview in new tab"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      {warnings.length > 0 && (
        <p className="mx-3 mb-1.5 shrink-0 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-700 dark:bg-amber-950/30 dark:text-amber-300">
          {warnings.join(' ')}
        </p>
      )}
      {error ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <AlertCircle className="h-6 w-6 text-slate-300 dark:text-slate-600" />
          <p className="text-xs text-slate-500 dark:text-slate-400">{error}</p>
          <Button size="sm" variant="secondary" onClick={() => void build()}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="relative min-h-0 flex-1 bg-white dark:bg-slate-950">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 dark:bg-slate-950/70">
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            </div>
          )}
          {url && (
            <iframe
              key={frameKey}
              ref={iframeRef}
              src={url}
              title="Project preview"
              sandbox={PREVIEW_SANDBOX}
              className="h-full w-full border-0 bg-white"
            />
          )}
        </div>
      )}

      {runtimeErrors.length > 0 && (
        <div className="max-h-24 shrink-0 overflow-y-auto border-t border-red-200 bg-red-50 px-3 py-1.5 dark:border-red-900/40 dark:bg-red-950/20">
          {runtimeErrors.map((m, i) => (
            <p key={i} className="truncate font-mono text-[11px] text-red-700 dark:text-red-300" title={m}>
              {m}
            </p>
          ))}
        </div>
      )}
      <p className="shrink-0 px-3 py-1 text-[10px] text-slate-400 dark:text-slate-500">
        Isolated preview — project code cannot access your R1 account or keys.
      </p>
    </div>
  );
}
