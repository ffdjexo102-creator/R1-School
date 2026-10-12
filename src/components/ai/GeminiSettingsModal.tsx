'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Key, CheckCircle2, Cpu, X, ShieldCheck, Zap, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Error } from '@/components/r1/R1';
import { GEMINI_MODELS, GEMINI_API_KEYS_URL } from '@/lib/ai/gemini';
import { ApiKeyInput } from '@/components/ai/onboarding';
import { CONNECT_AI_ERROR_MESSAGE, isValidApiKeyFormat } from '@/lib/ai/onboarding';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  onConnectionChanged: () => void;
}

export function GeminiSettingsModal({
  isOpen,
  onClose,
  selectedModel,
  onSelectModel,
  onConnectionChanged,
}: Props) {
  const [apiKey, setApiKey] = useState('');
  const [status, setStatus] = useState<{ kind: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);

  const checkConnection = useCallback(async () => {
    try {
      const res = await fetch('/api/ai/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ check: true }),
      });
      const data = await res.json().catch(() => ({}));
      setConnected(res.ok && data.connected === true);
    } catch {
      setConnected(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setApiKey('');
      setStatus(null);
      setBusy(false);
      checkConnection();
    }
  }, [isOpen, checkConnection]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch('/api/ai/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKey.trim() }),
      });
      if (res.status === 401) {
        // R1 session failure — never misreport it as a key failure.
        setStatus({ kind: 'error', message: 'Your session has expired. Please sign in again, then retry.' });
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.connected) {
        setConnected(true);
        setStatus({ kind: 'success', message: 'Gemini AI connected' });
        setApiKey('');
        onConnectionChanged();
      } else {
        setStatus({ kind: 'error', message: CONNECT_AI_ERROR_MESSAGE });
      }
    } catch {
      setStatus({ kind: 'error', message: CONNECT_AI_ERROR_MESSAGE });
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch('/api/ai/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clear: true }),
      });
      if (res.ok) {
        setConnected(false);
        setStatus({ kind: 'info', message: 'AI connection removed.' });
        onConnectionChanged();
      } else {
        setStatus({ kind: 'error', message: 'Unable to remove the connection. Please try again.' });
      }
    } catch {
      setStatus({ kind: 'error', message: 'Unable to remove the connection. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  const canSave = isValidApiKeyFormat(apiKey);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 dark:bg-slate-950/80">
      <div className="relative max-h-[90vh] w-full max-w-xl space-y-6 overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[6px] border border-slate-200 text-slate-500 dark:border-slate-700">
              <Cpu className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Study Assistance</p>
              <h3 className="r1-display mt-0.5 text-[22px] text-slate-900 dark:text-white">
                Gemini AI connection
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Connect your AI and pick your model</p>
            </div>
          </div>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-[6px] text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-300" aria-label="Close settings">
            <X className="h-4 w-4" />
          </button>
        </div>

        {connected && (
          <p className="border-t border-slate-200 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300" role="status">
            AI connected to Google Gemini — your key is stored securely on R1 University&apos;s servers.
          </p>
        )}

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Key className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" /> Gemini API key
            </label>
            <a
              href={GEMINI_API_KEYS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-[11px] font-semibold text-slate-900 underline-offset-4 hover:underline dark:text-slate-100"
            >
              Get free key at Google AI Studio <Zap className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>

          <ApiKeyInput value={apiKey} onChange={setApiKey} disabled={busy} placeholder="Paste your Gemini API key" />

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleSave}
              disabled={busy || !canSave}
              className="h-10 text-xs font-semibold px-4 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                'Test & Save Key'
              )}
            </Button>
            {connected && (
              <Button
                type="button"
                variant="ghost"
                onClick={handleRemove}
                disabled={busy}
                className="h-10 text-xs font-semibold px-4 text-red-600 dark:text-red-400"
              >
                Remove connection
              </Button>
            )}
          </div>

          {status && (
            status.kind === 'error' ? (
              <R1Error message={status.message} />
            ) : (
              <p className="border-t border-slate-200 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300" role="status">
                {status.message}
              </p>
            )
          )}

          <p className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5" />
            Your key is stored server-side only and never kept in your browser.
          </p>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300" id="gemini-model-label">Select default model</p>
          <div className="space-y-2" role="radiogroup" aria-labelledby="gemini-model-label">
            {GEMINI_MODELS.map((model) => (
              <button
                key={model.id}
                type="button"
                role="radio"
                aria-checked={selectedModel === model.id}
                onClick={() => onSelectModel(model.id)}
                className={`flex w-full items-start gap-3 rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  selectedModel === model.id
                    ? 'border-slate-900 bg-slate-50 dark:border-slate-100 dark:bg-slate-800/60'
                    : 'border-slate-200 hover:border-slate-400 dark:border-slate-800 dark:hover:border-slate-600'
                }`}
              >
                <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  selectedModel === model.id ? 'border-[5px] border-slate-900 dark:border-slate-100' : 'border-slate-300 dark:border-slate-600'
                }`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">{model.name}</span>
                    <span className="text-[10px] uppercase tracking-[0.08em] text-slate-400">{model.provider}</span>
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">{model.description}</span>
                  <span className="mt-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">Recommended: {model.recommendedFor}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <Button variant="outline" size="sm" onClick={onClose} className="h-9 px-5 text-xs">
            Cancel
          </Button>
          <Button size="sm" onClick={onClose} className="h-9 px-6 text-xs">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}


