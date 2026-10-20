// ─── Settings → AI & providers: the provider collection manager ────────────
//
// Users manage a COLLECTION of providers, not a single global one:
//   • Configured providers — one card per provider (Gemini first), each with
//     three editable model-ID slots, its own key controls and removal.
//   • Add provider — a preset picker + API key + three model IDs. Built-in
//     presets never ask for a base URL; the endpoint comes from the registry.
//   • Active provider and model — the server-side preference the runtime leads
//     with; every other configured model stays available as fallback.
//
// Adding a provider never touches Gemini: the onboarding key lives in its own
// store and is only read (and re-written) by the Gemini connection card.

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Cpu, KeyRound, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { R1Error, R1Loading, R1Note, R1Section } from '@/components/r1/R1';
import { R1Field } from '@/components/r1/R1Forms';
import { SettingsStatus } from '@/features/settings/SettingsStatus';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';
import { MODEL_SLOT_COUNT, hasDuplicateModelSlots, type ModelSlotRow } from '@/lib/ai/model-slots';
import {
  addProvider,
  editProvider,
  fetchProviderState,
  modelRowsForProvider,
  normalizeSlots,
  removeProvider,
  saveProviderSelection,
  syncModelSlots,
  type ProviderConnectionView,
  type ProviderDefinitionView,
  type ProviderState,
} from './provider-api';
import { defaultSlotValues, presetRank, providerBlurbKey } from './provider-presets';

interface ProviderCard {
  key: string;
  providerId: string;
  connection: ProviderConnectionView | null;
  onboarding: boolean;
}

interface SelectionOption {
  key: string;
  providerId: string;
  connectionId: string | null;
  modelId: string;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

// iOS zooms any text input under 16px on focus; the editorial 13px face is a
// desktop refinement, so phones get the native size instead.
const FIELD_TYPE = 'text-base md:text-[13px]';

export function ProviderManager({ geminiConnected }: { geminiConnected: boolean }) {
  const { t } = useI18n();

  const [state, setState] = useState<ProviderState | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [slotDrafts, setSlotDrafts] = useState<Record<string, string[]>>({});
  const [slotErrors, setSlotErrors] = useState<Record<string, string>>({});
  const [slotSaved, setSlotSaved] = useState<Record<string, boolean>>({});
  const [slotDirty, setSlotDirty] = useState<Record<string, boolean>>({});

  const [editKeyFor, setEditKeyFor] = useState<string | null>(null);
  const [editKeyValue, setEditKeyValue] = useState('');
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [addProviderId, setAddProviderId] = useState('');
  const [addKeyValue, setAddKeyValue] = useState('');
  const [addSlots, setAddSlots] = useState<string[]>(defaultSlotValues(''));

  const refresh = useCallback(async () => {
    const next = await fetchProviderState();
    setState(next);
    return next;
  }, []);

  useEffect(() => {
    let alive = true;
    refresh()
      .then((next) => {
        if (alive) setState(next);
      })
      .catch((err) => {
        if (alive) setError(errorMessage(err, t('settings.providerFailed')));
      });
    return () => {
      alive = false;
    };
  }, [refresh, t]);

  const cards: ProviderCard[] = useMemo(() => {
    if (!state) return [];
    const list: ProviderCard[] = [];
    const geminiConnection =
      state.connections.find((connection) => connection.providerId === 'gemini') ?? null;
    if (geminiConnection) {
      list.push({
        key: geminiConnection.id,
        providerId: 'gemini',
        connection: geminiConnection,
        onboarding: false,
      });
    } else if (
      geminiConnected ||
      modelRowsForProvider(state.models, 'gemini', null).length > 0
    ) {
      // The onboarding key is not a connection row: its card carries the
      // Gemini model slots and points at the connection card above for keys.
      list.push({ key: 'gemini-onboarding', providerId: 'gemini', connection: null, onboarding: true });
    }
    for (const connection of state.connections) {
      if (connection.providerId === 'gemini') continue;
      list.push({
        key: connection.id,
        providerId: connection.providerId,
        connection,
        onboarding: false,
      });
    }
    return list.sort((a, b) => presetRank(a.providerId) - presetRank(b.providerId));
  }, [state, geminiConnected]);

  const configuredProviderIds = useMemo(
    () => new Set(cards.map((card) => card.providerId)),
    [cards],
  );

  const addable: ProviderDefinitionView[] = useMemo(() => {
    if (!state) return [];
    return state.definitions
      .filter((definition) => definition.builtin && !configuredProviderIds.has(definition.id))
      .sort(
        (a, b) => presetRank(a.id) - presetRank(b.id) || a.name.localeCompare(b.name),
      );
  }, [state, configuredProviderIds]);

  const definitionFor = useCallback(
    (providerId: string): ProviderDefinitionView | null =>
      state?.definitions.find((definition) => definition.id === providerId) ?? null,
    [state],
  );

  const nameFor = useCallback(
    (providerId: string) => definitionFor(providerId)?.name ?? providerId,
    [definitionFor],
  );

  const savedSlotsFor = useCallback(
    (card: ProviderCard): string[] => {
      const rows = modelRowsForProvider(
        state?.models ?? [],
        card.providerId,
        card.connection?.id ?? null,
      );
      const base =
        rows.length > 0 ? rows.map((row) => row.modelId) : defaultSlotValues(card.providerId);
      return Array.from({ length: MODEL_SLOT_COUNT }, (_, index) => base[index] ?? '');
    },
    [state],
  );

  const slotsFor = useCallback(
    (card: ProviderCard): string[] => slotDrafts[card.key] ?? savedSlotsFor(card),
    [slotDrafts, savedSlotsFor],
  );

  const selectionOptions: SelectionOption[] = useMemo(() => {
    return cards.flatMap((card) => {
      const values = slotDrafts[card.key] ?? savedSlotsFor(card);
      return values
        .map((value, index) => ({
          key: `${card.key}-${index}`,
          providerId: card.providerId,
          connectionId: card.connection?.id ?? null,
          modelId: value,
        }))
        .filter((option) => option.modelId.length > 0);
    });
  }, [cards, slotDrafts, savedSlotsFor]);

  const preferences = state?.preferences ?? {
    activeComboId: null,
    defaultConnectionId: null,
    defaultModelId: null,
  };
  const automaticSelected = !preferences.defaultModelId;

  function isChosen(option: SelectionOption): boolean {
    if (!preferences.defaultModelId || preferences.defaultModelId !== option.modelId) return false;
    if (preferences.defaultConnectionId === null) return option.connectionId === null;
    return option.connectionId === preferences.defaultConnectionId;
  }

  const chosenKey = automaticSelected
    ? null
    : (selectionOptions.find(isChosen)?.key ??
      selectionOptions.find((option) => option.modelId === preferences.defaultModelId)?.key ??
      null);

  async function run(key: string, action: () => Promise<void>, fallback: string) {
    setBusyKey(key);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusyKey(null);
    }
  }

  async function reload() {
    try {
      await refresh();
    } catch (err) {
      setError(errorMessage(err, t('settings.providerFailed')));
    }
  }

  function updateSlot(card: ProviderCard, index: number, value: string) {
    const current = slotsFor(card).slice();
    current[index] = value;
    setSlotDrafts((prev) => ({ ...prev, [card.key]: current }));
    setSlotSaved((prev) => ({ ...prev, [card.key]: false }));
    setSlotDirty((prev) => ({ ...prev, [card.key]: true }));
    setSlotErrors((prev) => ({ ...prev, [card.key]: '' }));
  }

  async function saveSlots(card: ProviderCard) {
    const values = normalizeSlots(slotsFor(card));
    if (hasDuplicateModelSlots(values)) {
      setSlotErrors((prev) => ({ ...prev, [card.key]: t('settings.modelSlotDuplicate') }));
      return;
    }
    await run(
      card.key,
      async () => {
        const rows = modelRowsForProvider(
          state?.models ?? [],
          card.providerId,
          card.connection?.id ?? null,
        );
        await syncModelSlots({
          connectionId: card.connection?.id ?? null,
          providerId: card.providerId,
          rows,
          slots: values,
        });
        setSlotDrafts((prev) => ({ ...prev, [card.key]: values }));
        setSlotSaved((prev) => ({ ...prev, [card.key]: true }));
        setSlotDirty((prev) => ({ ...prev, [card.key]: false }));
        setSlotErrors((prev) => ({ ...prev, [card.key]: '' }));
        await refresh();
      },
      t('settings.providerFailed'),
    );
  }

  async function submitAdd(event: React.FormEvent) {
    event.preventDefault();
    const providerId = addProviderId.trim();
    if (!providerId) return;
    const key = addKeyValue.trim();
    if (!key) {
      setError(t('settings.apiKeyRequired'));
      return;
    }
    const values = normalizeSlots(addSlots);
    if (hasDuplicateModelSlots(values)) {
      setError(t('settings.modelSlotDuplicate'));
      return;
    }

    await run(
      'add',
      async () => {
        const connection = await addProvider({ providerId, apiKey: key });
        setAddKeyValue('');
        if (values.some(Boolean)) {
          await syncModelSlots({
            connectionId: connection.id,
            providerId: connection.providerId,
            rows: [],
            slots: values,
          });
        }
        setAddOpen(false);
        setAddProviderId('');
        setAddSlots(defaultSlotValues(''));
        setNotice(t('settings.providerAdded', { name: nameFor(connection.providerId) }));
        await refresh();
      },
      t('settings.providerFailed'),
    );
  }

  function startAdd() {
    const first = addable[0]?.id ?? '';
    setAddProviderId(first);
    setAddSlots(defaultSlotValues(first));
    setAddKeyValue('');
    setError('');
    setAddOpen(true);
  }

  async function submitEditKey(card: ProviderCard) {
    if (!card.connection) return;
    const key = editKeyValue.trim();
    if (!key) {
      setError(t('settings.apiKeyRequired'));
      return;
    }
    await run(
      card.key,
      async () => {
        await editProvider(card.connection?.id ?? '', { apiKey: key });
        setEditKeyValue('');
        setEditKeyFor(null);
        setNotice(t('settings.keySaved'));
        await refresh();
      },
      t('settings.providerFailed'),
    );
  }

  async function confirmRemove(card: ProviderCard) {
    if (!card.connection) return;
    await run(
      card.key,
      async () => {
        await removeProvider(card.connection?.id ?? '');
        setPendingRemove(null);
        if (preferences.defaultConnectionId === card.connection?.id) {
          await saveProviderSelection({ connectionId: null, modelId: null });
        }
        setNotice(t('settings.providerRemoved', { name: nameFor(card.providerId) }));
        await refresh();
      },
      t('settings.providerFailed'),
    );
  }

  async function choose(option: SelectionOption | null) {
    await run(
      'selection',
      async () => {
        await saveProviderSelection({
          connectionId: option?.connectionId ?? null,
          modelId: option?.modelId ?? null,
        });
        setNotice(t('settings.selectionSaved'));
        await refresh();
      },
      t('settings.providerFailed'),
    );
  }

  if (!state) {
    return error ? <R1Error message={error} onRetry={() => void reload()} /> : <R1Loading label={t('common.loading')} rows={3} />;
  }

  return (
    <>
      <R1Section label={t('settings.providersTitle')} hint={t('settings.providersHint')}>
        <div className="border-t-2 border-slate-900 pt-4 dark:border-slate-100" data-testid="provider-list">
          {error && <R1Error message={error} onRetry={() => void reload()} />}
          {notice && (
            <p role="status" className="mb-3 text-xs font-medium text-emerald-700 dark:text-emerald-400" data-testid="provider-notice">
              {notice}
            </p>
          )}

          {cards.length === 0 ? (
            <R1Note>{t('settings.noProviders')}</R1Note>
          ) : (
            <ol>
              {cards.map((card) => {
                const definition = definitionFor(card.providerId);
                const values = slotsFor(card);
                const rows: ModelSlotRow[] = modelRowsForProvider(
                  state.models,
                  card.providerId,
                  card.connection?.id ?? null,
                );
                const hasKey = card.onboarding || card.connection?.hasKey === true;
                const busy = busyKey === card.key;

                return (
                  <li
                    key={card.key}
                    data-testid={`provider-card-${card.providerId}`}
                    className="border-t border-slate-200 py-5 first:border-t-0 dark:border-slate-800"
                  >
                    <div className="flex flex-wrap items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400"
                      >
                        <Cpu className="h-4.5 w-4.5" strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                            {nameFor(card.providerId)}
                          </h4>
                          <span
                            data-testid={`provider-status-${card.providerId}`}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                              hasKey
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400'
                                : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
                            )}
                          >
                            {hasKey ? t('settings.providerConfigured') : t('settings.providerNeedsKey')}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          {t(providerBlurbKey(card.providerId))}
                        </p>
                        {definition?.notes && (
                          <p className="mt-1 text-[11px] leading-relaxed text-amber-700 dark:text-amber-400">
                            {definition.notes}
                          </p>
                        )}
                      </div>

                        {!card.onboarding && (
                          <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              data-testid={`provider-edit-${card.key}`}
                              onClick={() => {
                                setEditKeyFor(card.key);
                                setEditKeyValue('');
                                setPendingRemove(null);
                              }}
                              className="gap-1 text-xs font-semibold"
                            >
                              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('settings.editKey')}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              data-testid={`provider-remove-${card.key}`}
                              aria-pressed={pendingRemove === card.key}
                              onClick={() => {
                                if (pendingRemove === card.key) void confirmRemove(card);
                                else {
                                  setPendingRemove(card.key);
                                  setEditKeyFor(null);
                                }
                              }}
                              disabled={busy}
                              className={cn(
                                'gap-1 text-xs font-semibold',
                                pendingRemove === card.key && 'text-red-600 dark:text-red-400',
                              )}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {pendingRemove === card.key
                                ? t('settings.confirmRemove')
                                : t('settings.removeProvider')}
                            </Button>
                          </div>
                        )}
                      </div>

                    <div className="mt-4 space-y-3">
                      <div>
                        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {t('settings.modelIds')}
                        </span>
                        <R1Note className="mt-0.5">{t('settings.modelIdsHint')}</R1Note>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-3">
                        {values.map((value, index) => (
                          <R1Field
                            key={index}
                            label={t('settings.modelSlot', { n: index + 1 })}
                            htmlFor={`provider-${card.key}-model-${index}`}
                          >
                            <Input
                              id={`provider-${card.key}-model-${index}`}
                              data-testid={`provider-model-${card.key}-${index}`}
                              value={value}
                              spellCheck={false}
                              autoComplete="off"
                              placeholder={t('settings.modelSlotPlaceholder')}
                              onChange={(event) => updateSlot(card, index, event.target.value)}
                              className={FIELD_TYPE}
                            />
                          </R1Field>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <Button
                          type="button"
                          size="sm"
                          data-testid={`provider-save-models-${card.key}`}
                          disabled={busy}
                          onClick={() => void saveSlots(card)}
                          className="text-xs font-semibold"
                        >
                          {busy ? t('common.loading') : t('settings.saveModelIds')}
                        </Button>
                        <SettingsStatus
                          state={busy ? 'saving' : slotDirty[card.key] ? 'unsaved' : null}
                          data-testid={`provider-models-status-${card.key}`}
                        />
                        {slotSaved[card.key] && (
                          <span role="status" className="text-xs text-emerald-700 dark:text-emerald-400" data-testid={`provider-models-saved-${card.key}`}>
                            <Check className="me-1 inline h-3.5 w-3.5" aria-hidden="true" />
                            {t('settings.modelIdsSaved')}
                          </span>
                        )}
                        {slotErrors[card.key] && (
                          <span role="alert" data-testid={`provider-models-error-${card.key}`} className="text-xs text-red-600 dark:text-red-400">
                            {slotErrors[card.key]}
                          </span>
                        )}
                        <R1Note>
                          {rows.length === 0 ? t('settings.modelIdsUnsaved') : t('settings.modelIdsStored')}
                        </R1Note>
                      </div>
                    </div>

                    {editKeyFor === card.key && card.connection && (
                      <form
                        className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void submitEditKey(card);
                        }}
                      >
                        <div className="flex flex-wrap items-end gap-3">
                          <R1Field
                            label={t('settings.apiKey')}
                            htmlFor={`provider-${card.key}-key`}
                            hint={t('settings.apiKeyHint')}
                            className="min-w-0 flex-1"
                          >
                            <Input
                              id={`provider-${card.key}-key`}
                              data-testid={`provider-edit-key-${card.key}`}
                              type="password"
                              autoComplete="new-password"
                              value={editKeyValue}
                              onChange={(event) => setEditKeyValue(event.target.value)}
                              className={FIELD_TYPE}
                            />
                          </R1Field>
                          <Button
                            type="submit"
                            size="sm"
                            data-testid={`provider-save-key-${card.key}`}
                            disabled={busy}
                            className="text-xs font-semibold"
                          >
                            {t('settings.saveKey')}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditKeyFor(null);
                              setEditKeyValue('');
                            }}
                            className="text-xs font-semibold"
                          >
                            {t('common.cancel')}
                          </Button>
                        </div>
                      </form>
                    )}

                    {card.onboarding && <R1Note className="mt-3">{t('settings.geminiKeyNote')}</R1Note>}
                  </li>
                );
              })}
            </ol>
          )}

          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800" data-testid="provider-add">
            {!addOpen ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  size="sm"
                  data-testid="provider-add-open"
                  onClick={startAdd}
                  disabled={addable.length === 0}
                  className="gap-1 text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('settings.addProvider')}
                </Button>
                <R1Note>{t('settings.addProviderHint')}</R1Note>
              </div>
            ) : (
              <form onSubmit={submitAdd} className="space-y-4">
                <fieldset>
                  <legend className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('settings.chooseProvider')}
                  </legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {addable.map((definition) => (
                      <label
                        key={definition.id}
                        data-testid={`provider-add-option-${definition.id}`}
                        className={cn(
                          'flex cursor-pointer items-start gap-2 rounded-[6px] border p-3 text-start transition-colors',
                          addProviderId === definition.id
                            ? 'border-slate-900 bg-slate-900/[0.03] dark:border-slate-100 dark:bg-slate-100/[0.06]'
                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700',
                        )}
                      >
                        <input
                          type="radio"
                          name="settings-add-provider"
                          value={definition.id}
                          checked={addProviderId === definition.id}
                          onChange={() => {
                            setAddProviderId(definition.id);
                            setAddSlots(defaultSlotValues(definition.id));
                          }}
                          className="mt-0.5"
                        />
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                            {definition.name}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">
                            {t(providerBlurbKey(definition.id))}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="grid gap-3 sm:grid-cols-3">
                  <R1Field
                    label={t('settings.apiKey')}
                    htmlFor="provider-add-key"
                    hint={t('settings.apiKeyHint')}
                    required
                    className="sm:col-span-3"
                  >
                    <Input
                      id="provider-add-key"
                      data-testid="provider-add-key"
                      type="password"
                      autoComplete="new-password"
                      value={addKeyValue}
                      onChange={(event) => setAddKeyValue(event.target.value)}
                      className={FIELD_TYPE}
                    />
                  </R1Field>
                  {addSlots.map((value, index) => (
                    <R1Field
                      key={index}
                      label={t('settings.modelSlot', { n: index + 1 })}
                      htmlFor={`provider-add-model-${index}`}
                    >
                      <Input
                        id={`provider-add-model-${index}`}
                        data-testid={`provider-add-model-${index}`}
                        value={value}
                        spellCheck={false}
                        autoComplete="off"
                        placeholder={t('settings.modelSlotPlaceholder')}
                        onChange={(event) => {
                          const next = addSlots.slice();
                          next[index] = event.target.value;
                          setAddSlots(next);
                        }}
                        className={FIELD_TYPE}
                      />
                    </R1Field>
                  ))}
                </div>
                {!addSlots.some((value) => value.trim()) && (
                  <R1Note>{t('settings.addWithoutModels')}</R1Note>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    data-testid="provider-add-submit"
                    disabled={busyKey === 'add'}
                    className="text-xs font-semibold"
                  >
                    {busyKey === 'add' ? t('common.loading') : t('settings.addProvider')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-testid="provider-add-cancel"
                    onClick={() => {
                      setAddOpen(false);
                      setAddKeyValue('');
                      setError('');
                    }}
                    className="text-xs font-semibold"
                  >
                    {t('common.cancel')}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      </R1Section>

      <R1Section label={t('settings.activeProvider')} hint={t('settings.activeProviderHint')}>
        <div
          className="border-t-2 border-slate-900 pt-4 dark:border-slate-100"
          role="radiogroup"
          aria-label={t('settings.activeProvider')}
          data-testid="provider-selection"
        >
          <div className="space-y-2">
            <button
              type="button"
              role="radio"
              aria-checked={automaticSelected}
              data-testid="provider-choice-automatic"
              onClick={() => void choose(null)}
              className={cn(
                'flex w-full items-start gap-3 rounded-[6px] border p-3.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                automaticSelected
                  ? 'border-slate-900 bg-slate-900/[0.03] dark:border-slate-100 dark:bg-slate-100/[0.06]'
                  : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/40',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                  automaticSelected
                    ? 'border-[5px] border-slate-900 dark:border-slate-100'
                    : 'border-slate-300 dark:border-slate-600',
                )}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                  {t('settings.automatic')}
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {t('settings.automaticHint')}
                </span>
              </span>
            </button>

            {selectionOptions.map((option) => {
              const chosen = chosenKey === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  data-testid={`provider-choice-${option.providerId}-${selectionOptions.indexOf(option)}`}
                  onClick={() => void choose(option)}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-[6px] border p-3.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    chosen
                      ? 'border-slate-900 bg-slate-900/[0.03] dark:border-slate-100 dark:bg-slate-100/[0.06]'
                      : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/40',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                      chosen
                        ? 'border-[5px] border-slate-900 dark:border-slate-100'
                        : 'border-slate-300 dark:border-slate-600',
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                      {nameFor(option.providerId)}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {option.modelId}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {selectionOptions.length === 0 && (
            <R1Note className="mt-3">{t('settings.noSelectionOptions')}</R1Note>
          )}
        </div>
      </R1Section>
    </>
  );
}
