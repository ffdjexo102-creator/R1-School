// @vitest-environment jsdom

// ─── Presentation Agent: model picker persistence ─────────────────────────────
// The picker has one job beyond being visible: the choice must survive a reload
// and a new session, and a stale or hand-edited stored value must never be sent
// as a model id. These tests pin that behaviour.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { Segmented } from './editor-ui';
import { useAgentModel } from './useAgentModel';
import { AGENT_MODEL_IDS, AGENT_MODEL_OPTIONS, DEFAULT_AGENT_MODEL } from '@/lib/presentations/agent/model-choice';

const STORAGE_KEY = 'r1-presentation-agent-model';

function Harness() {
  const [model, select] = useAgentModel();
  return (
    <Segmented
      size="xs"
      ariaLabel="Agent model"
      value={model}
      onChange={select}
      options={AGENT_MODEL_OPTIONS.map((o) => ({ value: o.id, title: o.label, label: o.label }))}
    />
  );
}

describe('the model picker persists the chosen model', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    // Auto-cleanup is not registered (vitest runs with globals off), so unmount
    // explicitly — otherwise renders from earlier tests leak into later queries.
    cleanup();
    window.localStorage.clear();
  });

  it('offers exactly the three agent models, each selectable', () => {
    render(<Harness />);
    const group = screen.getByRole('radiogroup', { name: 'Agent model' });
    expect(group).toBeTruthy();
    for (const option of AGENT_MODEL_OPTIONS) {
      expect(screen.getByRole('radio', { name: option.label })).toBeTruthy();
    }
  });

  it('starts on the default model when nothing is stored', () => {
    render(<Harness />);
    expect(screen.getByRole('radio', { checked: true }).getAttribute('aria-label'))
      .toBe(AGENT_MODEL_OPTIONS.find((o) => o.id === DEFAULT_AGENT_MODEL)?.label);
  });

  it('remembers the chosen model after the panel is reopened', () => {
    const first = render(<Harness />);
    const target = AGENT_MODEL_IDS.find((id) => id !== DEFAULT_AGENT_MODEL)!;
    const option = AGENT_MODEL_OPTIONS.find((o) => o.id === target)!;
    act(() => {
      screen.getByRole('radio', { name: option.label }).click();
    });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(target);
    first.unmount();

    // A fresh mount is what a reload or a new session looks like.
    render(<Harness />);
    expect(screen.getByRole('radio', { checked: true }).getAttribute('aria-label')).toBe(option.label);
  });

  it('ignores a stale stored value instead of trusting it', () => {
    window.localStorage.setItem(STORAGE_KEY, 'gemini-1.5-flash');
    render(<Harness />);
    const checked = screen.getByRole('radio', { checked: true }).getAttribute('aria-label');
    expect(checked).toBe(AGENT_MODEL_OPTIONS.find((o) => o.id === DEFAULT_AGENT_MODEL)?.label);
    expect(checked).not.toMatch(/1\.5/);
  });
});
