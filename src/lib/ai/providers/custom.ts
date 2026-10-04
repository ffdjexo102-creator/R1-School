import { ProviderError } from './errors';
import { createGeminiClient } from './protocol-gemini';
import { createOpenAiClient } from './protocol-openai';
import type {
  AuthScheme,
  ProviderClient,
  ProviderDefinition,
  ProviderProtocol,
} from './types';

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const MAX_LABEL_LENGTH = 60;

export interface CustomProviderInput {
  label: string;
  baseUrl: string;
  protocol?: string;
  auth?: string;
  apiKey?: string;
}

function invalid(message: string): ProviderError {
  return new ProviderError(message, { category: 'invalid_request' });
}

function normalizeBaseUrl(raw: string): string {
  const value = (raw || '').trim();
  if (!value) throw invalid('Provider base URL is required.');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid('Provider base URL must be a valid URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw invalid('Provider base URL must use http or https.');
  }
  if (url.protocol === 'http:') {
    throw invalid('Provider base URL must use https.');
  }
  if (url.search || url.hash) {
    throw invalid('Provider base URL must not include query parameters or fragments.');
  }
  return value.replace(/\/+$/, '');
}

function normalizeProtocol(raw: string | undefined): ProviderProtocol {
  const value = (raw || 'openai-chat').trim().toLowerCase();
  if (value === 'openai-chat' || value === 'openai') return 'openai-chat';
  if (value === 'gemini' || value === 'google') return 'gemini';
  throw invalid('Protocol must be "openai-chat" or "gemini".');
}

function normalizeAuth(raw: string | undefined, protocol: ProviderProtocol): AuthScheme {
  const value = (raw || '').trim().toLowerCase();
  if (!value) return protocol === 'gemini' ? 'x-goog-api-key' : 'bearer';
  if (value === 'bearer' || value === 'x-goog-api-key' || value === 'none') return value;
  throw invalid('Auth scheme must be "bearer", "x-goog-api-key", or "none".');
}

export function customProviderId(label: string): string {
  const slug = (label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const padded = slug.length >= 3 ? slug : `${slug || 'custom'}-provider`;
  if (!ID_PATTERN.test(padded)) throw invalid('Provider label must contain letters or numbers.');
  return `custom-${padded}`.slice(0, 40);
}

export function validateCustomProviderInput(
  input: CustomProviderInput,
): { definition: ProviderDefinition; apiKey: string | null } {
  const label = (input.label || '').trim();
  if (label.length < 2 || label.length > MAX_LABEL_LENGTH) {
    throw invalid(`Provider label must be 2-${MAX_LABEL_LENGTH} characters.`);
  }
  const protocol = normalizeProtocol(input.protocol);
  const auth = normalizeAuth(input.auth, protocol);
  const baseUrl = normalizeBaseUrl(input.baseUrl);
  const apiKey = (input.apiKey || '').trim();

  const id = customProviderId(label);
  const definition: ProviderDefinition = {
    id,
    name: label,
    protocol,
    auth,
    baseUrl,
    verified: false,
    builtin: false,
    capabilities: {
      chat: true,
      streaming: true,
      vision: protocol === 'openai-chat',
      pdfInput: false,
      listModels: protocol === 'openai-chat',
      jsonMode: false,
    },
    builtinModels: [],
    notes: 'Custom provider. Endpoint and capabilities are user-asserted and unverified.',
  };
  return { definition, apiKey: apiKey.length > 0 ? apiKey : null };
}

export function createCustomProviderClient(definition: ProviderDefinition): ProviderClient {
  if (definition.protocol === 'gemini') return createGeminiClient(definition);
  return createOpenAiClient(definition);
}
