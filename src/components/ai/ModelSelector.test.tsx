// @vitest-environment jsdom
// The ONE shared model picker — both modes and every rendering rule:
// loading skeleton, configure link, single-option static label, multi-option
// select, and the defensive path for a malformed state.

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/provider';
import { ModelSelector, type ModelSelectorExternalOption } from './ModelSelector';
import { optionKey, type ModelSelectionOption, type ModelSelectionState } from '@/lib/ai/model-selection';

function option(modelId: string, providerLabel = 'Gemini'): ModelSelectionOption {
  return {
    key: optionKey('gemini', null, modelId),
    modelId,
    providerId: 'gemini',
    providerLabel,
    connectionId: null,
    source: 'gemini',
  };
}

function state(options: ModelSelectionOption[], selectionModelId?: string): ModelSelectionState {
  const selected = selectionModelId
    ? options.find((o) => o.modelId === selectionModelId) ?? null
    : options[0] ?? null;
  return {
    feature: 'tutor',
    configured: options.length > 0,
    options,
    selection: selected
      ? {
          modelId: selected.modelId,
          optionKey: selected.key,
          providerId: selected.providerId,
          providerLabel: selected.providerLabel,
          source: 'default',
        }
      : null,
    featureSelected: false,
  };
}

function renderSelector(ui: React.ReactElement) {
  return render(<I18nProvider initialLocale="en">{ui}</I18nProvider>);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('bound mode', () => {
  it('shows a loading skeleton only before the first state arrives', () => {
    renderSelector(<ModelSelector state={null} loading select={() => {}} />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByTestId('model-selector-empty')).toBeNull();
  });

  it('links to Settings > AI when nothing is configured', () => {
    renderSelector(<ModelSelector state={null} select={() => {}} />);
    const link = screen.getByTestId('model-selector-empty');
    expect(link.getAttribute('href')).toBe('/settings#ai');
    expect(link.textContent).toBe('Connect a provider');
  });

  it('degrades to the configure link for a malformed state instead of crashing', () => {
    renderSelector(<ModelSelector state={{ feature: 'tutor' } as unknown as ModelSelectionState} select={() => {}} />);
    expect(screen.getByTestId('model-selector-empty')).toBeTruthy();
  });

  it('renders a static label for exactly one option (no fake affordance)', () => {
    renderSelector(<ModelSelector state={state([option('gemini-3.7-flash')])} select={() => {}} />);
    const label = screen.getByTestId('model-selector-static');
    // "Gemini" is already part of the model id → no provider prefix.
    expect(label.textContent).toBe('gemini-3.7-flash');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('offers every available option and reports the picked key', async () => {
    const select = vi.fn();
    renderSelector(
      <ModelSelector state={state([option('m-one'), option('m-two'), option('m-three')], 'm-one')} select={select} />,
    );
    const combobox = screen.getByRole('combobox', { name: 'AI model' });
    expect((combobox as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(combobox);
    expect(await screen.findAllByRole('option')).toHaveLength(3);

    const target = await screen.findByRole('option', { name: /m-two/ });
    fireEvent.click(target);
    expect(select).toHaveBeenCalledWith(optionKey('gemini', null, 'm-two'));
  });

  it('locks the control while a save is in flight', () => {
    renderSelector(
      <ModelSelector state={state([option('m-one'), option('m-two')])} saving select={() => {}} />,
    );
    const combobox = screen.getByRole('combobox') as HTMLButtonElement;
    expect(combobox.disabled).toBe(true);
  });

  it('honours a custom aria-label and id', () => {
    renderSelector(
      <ModelSelector
        state={state([option('m-one'), option('m-two')])}
        select={() => {}}
        id="settings-default-model"
        aria-label="Default model"
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Default model' })).toBeTruthy();
    expect(document.getElementById('settings-default-model')).toBeTruthy();
  });
});

describe('external mode (closed catalog)', () => {
  const options: ModelSelectorExternalOption[] = [
    { key: 'zen-fast', label: 'Zen Fast' },
    { key: 'zen-max', label: 'Zen Max' },
  ];

  it('shows the empty note when the catalog is empty', () => {
    renderSelector(<ModelSelector options={[]} value={null} onChange={() => {}} />);
    expect(screen.getByText('No AI model connected')).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('shows a static label for a single option', () => {
    renderSelector(<ModelSelector options={[options[0]]} value="zen-fast" onChange={() => {}} />);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByTitle('Zen Fast')).toBeTruthy();
  });

  it('offers the closed catalog and reports the picked key without persisting', async () => {
    const onChange = vi.fn();
    renderSelector(<ModelSelector options={options} value="zen-fast" onChange={onChange} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'AI model' }));
    fireEvent.click(await screen.findByRole('option', { name: /Zen Max/ }));
    expect(onChange).toHaveBeenCalledWith('zen-max');
  });
});
