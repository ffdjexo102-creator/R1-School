// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { VersionHistory } from './VersionHistory';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { StudioContext } from './Studio';
import { createPresentation } from '@/lib/presentations/schema';

const PID = 'p-1';
const restored = createPresentation('Restored deck');
let calls: string[] = [];

function Probe() {
  const { doc, canUndo, undo } = usePresentationStore();
  return <div data-testid="probe" data-title={doc.title} data-canundo={String(canUndo)}><button onClick={undo}>probe-undo</button></div>;
}

beforeEach(() => {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url} ${typeof init?.body === 'string' ? init.body : ''}`);
      if (String(url).endsWith('/restore')) {
        return new Response(JSON.stringify({ document: restored, restored: { fromVersion: 2 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (init?.method === 'DELETE') return new Response(JSON.stringify({ ok: true }), { status: 200 });
      if (init?.method === 'PATCH') {
        return new Response(JSON.stringify({ version: { id: 'v1', version: 2, label: 'Final outline', created_at: new Date().toISOString() } }), { status: 200 });
      }
    return new Response(JSON.stringify({ versions: [{ id: 'v1', version: 2, label: 'Outline', created_at: new Date('2026-01-01T10:00:00Z').toISOString() }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function renderPanel() {
  return render(
    <PresentationStoreProvider initial={createPresentation('Live deck')}>
      <StudioContext.Provider value={{ presentationId: PID, formatVersion: 1, cropId: null, setCropId: () => {}, uploadFor: async () => null }}>
        <Probe />
        <VersionHistory />
      </StudioContext.Provider>
    </PresentationStoreProvider>,
  );
}

describe('VersionHistory panel', () => {
  it('lists stored checkpoints', async () => {
    renderPanel();
    await waitFor(() => expect(screen.getByText(/v2/)).toBeTruthy());
    expect(screen.getByText('Outline')).toBeTruthy();
    expect(calls.some((c) => c.includes(`/api/presentations/${PID}/versions`))).toBe(true);
  });

  it('shows the open document format version', async () => {
    renderPanel();
    await waitFor(() => expect(screen.getByTestId('format-version').textContent).toBe('format v1'));
  });

  it('restores a version as exactly one undo step', async () => {
    renderPanel();
    await waitFor(() => screen.getByRole('button', { name: 'Restore' }));
    expect(screen.getByTestId('probe').dataset.canundo).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(screen.getByTestId('probe').dataset.title).toBe('Restored deck'));
    expect(screen.getByTestId('probe').dataset.canundo).toBe('true');
    expect(calls.filter((c) => c.startsWith('POST') && c.includes('/restore'))).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'probe-undo' }));
    await waitFor(() => expect(screen.getByTestId('probe').dataset.title).toBe('Live deck'));
  });

  it('renames and deletes checkpoints (M9)', async () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('Final outline');
    renderPanel();
    await waitFor(() => screen.getByRole('button', { name: /Rename checkpoint/ }));
    fireEvent.click(screen.getByRole('button', { name: /Rename checkpoint 2/ }));
    await waitFor(() => expect(calls.some((c) => c.startsWith('PATCH'))).toBe(true));
    expect(calls.some((c) => c.includes('Final outline'))).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Delete checkpoint 2/ }));
    // Deletion is now confirmed in-app, never through window.confirm.
    const confirmBtn = await screen.findByRole('button', { name: 'Delete' });
    fireEvent.click(confirmBtn);
    await waitFor(() => expect(calls.some((c) => c.startsWith('DELETE'))).toBe(true));
    expect(screen.getByTestId('probe').dataset.title).toBe('Live deck');
    promptSpy.mockRestore();
  });

  it('surfaces server errors without changing the document', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).endsWith('/restore')) return new Response(JSON.stringify({ error: 'Version not found.' }), { status: 404 });
      return new Response(JSON.stringify({ versions: [{ id: 'v1', version: 2, label: 'Outline', created_at: new Date().toISOString() }] }), { status: 200 });
    }));
    renderPanel();
    await waitFor(() => screen.getByRole('button', { name: 'Restore' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Version not found.'));
    expect(screen.getByTestId('probe').dataset.title).toBe('Live deck');
  });
});
