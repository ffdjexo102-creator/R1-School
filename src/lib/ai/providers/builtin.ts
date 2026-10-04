import { createGeminiClient } from './protocol-gemini';
import { createOpenAiClient } from './protocol-openai';
import { registerProvider } from './registry';
import type { ModelDefinition, ProviderDefinition } from './types';

export const BUILTIN_PROVIDER_IDS = [
  'gemini',
  'openrouter',
  'token-router',
  'nvidia',
  'groq',
  'opencode',
  'vercel',
  'cline',
] as const;

export type BuiltinProviderId = (typeof BUILTIN_PROVIDER_IDS)[number];

const GEMINI_BUILTIN_MODELS: ModelDefinition[] = [
  { id: 'gemini-3.5-flash-lite', providerId: 'gemini', displayName: 'R1 Gemini Flash Lite', source: 'builtin' },
  { id: 'gemini-3.1-flash-lite', providerId: 'gemini', displayName: 'R1 Gemini 3.1 Flash Lite', source: 'builtin' },
  { id: 'gemini-3.1-pro', providerId: 'gemini', displayName: 'R1 Gemini 3.1 Pro', source: 'builtin' },
  { id: 'gemini-3.7-flash', providerId: 'gemini', displayName: 'R1 Gemini 3.7 Flash', source: 'builtin' },
];

export const BUILTIN_PROVIDER_DEFINITIONS: ProviderDefinition[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    protocol: 'gemini',
    auth: 'x-goog-api-key',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    verified: true,
    docs: 'https://ai.google.dev/gemini-api/docs',
    builtin: true,
    capabilities: { chat: true, streaming: true, vision: true, pdfInput: true, listModels: true, jsonMode: false },
    builtinModels: GEMINI_BUILTIN_MODELS,
    keyEnvVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    notes: 'Primary R1 provider. Keys resolve through the existing Gemini connection flow.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    protocol: 'openai-chat',
    auth: 'bearer',
    baseUrl: 'https://openrouter.ai/api/v1',
    verified: true,
    docs: 'https://openrouter.ai/docs',
    builtin: true,
    capabilities: { chat: true, streaming: true, vision: true, pdfInput: true, listModels: true, jsonMode: false },
    builtinModels: [],
    notes: 'OpenAI-compatible gateway to many models with one key.',
  },
  {
    id: 'token-router',
    name: 'Token Router',
    protocol: 'openai-chat',
    auth: 'bearer',
    baseUrl: 'https://beta.token-router.org/v1',
    verified: false,
    builtin: true,
    capabilities: { chat: true, streaming: true, vision: false, pdfInput: false, listModels: false, jsonMode: false },
    builtinModels: [],
    notes:
      'Base URL is unverified. Confirm the endpoint in the provider dashboard before saving the connection.',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    protocol: 'openai-chat',
    auth: 'bearer',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    verified: true,
    docs: 'https://docs.api.nvidia.com/nim/reference',
    builtin: true,
    capabilities: { chat: true, streaming: true, vision: false, pdfInput: false, listModels: true, jsonMode: false },
    builtinModels: [],
  },
  {
    id: 'groq',
    name: 'Groq',
    protocol: 'openai-chat',
    auth: 'bearer',
    baseUrl: 'https://api.groq.com/openai/v1',
    verified: true,
    docs: 'https://console.groq.com/docs',
    builtin: true,
    capabilities: { chat: true, streaming: true, vision: true, pdfInput: false, listModels: true, jsonMode: false },
    builtinModels: [],
  },
  {
    id: 'opencode',
    name: 'OpenCode Zen',
    protocol: 'openai-chat',
    auth: 'bearer',
    baseUrl: 'https://opencode.ai/zen/v1',
    verified: true,
    docs: 'https://opencode.ai/docs',
    builtin: true,
    capabilities: { chat: true, streaming: true, vision: false, pdfInput: false, listModels: true, jsonMode: false },
    builtinModels: [],
    keyEnvVars: ['OPENCODE_ZEN_API_KEY'],
    notes: 'Uses the same OpenCode Zen credentials already configured for other R1 features.',
  },
  {
    id: 'vercel',
    name: 'Vercel AI Gateway',
    protocol: 'openai-chat',
    auth: 'bearer',
    baseUrl: 'https://ai-gateway.vercel.sh/v1',
    verified: true,
    docs: 'https://vercel.com/docs/ai-gateway',
    builtin: true,
    capabilities: { chat: true, streaming: true, vision: true, pdfInput: true, listModels: true, jsonMode: false },
    builtinModels: [],
  },
  {
    id: 'cline',
    name: 'Cline',
    protocol: 'openai-chat',
    auth: 'bearer',
    baseUrl: 'https://api.cline.bot/api/v1',
    verified: true,
    docs: 'https://docs.cline.bot',
    builtin: true,
    capabilities: { chat: true, streaming: true, vision: false, pdfInput: false, listModels: true, jsonMode: false },
    builtinModels: [],
  },
];

let registered = false;

export function registerBuiltinProviders(): void {
  if (registered) return;
  for (const definition of BUILTIN_PROVIDER_DEFINITIONS) {
    registerProvider(definition, (def) =>
      def.protocol === 'gemini' ? createGeminiClient(def) : createOpenAiClient(def),
    );
  }
  registered = true;
}
