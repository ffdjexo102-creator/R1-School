export type ProviderProtocol = 'gemini' | 'openai-chat';

export type AuthScheme = 'bearer' | 'x-goog-api-key' | 'none';

export type ProviderErrorCategory =
  | 'authentication_error'
  | 'invalid_model'
  | 'rate_limited'
  | 'timeout'
  | 'provider_unavailable'
  | 'invalid_request'
  | 'content_policy'
  | 'server_error'
  | 'network_error'
  | 'cancelled'
  | 'unknown';

export interface ProviderCapability {
  chat: boolean;
  streaming: boolean;
  vision: boolean;
  pdfInput: boolean;
  listModels: boolean;
  jsonMode: boolean;
}

export interface ProviderDefinition {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  auth: AuthScheme;
  baseUrl: string;
  verified: boolean;
  docs?: string;
  builtin: boolean;
  capabilities: ProviderCapability;
  builtinModels: ModelDefinition[];
  keyEnvVars?: string[];
  notes?: string;
  apiKeyRequired?: boolean;
  consoleUrl?: string;
  keyHint?: string;
}

export interface ModelDefinition {
  id: string;
  providerId: string;
  displayName: string;
  contextWindow?: number;
  vision?: boolean;
  reasoning?: boolean;
  source: 'builtin' | 'remote' | 'user';
}

export interface ProviderConnectionSummary {
  id: string;
  providerId: string;
  providerName: string;
  label: string;
  baseUrl: string;
  protocol: ProviderProtocol;
  enabled: boolean;
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  builtIn: boolean;
  virtual?: boolean;
  source?: 'connection' | 'onboarding-key';
  createdAt?: string;
  updatedAt?: string;
}

export interface ResolvedConnection {
  id: string;
  providerId: string;
  label: string;
  baseUrl: string;
  protocol: ProviderProtocol;
  apiKey: string;
}

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; dataUrl: string }
  | { type: 'pdf'; dataUrl: string };

export interface CompletionMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ContentPart[];
}

export interface CompletionRequest {
  model: string;
  messages: CompletionMessage[];
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  thinkingBudget?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface CompletionResult {
  text: string;
  model: string;
  providerId: string;
  tokensUsed?: number;
  finishReason?: string;
}

export interface ProviderCallOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface ConnectionTestResult {
  ok: boolean;
  providerId: string;
  latencyMs: number;
  message: string;
  category?: ProviderErrorCategory;
  modelsAvailable?: number;
  modelTested?: string;
}

export interface ModelTestResult {
  ok: boolean;
  providerId: string;
  modelId: string;
  latencyMs: number;
  message: string;
  category?: ProviderErrorCategory;
}

export interface ProviderClient {
  readonly definition: ProviderDefinition;
  testConnection(
    connection: ResolvedConnection,
    options?: ProviderCallOptions & { modelId?: string },
  ): Promise<ConnectionTestResult>;
  listModels(
    connection: ResolvedConnection,
    options?: ProviderCallOptions,
  ): Promise<ModelDefinition[]>;
  generate(
    connection: ResolvedConnection,
    request: CompletionRequest,
  ): Promise<CompletionResult>;
  stream(
    connection: ResolvedConnection,
    request: CompletionRequest,
    onChunk: (text: string) => void,
  ): Promise<CompletionResult>;
}
