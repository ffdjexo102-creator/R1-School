// ─── R1 University: settings — AI & providers (UI foundation) ───────────────
// The Settings-side foundation Agent 3 integrates the provider system into:
//
//   • Gemini connection card — live status + the canonical key-management
//     dialog (GeminiSettingsModal). Keys are handled server-side only.
//   • Default agent model — the persisted Presentation Agent default
//     (useAgentModel + AGENT_MODEL_OPTIONS). Real today, switchable in the
//     Studio at any time.
//   • `extraSlots` — the Agent 3 seam. Extra providers render here once a
//     caller supplies them as enabled slots with a manage handler. Until
//     then the section shows an honest "not ready" note and collects no keys.
//
// What this deliberately does NOT do: admin provider configuration (that is
// the admin panel's job and must never appear in student settings), backend
// plumbing, or fake controls that imply a working provider behind them.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Cpu, KeyRound, PlugZap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GeminiSettingsModal } from '@/components/ai/GeminiSettingsModal';
import { R1Error, R1Loading, R1Note, R1Section } from '@/components/r1/R1';
import { R1Field } from '@/components/r1/R1Forms';
import { useAgentModel } from '@/features/presentations/useAgentModel';
import { AGENT_MODEL_IDS, AGENT_MODEL_OPTIONS } from '@/lib/presentations/agent/model-choice';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

/**
 * Agent 3 integration seam: one future provider. An enabled slot with an
 * `onManage` handler renders as an actionable row; anything else renders
 * disabled with the honest "not ready" note and never collects input.
 */
export interface ProviderSlot {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  status?: 'connected' | 'disconnected';
  onManage?: () => void;
}

export function AiProvidersSection({ extraSlots = [] }: { extraSlots?: ProviderSlot[] }) {
  const { t } = useI18n();
  const [agentModel, selectAgentModel] = useAgentModel();

  const [checking, setChecking] = useState(true);
  const [connected, setConnected] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const checkConnection = useCallback(async () => {
    setChecking(true);
    setCheckError('');
    try {
      const res = await fetch('/api/ai/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ check: true }),
      });
      const data = await res.json().catch(() => ({}));
      setConnected(res.ok && data.connected === true);
    } catch {
      // Offline or unreachable: show "not connected" rather than an error wall.
      setConnected(false);
      setCheckError(t('error.network'));
    } finally {
      setChecking(false);
    }
  }, [t]);

  useEffect(() => {
    void checkConnection();
  }, [checkConnection]);

  return (
    <div className="space-y-10">
      <R1Section label={t('settings.aiConnection')} hint={t('settings.aiConnectionNote')}>
        <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          {checking ? (
            <R1Loading label={t('common.loading')} rows={2} />
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] border border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400"
              >
                <Cpu className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                  Gemini
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      connected ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600',
                    )}
                  />
                  {connected ? t('settings.aiConnected') : t('settings.aiNotConnected')}
                </span>
              </span>
              <Button
                type="button"
                variant={connected ? 'outline' : 'default'}
                size="sm"
                onClick={() => setModalOpen(true)}
                data-testid="settings-ai-manage"
                className="gap-1.5 text-xs font-semibold"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                {connected ? t('settings.aiManage') : t('settings.aiConnect')}
              </Button>
            </div>
          )}
          {checkError && <R1Error message={checkError} onRetry={() => void checkConnection()} />}
          <R1Note className="mt-3">{t('settings.aiConnectionNote')}</R1Note>
        </div>
      </R1Section>

      <R1Section label={t('settings.defaultModel')} hint={t('settings.defaultModelHint')}>
        <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          <R1Field label={t('settings.defaultModel')} htmlFor="settings-default-model">
            <div
              id="settings-default-model"
              className="space-y-2"
              role="radiogroup"
              aria-label={t('settings.defaultModel')}
            >
              {AGENT_MODEL_OPTIONS.map((option) => {
                const selected = agentModel === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => selectAgentModel(option.id)}
                    data-testid={`settings-model-${option.id}`}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-[6px] border p-3.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'border-slate-900 bg-slate-900/[0.03] dark:border-slate-100 dark:bg-slate-100/[0.06]'
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/40',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                        selected ? 'border-[5px] border-slate-900 dark:border-slate-100' : 'border-slate-300 dark:border-slate-600',
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                        {option.label}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {option.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </R1Field>
          <R1Note className="mt-3">{t('settings.defaultModelHint')}</R1Note>
        </div>
      </R1Section>

      <R1Section label={t('settings.moreProviders')}>
        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          {extraSlots.length === 0 ? (
            <R1Note>{t('settings.moreProvidersNote')}</R1Note>
          ) : (
            <ol className="mt-1">
              {extraSlots.map((slot) => {
                const actionable = slot.enabled && slot.onManage;
                return (
                  <li key={slot.id} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-4 py-3.5">
                      <span
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-slate-200 text-slate-400 dark:border-slate-700"
                      >
                        <PlugZap className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                          {slot.name}
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-500">{slot.description}</span>
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!actionable}
                        onClick={slot.onManage}
                        className="text-xs font-semibold"
                      >
                        {slot.status === 'connected' ? t('settings.aiConnected') : t('settings.aiNotConnected')}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </R1Section>

      {/* The canonical key-management dialog. Its model picker reads the same
          persisted agent default above; Agent 3's provider system will own a
          true global default later, at which point this wiring moves to it. */}
      <GeminiSettingsModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        selectedModel={AGENT_MODEL_IDS.includes(agentModel) ? agentModel : AGENT_MODEL_OPTIONS[0].id}
        onSelectModel={selectAgentModel}
        onConnectionChanged={() => {
          void checkConnection();
        }}
      />
    </div>
  );
}
