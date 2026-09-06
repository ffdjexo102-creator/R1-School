'use client';

/**
 * R1 Studio — Theia host (client).
 *
 * Embeds the Eclipse Theia browser app. When the Theia backend is reachable
 * (via THEIA_URL / /api/studio/theia-proxy), the workbench is the real Theia
 * IDE — file explorer, Monaco editor, terminal, search, SCM, extensions, etc.
 * are all provided by Theia, not reimplemented.
 *
 * When Theia is not configured/running, this component renders a professional
 * setup guide (never a fake editor) and links back to R1 University.
 *
 * Identity: the iframe title and surrounding chrome use "R1 Studio" exclusively;
 * Theia Blueprint branding is suppressed by the r1-branding extension.
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useTheme } from '@/context/ThemeContext';

const PROXY_PATH = '/api/studio/theia-proxy';

type ProbeState = 'checking' | 'ready' | 'not-configured' | 'unreachable';

export function TheiaStudioHost() {
  const { theme } = useTheme();
  const [probe, setProbe] = useState<ProbeState>('checking');
  const [iframeKey, setIframeKey] = useState(0);
  const [startingAttempt, setStartingAttempt] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const check = useCallback(async () => {
    setProbe('checking');
    setStartingAttempt(0);
    // Poll up to ~20s while the orchestrator brings Theia up. 503 (not-configured) is terminal,
    // 502 (unreachable) is retried — the orchestrator spawns Theia on `npm run dev`/`npm run start`.
    const maxRetries = 15;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      setStartingAttempt(attempt);
      try {
        const res = await fetch(PROXY_PATH, { method: 'HEAD', cache: 'no-store' });
        if (res.status === 503) { setProbe('not-configured'); return; }
        if (res.status === 502) {
          if (attempt < maxRetries) {
            await new Promise((r) => setTimeout(r, attempt < 3 ? 600 : 1200));
            continue;
          }
          setProbe('unreachable'); return;
        }
        setProbe('ready'); return;
      } catch {
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        setProbe('unreachable'); return;
      }
    }
  }, []);

  useEffect(() => { void check(); }, [check]);

  // Sync R1 University theme to Studio iframe
  useEffect(() => {
    if (probe !== 'ready') return;
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;
    // Pass theme; primary color sync could be added here if needed
    iframe.contentWindow.postMessage({ type: 'r1-theme', theme }, window.location.origin);
  }, [theme, probe]);

  if (probe === 'checking') {
    const isStarting = startingAttempt > 0 && startingAttempt < 15;
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0b1120] text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-600 border-t-blue-500" aria-hidden />
          <p className="text-[13px] text-slate-400">
            {isStarting ? `Starting R1 Studio… (${startingAttempt + 1}/15)` : 'Opening R1 Studio…'}
          </p>
          {isStarting && (
            <p className="text-[11px] text-slate-500 max-w-sm text-center">
              Internal IDE runtime is warming up. This is automatic — no second terminal needed.
            </p>
          )}
        </div>
      </div>
    );
  }

  if (probe === 'ready') {
    return (
      <div className="flex h-full w-full flex-col bg-[#0b1120]">
        {/* Thin R1 chrome above Theia — subtle, professional */}
        <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#1e293b] bg-[#0f172a] px-3">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-semibold tracking-wide text-slate-200">R1 Studio</span>
            <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300" title="R1 Studio is currently in Beta — admin-only access">Beta</span>
            <span className="hidden text-[11px] text-slate-500 sm:inline">— powered by Eclipse Theia</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href="/dashboard"
              className="rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              title="Back to R1 University"
            >
              ← Dashboard
            </Link>
            <button
              onClick={() => setIframeKey(k => k + 1)}
              className="rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              title="Reload workbench"
            >
              Reload
            </button>
          </div>
        </div>

        {/* Theia workbench — real IDE (not a fake Monaco shell) */}
        {/* Same-origin via proxy → frame-src 'self' suffices; no external host.
            No sandbox: Theia requires same-origin + scripts to access IndexedDB, cookies, and workers.
            Security is provided by same-origin proxy, auth (requireAdmin — Admin-only Beta), CSP, and origin checks in server.mjs. */}
        <iframe
          ref={iframeRef}
          key={iframeKey}
          title="R1 Studio IDE"
          src={`${PROXY_PATH}?theme=${theme}`}
          className="h-full w-full flex-1 border-0 bg-white"
          allow="clipboard-read; clipboard-write; cross-origin-isolated"
        />

        {/* Fallback notice (hidden unless iframe fails to load) */}
        <noscript>
          <div className="p-4 text-sm text-amber-300">JavaScript is required for R1 Studio.</div>
        </noscript>
      </div>
    );
  }

  // Not configured or unreachable — honest setup guide, never a fake editor
  return <TheiaSetupGuide state={probe} onRetry={check} />;
}

function TheiaSetupGuide({ state, onRetry }: { state: 'not-configured' | 'unreachable'; onRetry: () => void }) {
  const isNotConfigured = state === 'not-configured';
  return (
    <div className="flex h-full w-full flex-col overflow-auto bg-[#0f172a] text-slate-200">
      <div className="mx-auto w-full max-w-3xl px-6 py-10 sm:py-14">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <span className="text-sm font-bold">R1</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[18px] font-semibold leading-none">R1 Studio</h1>
              <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300" title="R1 Studio is currently in Beta — admin-only access">Beta</span>
            </div>
            <p className="mt-1 text-[12px] text-slate-400">Professional IDE · Eclipse Theia · EPL-2.0 · Beta — admin-only access during testing</p>
          </div>
          <span className="ml-auto rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300">
            {isNotConfigured ? 'Not configured' : 'Backend unreachable'}
          </span>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 sm:p-7">
          <h2 className="text-[13px] font-semibold text-slate-100">
            {isNotConfigured
              ? 'Theia backend is not configured on this deployment'
              : 'Theia backend is not running'}
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
            {isNotConfigured
              ? 'R1 Studio now runs on Eclipse Theia — a real IDE with file explorer, Monaco editor, terminal, search, source control, debugging, extensions and more. This deployment has not yet set THEIA_URL.'
              : 'R1 Studio is built on Eclipse Theia. The browser app backend is not reachable at THEIA_URL. In development this means the Theia server is not running on :3001.'}
          </p>

          <div className="mt-6 space-y-4">
            <div>
              <h3 className="text-[12px] font-semibold uppercase tracking-wider text-slate-300">Quick start (local)</h3>
              <pre className="mt-2 overflow-auto rounded-lg bg-[#020617] p-3 text-[12px] leading-relaxed text-slate-300">
{`# Normal workflow — Theia starts automatically (no second terminal)
npm run dev
# Open http://localhost:3000/studio

# Low-level / debugging (optional)
# npm run dev:next          # Next.js only, Theia must be running separately
# node r1-studio/scripts/r1-theia-dev-server.mjs  # standalone Theia on :3001`}
              </pre>
            </div>

            <div>
              <h3 className="text-[12px] font-semibold uppercase tracking-wider text-slate-300">Production</h3>
              <p className="mt-2 text-[12px] leading-relaxed text-slate-400">
                Deploy <code className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">r1-studio</code> as a sidecar/service (Dockerfile provided) and set{' '}
                <code className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">THEIA_URL</code> on the Next.js deployment to its internal URL. The{' '}
                <code className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">/api/studio/theia-proxy</code> route then serves the workbench same-origin,
                so authentication cookies and CSP (<code className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">frame-src &apos;self&apos;</code>) remain simple.
              </p>
            </div>

            <div>
              <h3 className="text-[12px] font-semibold uppercase tracking-wider text-slate-300">Migrating existing projects</h3>
              <p className="mt-2 text-[12px] leading-relaxed text-slate-400">
                Projects created in the previous R1 Studio (IndexedDB <code className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">r1-studio</code> DB) are still in your browser.
                Once Theia is running, use <span className="font-medium text-slate-300">R1: Import Project from R1 University</span> in the Command Palette (<code className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">Ctrl+Shift+P</code>) to import them into the workspace.
              </p>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap gap-2">
            <button
              onClick={onRetry}
              className="rounded-lg bg-blue-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-blue-500"
            >
              Retry
            </button>
            <Link
              href="/dashboard"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-[13px] font-medium text-slate-200 hover:bg-slate-700"
            >
              Back to Dashboard
            </Link>
            <a
              href="https://github.com/eclipse-theia/theia"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-slate-700 px-4 py-2 text-[13px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              Eclipse Theia →
            </a>
          </div>

          <p className="mt-6 border-t border-slate-800 pt-4 text-[11px] leading-relaxed text-slate-500">
            Eclipse Theia is licensed under the Eclipse Public License 2.0 (EPL-2.0). R1 Studio does not claim ownership of Eclipse Theia.
            Upstream LICENSE and NOTICE are retained in the <code className="rounded bg-slate-800 px-1 py-0.5">r1-studio</code> distribution.
          </p>
        </div>

        <div className="mt-6 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
          <h3 className="text-[12px] font-semibold text-slate-300">What changed</h3>
          <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">
            The previous custom editor (<code className="rounded bg-slate-800 px-1 py-0.5 text-slate-400">src/features/studio/workbench</code>) has been decommissioned. It was a textarea+highlight overlay and did not provide a real IDE (no IntelliSense, no real terminal, no debugging, no extension host). It is now archived in{' '}
            <code className="rounded bg-slate-800 px-1 py-0.5 text-slate-400">src/features/studio/_legacy</code> for reference and will be removed after migration verification. IDE capabilities are now provided by Eclipse Theia itself.
          </p>
        </div>
      </div>
    </div>
  );
}
