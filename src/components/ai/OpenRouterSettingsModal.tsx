'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Key, CheckCircle2, AlertCircle, Cpu, X, ShieldCheck, Zap, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OPENROUTER_MODELS, OPENROUTER_API_KEYS_URL } from '@/lib/ai/openrouter-framework';
import { ApiKeyInput } from '@/components/ai/onboarding';
import { CONNECT_AI_ERROR_MESSAGE } from '@/lib/ai/onboarding';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  onConnectionChanged: () => void;
}

/**
 * AI connection settings. The student's key is tested and stored SERVER-SIDE
 * (user_ai_keys via /api/ai/connect — SECURITY DEFINER RPCs keyed to the
 * authenticated session). The key is never read back from storage, never
 * written to localStorage/sessionStorage, and never rendered.
 */
export function OpenRouterSettingsModal({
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
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.connected) {
        setConnected(true);
        setStatus({ kind: 'success', message: 'OpenRouter AI connected' });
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

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-xl w-full space-y-6 border border-slate-200 dark:border-slate-800 shadow-elevated relative animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-200 dark:border-blue-900/60">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                OpenRouter AI Connection
                <Badge variant="ai" className="text-[10px]">Cloud LLM</Badge>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Connect your AI and pick your model</p>
            </div>
          </div>
          <button onClick={onClose} className="-m-2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300" aria-label="Close settings">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Connection state */}
        {connected && (
          <div className="p-3 rounded-xl text-xs font-medium flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>AI connected to OpenRouter — your key is stored securely on R1 University&apos;s servers.</span>
          </div>
        )}

        {/* API Key Input */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Key className="h-4 w-4 text-blue-600 dark:text-blue-400" /> OpenRouter API Key (sk-or-v1-...)
            </label>
            <a
              href={OPENROUTER_API_KEYS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-blue-600 dark:text-blue-400 font-medium hover:underline flex items-center gap-1"
            >
              Get Free Key at openrouter.ai <Zap className="h-3 w-3" />
            </a>
          </div>

          <ApiKeyInput value={apiKey} onChange={setApiKey} disabled={busy} placeholder="sk-or-v1-..." />

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleSave}
              disabled={busy || !apiKey || !apiKey.trim().startsWith('sk-or-v1-')}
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
            <div className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
              status.kind === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60'
                : status.kind === 'error'
                  ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60'
                  : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900/60'
            }`}>
              {status.kind === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : status.kind === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <ShieldCheck className="h-4 w-4 shrink-0" />}
              <span>{status.message}</span>
            </div>
          )}

          <p className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5" />
            Your key is stored server-side only and never kept in your browser.
          </p>
        </div>

        {/* Model Selection */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Select Default LLM Model</label>
          <div className="space-y-2">
            {OPENROUTER_MODELS.map((model) => (
              <button
                key={model.id}
                type="button"
                onClick={() => onSelectModel(model.id)}
                className={`w-full p-3.5 rounded-2xl text-left border transition-all flex items-start gap-3 ${
                  selectedModel === model.id
                    ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/40 ring-2 ring-blue-500/20'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-900/60'
                }`}
              >
                <div className={`h-4 w-4 rounded-full border-2 mt-0.5 flex items-center justify-center ${
                  selectedModel === model.id ? 'border-blue-600 bg-blue-600' : 'border-slate-300 dark:border-slate-600'
                }`}>
                  {selectedModel === model.id && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                </div>
                <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{model.name}</p>
                    <Badge variant="secondary" className="text-[9px] dark:bg-slate-800 dark:text-slate-300">{model.provider}</Badge>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{model.description}</p>
                  <p className="text-[10px] text-blue-700 dark:text-blue-400 font-semibold mt-1">Recommended: {model.recommendedFor}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          <Button variant="outline" onClick={onClose} className="font-semibold text-xs h-10 px-5 dark:border-slate-700 dark:text-slate-300">
            Cancel
          </Button>
          <Button onClick={onClose} variant="ai" className="font-semibold text-xs h-10 px-6">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}