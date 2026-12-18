// ─── R1 University: settings — AI & providers ──────────────────────────────
//
//   • Gemini connection card — the first-time onboarding gate, unchanged:
//     live status via /api/ai/connect and the canonical key dialog
//     (GeminiSettingsModal). The key stays server-side only.
//   • ProviderManager — the provider collection: configured providers, add a
//     provider (built-in presets, no base URL), three free-text model IDs per
//     provider, and the active provider/model the runtime leads with.
//   • Default agent model — the shared ModelSelector bound to the account's
//     per-feature "presentation" preference (same store the Studio reads, so
//     Settings and the Presentation Studio can never disagree).
//
// What this deliberately does NOT do: admin provider configuration (that is
// the admin panel's job and must never appear in student settings) or any
// control that implies a working provider behind it.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Cpu, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GeminiSettingsModal } from '@/components/ai/GeminiSettingsModal';
import { R1Error, R1Loading, R1Note, R1Section } from '@/components/r1/R1';
import { R1Field } from '@/components/r1/R1Forms';
import { ProviderManager } from '@/features/settings/ProviderManager';
import { SettingsStatus } from '@/features/settings/SettingsStatus';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { useModelSelection } from '@/lib/ai/use-model-selection';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

export function AiProvidersSection() {
  const { t } = useI18n();
  const presentationModels = useModelSelection('presentation');
  const agentModel = presentationModels.state?.selection?.modelId ?? null;

  // The Gemini dialog's catalog picker writes the same per-feature preference
  // the shared selector shows (id → available option key).
  const selectAgentModel = useCallback(
    (modelId: string) => {
      const option = presentationModels.state?.options.find((o) => o.modelId === modelId);
      if (option) void presentationModels.select(option.key);
    },
    [presentationModels],
  );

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
        <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
          {checking ? (
            <R1Loading label={t('common.loading')} rows={2} />
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-element,8px)] border border-[var(--color-border)] text-[var(--color-text-secondary)]"
              >
                <Cpu className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-[var(--color-text-primary)]">
                  Gemini
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      connected ? 'bg-[var(--color-success)]' : 'bg-[var(--color-border-emphasized)]',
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

      {/* Phone-only orientation: on a narrow screen the three AI surfaces read
          as a flat list, so this numbered guide (hidden from desktop tabs and
          from screen readers' tab flow via md:hidden) explains the order:
          connect → configure providers → pick the default model. */}
      <section aria-labelledby="settings-ai-flow-label" className="md:hidden">
        <h3
          id="settings-ai-flow-label"
          className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]"
        >
          {t('settings.aiFlowLabel')}
        </h3>
        <ol className="mt-3 space-y-3 border-t border-[var(--color-border)] pt-3">
            {[
              { title: t('settings.aiFlow.connect.title'), body: t('settings.aiFlow.connect.body') },
              { title: t('settings.aiFlow.providers.title'), body: t('settings.aiFlow.providers.body') },
              { title: t('settings.aiFlow.default.title'), body: t('settings.aiFlow.default.body') },
            ].map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-emphasized)] text-[11px] font-semibold tabular-nums text-[var(--color-text-secondary)]"
                >
                  {i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-[var(--color-text-primary)]">
                    {step.title}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-[var(--color-text-secondary)]">
                    {step.body}
                  </span>
                </span>
              </li>
            ))}
          </ol>
      </section>

      <ProviderManager geminiConnected={connected} />

      <R1Section label={t('settings.defaultModel')} hint={t('settings.defaultModelHint')}>
        <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
          <R1Field label={t('settings.defaultModel')} htmlFor="settings-default-model">
            <ModelSelector
              id="settings-default-model"
              size="default"
              state={presentationModels.state}
              loading={presentationModels.loading}
              saving={presentationModels.saving}
              select={presentationModels.select}
              className="w-full max-w-[420px]"
            />
          </R1Field>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <SettingsStatus
              state={presentationModels.saving ? 'saving' : null}
              data-testid="settings-model-status"
            />
            {presentationModels.error && !presentationModels.saving && (
              <p className="text-xs font-medium text-[var(--color-text-error)]" role="alert">
                {presentationModels.error}
              </p>
            )}
          </div>
          <R1Note className="mt-3">{t('settings.defaultModelHint')}</R1Note>
        </div>
      </R1Section>

      {/* The canonical key-management dialog for the Gemini onboarding key.
          Its model picker writes the Presentation Agent preference shown above;
          the Gemini row inside ProviderManager hosts the editable model IDs. */}
      <GeminiSettingsModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        selectedModel={agentModel ?? ''}
        onSelectModel={selectAgentModel}
        onConnectionChanged={() => {
          void checkConnection();
        }}
      />
    </div>
  );
}
