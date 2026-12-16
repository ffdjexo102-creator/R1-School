// @vitest-environment jsdom
//
// Settings → AI & providers: the provider collection manager.
//   1. Gemini comes from the first-time onboarding key — its card carries the
//      three default model IDs and offers no Remove/Edit-key controls (the
//      connection card above owns that key).
//   2. Adding a provider never asks for a base URL (built-ins bring their own
//      from the registry) and never disturbs another provider.
//   3. Model IDs are free text, three per provider, saved through the plan
//      that deletes removed rows before creating new ones.
//   4. The active provider/model is written as a server-side preference.
//   5. Keys are write-only: nothing typed is ever rendered back.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/provider';
import { ProviderManager } from './ProviderManager';

interface ServerConnection {
  id: string;
  providerId: string;
  label: string;
  baseUrl: string;
  protocol: string;
  auth: string;
  enabled: boolean;
  hasKey: boolean;
}

interface ServerModel {
  id: string;
  connectionId: string | null;
  providerId: string;
  modelId: string;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: number;
}

interface ServerState {
  definitions: any[];
  connections: ServerConnection[];
  models: ServerModel[];
  preferences: Record<string, string | null>;
}

interface RecordedRequest {
  method: string;
  url: string;
  body: any;
}

const GEMINI_DEFAULTS = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];

let server: ServerState;
let requests: RecordedRequest[];
let sequence = 0;

function builtin(id: string, name: string, baseUrl: string) {
  return {
    id,
    name,
    protocol: id === 'gemini' ? 'gemini' : 'openai-chat',
    auth: 'bearer',
    baseUrl,
    verified: true,
    builtin: true,
    capabilities: {
      chat: true,
      streaming: true,
      vision: false,
      pdfInput: false,
      listModels: false,
      jsonMode: false,
    },
    models: [],
  };
}

function connection(id: string, providerId: string, modelIds: string[]): ServerConnection[] {
  const conn: ServerConnection = {
    id,
    providerId,
    label: providerId,
    baseUrl: '',
    protocol: 'openai-chat',
    auth: 'bearer',
    enabled: true,
    hasKey: true,
  };
  const models: ServerModel[] = modelIds.map((modelId, index) => ({
    id: `${id}-model-${index}`,
    connectionId: id,
    providerId,
    modelId,
    enabled: true,
    isDefault: false,
    sortOrder: index,
  }));
  server.models.push(...models);
  return [conn];
}

function respond(status: number, body: unknown) {
  return { ok: status < 400, status, json: async () => body };
}

async function route(url: string, method: string, body: any) {
  requests.push({ url, method, body });

  if (url === '/api/ai/providers' && method === 'GET') {
    return respond(200, { providers: server.definitions, connections: server.connections });
  }
  if (url === '/api/ai/providers' && method === 'POST') {
    const created: ServerConnection = {
      id: `conn-${++sequence}`,
      providerId: String(body.providerId),
      label: String(body.providerId),
      baseUrl: '',
      protocol: 'openai-chat',
      auth: 'bearer',
      enabled: true,
      hasKey: true,
    };
    server.connections.push(created);
    return respond(201, { connection: created });
  }

  const providerMatch = url.match(/^\/api\/ai\/providers\/([^/]+)$/);
  if (providerMatch) {
    const id = decodeURIComponent(providerMatch[1]);
    const index = server.connections.findIndex((row) => row.id === id);
    if (index === -1) return respond(404, { error: 'Connection not found.' });
    if (method === 'DELETE') {
      server.connections.splice(index, 1);
      server.models = server.models.filter((row) => row.connectionId !== id);
      return respond(200, { deleted: true });
    }
    if (method === 'PATCH') {
      return respond(200, { connection: { ...server.connections[index], hasKey: true } });
    }
  }

  if (url === '/api/ai/models' && method === 'GET') {
    return respond(200, { models: server.models });
  }
  if (url === '/api/ai/models' && method === 'POST') {
    const created: ServerModel = {
      id: `model-${++sequence}`,
      connectionId: typeof body.connectionId === 'string' && body.connectionId ? body.connectionId : null,
      providerId: String(body.providerId),
      modelId: String(body.modelId),
      enabled: true,
      isDefault: false,
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : 0,
    };
    server.models.push(created);
    return respond(201, { model: created });
  }

  const modelMatch = url.match(/^\/api\/ai\/models\/([^/]+)$/);
  if (modelMatch) {
    const id = decodeURIComponent(modelMatch[1]);
    const index = server.models.findIndex((row) => row.id === id);
    if (index === -1) return respond(404, { error: 'Model not found.' });
    if (method === 'DELETE') {
      server.models.splice(index, 1);
      return respond(200, { deleted: true });
    }
    if (method === 'PATCH') {
      if (typeof body.sortOrder === 'number') server.models[index].sortOrder = body.sortOrder;
      if (typeof body.modelId === 'string') server.models[index].modelId = body.modelId;
      return respond(200, { model: server.models[index] });
    }
  }

  if (url === '/api/ai/preferences' && method === 'GET') {
    return respond(200, { preferences: server.preferences });
  }
  if (url === '/api/ai/preferences' && method === 'PUT') {
    server.preferences = {
      active_combo_id: body.activeComboId ?? null,
      default_connection_id: body.defaultConnectionId ?? null,
      default_model_id: body.defaultModelId ?? null,
    };
    return respond(200, { preferences: server.preferences });
  }

  throw new Error(`Unhandled request: ${method} ${url}`);
}

function renderManager(geminiConnected = true) {
  return render(
    <I18nProvider initialLocale="en">
      <ProviderManager geminiConnected={geminiConnected} />
    </I18nProvider>,
  );
}

async function waitUntilCard(providerId: string) {
  await waitFor(() => expect(screen.getByTestId(`provider-card-${providerId}`)).toBeTruthy());
}

function calls(method: string, url: string | RegExp) {
  return requests.filter(
    (request) =>
      request.method === method &&
      (typeof url === 'string' ? request.url === url : url.test(request.url)),
  );
}

beforeEach(() => {
  sequence = 0;
  requests = [];
  server = {
    definitions: [
      builtin('gemini', 'Google Gemini', 'https://generativelanguage.googleapis.com'),
      builtin('openrouter', 'OpenRouter', 'https://openrouter.ai/api/v1'),
      builtin('nvidia', 'NVIDIA NIM', 'https://integrate.api.nvidia.com/v1'),
      builtin('groq', 'Groq', 'https://api.groq.com/openai/v1'),
    ],
    connections: [],
    models: [],
    preferences: { active_combo_id: null, default_connection_id: null, default_model_id: null },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
      route(String(input), (init?.method ?? 'GET').toUpperCase(), init?.body ? JSON.parse(String(init.body)) : undefined),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Gemini from the first-time key', () => {
  it('shows the card with the three default model IDs and no controls that would touch the onboarding key', async () => {
    renderManager(true);
    await waitUntilCard('gemini');

    expect((screen.getByTestId('provider-model-gemini-onboarding-0') as HTMLInputElement).value).toBe(GEMINI_DEFAULTS[0]);
    expect(
      (screen.getByTestId('provider-model-gemini-onboarding-1') as HTMLInputElement).value,
    ).toBe(GEMINI_DEFAULTS[1]);
    expect(
      (screen.getByTestId('provider-model-gemini-onboarding-2') as HTMLInputElement).value,
    ).toBe(GEMINI_DEFAULTS[2]);

    expect(screen.queryByTestId('provider-remove-gemini-onboarding')).toBeNull();
    expect(screen.queryByTestId('provider-edit-gemini-onboarding')).toBeNull();
    expect(screen.getByText(/Gemini uses the connection card above/)).toBeTruthy();
    // No write happened just by looking at the card.
    expect(calls('POST', '/api/ai/models')).toHaveLength(0);
    expect(calls('DELETE', /\/api\/ai\/providers\//)).toHaveLength(0);
  });

  it('hides the card while the account has no Gemini key, leaving it addable', async () => {
    renderManager(false);
    await waitFor(() => expect(screen.getByTestId('provider-add-open')).toBeTruthy());

    expect(screen.queryByTestId('provider-card-gemini')).toBeNull();
    fireEvent.click(screen.getByTestId('provider-add-open'));
    expect(screen.getByTestId('provider-add-option-gemini')).toBeTruthy();
  });
});

describe('adding a provider', () => {
  it('offers only the providers that are not configured yet', async () => {
    server.connections = [...server.connections, ...connection('conn-or-1', 'openrouter', [])];
    renderManager(true);
    await waitUntilCard('gemini');
    await waitUntilCard('openrouter');

    fireEvent.click(screen.getByTestId('provider-add-open'));
    expect(screen.queryByTestId('provider-add-option-gemini')).toBeNull();
    expect(screen.queryByTestId('provider-add-option-openrouter')).toBeNull();
    expect(screen.getByTestId('provider-add-option-nvidia')).toBeTruthy();
    expect(screen.getByTestId('provider-add-option-groq')).toBeTruthy();
  });

  it('never asks for a base URL and sends none to the API', async () => {
    renderManager(true);
    await waitUntilCard('gemini');

    fireEvent.click(screen.getByTestId('provider-add-open'));
    fireEvent.click(screen.getByTestId('provider-add-option-openrouter'));

    expect(screen.queryByLabelText(/base url/i)).toBeNull();
    expect(screen.queryByPlaceholderText(/base url/i)).toBeNull();
    expect(screen.queryByTestId(/base-url/i)).toBeNull();

    fireEvent.change(screen.getByTestId('provider-add-key'), {
      target: { value: 'sk-or-v1-secret-key-1234567890' },
    });
    fireEvent.change(screen.getByTestId('provider-add-model-0'), {
      target: { value: 'meta-llama/llama-3.3-70b-instruct' },
    });
    fireEvent.click(screen.getByTestId('provider-add-submit'));

    await waitUntilCard('openrouter');
    const [post] = calls('POST', '/api/ai/providers');
    expect(post.body).toMatchObject({ providerId: 'openrouter', apiKey: 'sk-or-v1-secret-key-1234567890' });
    expect(post.body).not.toHaveProperty('baseUrl');
    expect(post.body).not.toHaveProperty('base_url');
  });

  it('adds a provider without removing or rewriting the ones already there', async () => {
    server.connections = [...server.connections, ...connection('conn-or-1', 'openrouter', ['llama-3.3-70b'])];
    renderManager(true);
    await waitUntilCard('gemini');
    await waitUntilCard('openrouter');

    fireEvent.click(screen.getByTestId('provider-add-open'));
    fireEvent.click(screen.getByTestId('provider-add-option-groq'));
    fireEvent.change(screen.getByTestId('provider-add-key'), { target: { value: 'gsk_test_key_1234567890' } });
    fireEvent.click(screen.getByTestId('provider-add-submit'));

    await waitUntilCard('groq');

    expect(calls('DELETE', /\/api\/ai\/providers\//)).toHaveLength(0);
    expect(screen.getByTestId('provider-card-gemini')).toBeTruthy();
    expect(screen.getByTestId('provider-card-openrouter')).toBeTruthy();
    expect(server.connections.map((row) => row.providerId).sort()).toEqual(['groq', 'openrouter']);
    expect(server.models.map((row) => row.modelId)).toEqual(['llama-3.3-70b']);
  });

  it('never renders the key it was given back into the DOM', async () => {
    const { container } = renderManager(true);
    await waitUntilCard('gemini');

    fireEvent.click(screen.getByTestId('provider-add-open'));
    fireEvent.change(screen.getByTestId('provider-add-key'), {
      target: { value: 'sk-or-v1-secret-key-1234567890' },
    });
    fireEvent.click(screen.getByTestId('provider-add-submit'));

    await waitUntilCard('openrouter');
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(0);
    expect(container.innerHTML).not.toContain('sk-or-v1-secret-key-1234567890');
    expect(JSON.stringify(requests.map((request) => request.url))).not.toContain(
      'sk-or-v1-secret-key-1234567890',
    );
  });
});

describe('model IDs', () => {
  it('saves three free-text IDs and deletes removed rows first', async () => {
    server.connections = [...server.connections, ...connection('conn-or-1', 'openrouter', ['old-model'])];
    renderManager(true);
    await waitUntilCard('openrouter');

    fireEvent.change(screen.getByTestId('provider-model-conn-or-1-0'), {
      target: { value: '  llama-3.3-70b  ' },
    });
    fireEvent.change(screen.getByTestId('provider-model-conn-or-1-1'), {
      target: { value: 'qwen/qwen3-32b' },
    });
    fireEvent.click(screen.getByTestId('provider-save-models-conn-or-1'));

    await waitFor(() => expect(screen.getByTestId('provider-models-saved-conn-or-1')).toBeTruthy());

    const deletes = calls('DELETE', /\/api\/ai\/models\//);
    const creates = calls('POST', '/api/ai/models');
    expect(deletes).toHaveLength(1);
    expect(creates.map((request) => request.body.modelId)).toEqual(['llama-3.3-70b', 'qwen/qwen3-32b']);
    // The removed row is gone before anything new is created.
    expect(requests.indexOf(deletes[0])).toBeLessThan(requests.indexOf(creates[0]));
    expect(server.models.map((row) => row.modelId)).toEqual(['llama-3.3-70b', 'qwen/qwen3-32b']);
    expect(
      (screen.getByTestId('provider-model-conn-or-1-0') as HTMLInputElement).value,
    ).toBe('llama-3.3-70b');
  });

  it('refuses to save two identical model IDs', async () => {
    renderManager(true);
    await waitUntilCard('gemini');

    fireEvent.change(screen.getByTestId('provider-model-gemini-onboarding-1'), {
      target: { value: GEMINI_DEFAULTS[0] },
    });
    fireEvent.click(screen.getByTestId('provider-save-models-gemini-onboarding'));

    expect(screen.getByTestId('provider-models-error-gemini-onboarding').textContent).toMatch(
      /must be different/i,
    );
    expect(calls('POST', '/api/ai/models')).toHaveLength(0);
    expect(calls('DELETE', /\/api\/ai\/models\//)).toHaveLength(0);
  });
});

describe('active provider and model', () => {
  it('writes the choice as a server-side preference and marks it checked', async () => {
    server.connections = [...server.connections, ...connection('conn-or-1', 'openrouter', ['llama-3.3-70b'])];
    renderManager(true);
    await waitUntilCard('openrouter');

    const choice = screen.getByTestId('provider-choice-openrouter-3');
    expect(choice.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(choice);

    await waitFor(() => expect(choice.getAttribute('aria-checked')).toBe('true'));
    const [put] = calls('PUT', '/api/ai/preferences');
    expect(put.body).toEqual({
      activeComboId: null,
      defaultConnectionId: 'conn-or-1',
      defaultModelId: 'llama-3.3-70b',
    });
    expect(screen.getByText('Active selection saved.')).toBeTruthy();
  });

  it('resets the selection to Automatic', async () => {
    server.connections = [...server.connections, ...connection('conn-or-1', 'openrouter', ['llama-3.3-70b'])];
    server.preferences = {
      active_combo_id: null,
      default_connection_id: 'conn-or-1',
      default_model_id: 'llama-3.3-70b',
    };
    renderManager(true);
    await waitUntilCard('openrouter');

    const automatic = screen.getByTestId('provider-choice-automatic');
    expect(automatic.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(automatic);

    await waitFor(() => expect(automatic.getAttribute('aria-checked')).toBe('true'));
    const [put] = calls('PUT', '/api/ai/preferences');
    expect(put.body).toEqual({
      activeComboId: null,
      defaultConnectionId: null,
      defaultModelId: null,
    });
  });

  it('offers the Gemini defaults even before they are saved as rows', async () => {
    renderManager(true);
    await waitUntilCard('gemini');

    expect(screen.getByTestId('provider-choice-gemini-0').textContent).toContain(GEMINI_DEFAULTS[0]);
    expect(screen.getByTestId('provider-choice-gemini-2').textContent).toContain(GEMINI_DEFAULTS[2]);
  });
});

describe('removing a provider', () => {
  it('takes two deliberate clicks and leaves the other providers standing', async () => {
    server.connections = [...server.connections, ...connection('conn-or-1', 'openrouter', ['llama-3.3-70b'])];
    server.preferences = {
      active_combo_id: null,
      default_connection_id: 'conn-or-1',
      default_model_id: 'llama-3.3-70b',
    };
    renderManager(true);
    await waitUntilCard('openrouter');

    const remove = screen.getByTestId('provider-remove-conn-or-1');
    fireEvent.click(remove);
    expect(calls('DELETE', '/api/ai/providers/conn-or-1')).toHaveLength(0);

    fireEvent.click(screen.getByTestId('provider-remove-conn-or-1'));
    await waitFor(() => expect(screen.queryByTestId('provider-card-openrouter')).toBeNull());

    expect(calls('DELETE', '/api/ai/providers/conn-or-1')).toHaveLength(1);
    // The active selection falls back to Automatic rather than pointing at a
    // connection that no longer exists.
    const preferences = calls('PUT', '/api/ai/preferences');
    expect(preferences[preferences.length - 1].body).toEqual({
      activeComboId: null,
      defaultConnectionId: null,
      defaultModelId: null,
    });
    expect(screen.getByTestId('provider-card-gemini')).toBeTruthy();
  });
});
