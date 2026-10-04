# AI Provider Layer (Agent 3)

Extensible provider/model infrastructure: a provider registry, protocol
clients, per-user configuration, and a bounded fallback ("combo") engine with
observability and a strict key-security model. Added without changing any
existing AI behaviour until a learner explicitly configures a provider.

## Components

| File | Role |
| --- | --- |
| `src/lib/ai/providers/types.ts` | Core types: `ProviderDefinition`, `ProviderCapability`, `ResolvedConnection`, `CompletionRequest/Result`, `ContentPart` |
| `src/lib/ai/providers/errors.ts` | `ProviderError` + `classifyHttpStatus` + fallback policy |
| `src/lib/ai/providers/registry.ts` | Map-based registry: definitions, factories, cached clients |
| `src/lib/ai/providers/protocol-gemini.ts` | Gemini `v1beta` client (`:generateContent`, `:streamGenerateContent?alt=sse`) |
| `src/lib/ai/providers/protocol-openai.ts` | OpenAI-compatible chat client (Bearer auth, SSE) |
| `src/lib/ai/providers/builtin.ts` | The 8 built-in provider definitions |
| `src/lib/ai/providers/custom.ts` | User-defined (BYO endpoint) providers |
| `src/lib/ai/combo.ts` | Bounded fallback engine (attempt records, deadline, streaming guard) |
| `src/lib/ai/runtime.ts` | Candidate resolution + `runCompletion` / `executeWithCandidates` |
| `src/lib/ai/store.ts` | Server-only CRUD over the config tables + key RPCs |
| `supabase/migrations/20261004000002_ai_provider_settings.sql` | Schema, RLS, revokes, SECURITY DEFINER RPCs |

## Built-in providers

| ID | Protocol | Base URL | Verified | Notes |
| --- | --- | --- | --- | --- |
| `gemini` | gemini | `https://generativelanguage.googleapis.com/v1beta` | yes | Primary R1 provider; keys resolve through the existing Gemini flow |
| `openrouter` | openai-chat | `https://openrouter.ai/api/v1` | yes | Multi-model gateway, one key |
| `token-router` | openai-chat | `https://beta.token-router.org/v1` | **no** | Endpoint unverified — confirm it in the provider dashboard before saving |
| `nvidia` | openai-chat | `https://integrate.api.nvidia.com/v1` | yes | |
| `groq` | openai-chat | `https://api.groq.com/openai/v1` | yes | |
| `opencode` | openai-chat | `https://opencode.ai/zen/v1` | yes | Reuses the OpenCode Zen credentials already configured for R1 |
| `vercel` | openai-chat | `https://ai-gateway.vercel.sh/v1` | yes | |
| `cline` | openai-chat | `https://api.cline.bot/api/v1` | yes | |

All capability flags are honest booleans: `{chat, streaming, vision,
pdfInput, listModels, jsonMode}`. `jsonMode` is `false` everywhere — no
client in this codebase sends `response_format` / `responseMimeType` yet.

### PDF / image input

`pdfInput` decides how a `ContentPart` of type `pdf` reaches the provider:

- `true` (Gemini, OpenRouter, Vercel): the OpenAI-chat clients forward
  `{type: 'file', file: {filename: 'attachment.pdf', file_data: dataUrl}}`.
  Gemini sends `inlineData` with `application/pdf`.
- `false` (everything else): the part is replaced with an explanatory text
  marker so the model still knows an attachment existed.

Custom (BYO) providers default to `pdfInput: false`.

## Combo / fallback policy

Resolution order per request (bounded to **5 attempts / 120 s deadline**):

1. Active combo items (position order)
2. Default model (`user_ai_preferences.default_model_id`)
3. Saved user models (up to 4, sort order)
4. Legacy Gemini chain (`resolveAiKey` + admin registry model + `getGeminiModel()` + `FALLBACK_GEMINI_MODELS` + `getGeminiFallbackModel()`)

Error categories decide whether the chain continues:

- **Eligible (fall through):** `rate_limited`, `timeout`,
  `provider_unavailable`, `server_error`, `network_error`, `invalid_model`,
  `unknown`
- **Terminal (stop the whole chain):** `authentication_error`,
  `invalid_request`, `content_policy`, `cancelled`

Additional guarantees:

- Once a streaming attempt has emitted a chunk, it is **never** replaced by a
  fallback (the partial text would already be visible to the learner); the
  failure is surfaced as an "interrupted" error instead.
- Every attempt is recorded (`provider`, `model`, `category`, `duration`,
  `fallback`) and logged as `[ai:combo] …` **without key material or
  upstream response bodies**.
- QA note: `503 → invalid_model` misclassification bugs (e.g. issue #11,
  `gemini-3.7-flash` 503 / `gemini-3.1-pro` 404) are classified, not
  hardcoded around — model IDs and the default chain are unchanged.

## Security model

- **Secrets table:** `user_ai_connection_keys` is `REVOKE ALL`d from
  `PUBLIC`, `anon`, and `authenticated`. It is readable/writable only through
  SECURITY DEFINER RPCs keyed on `auth.uid()`
  (`set_my_ai_connection_key`, `get_my_ai_connection_keys`,
  `clear_my_ai_connection_key`). Client responses carry `has_key` flags
  only.
- **Plaintext storage (documented limitation):** keys are stored as Postgres
  `TEXT` with RLS + revoke protection. There is **no KMS/encryption-at-rest
  beyond the platform defaults**. If requirements later demand envelope
  encryption, the key table is the single place to change.
- **Transport:** keys are only attached as headers (`Authorization`,
  `x-goog-api-key`) or the legacy Gemini `?key=` query parameter (parity with
  the pre-existing `gemini.ts` path). No new query-string key usage.
- **Logging:** `ProviderError` messages are fixed category strings — upstream
  body snippets are never copied into messages, logs, or telemetry.
  `toClientMessage()` maps a category to a safe sentence.
- **Custom providers:** `https`-only base URLs, no query/hash, label/id slug
  validation, max 30 connections, max 100 user models, max 10 combos with
  5 items each (schema-enforced distinct positions + app-level checks).

## Integration points

### `src/lib/lessons/llm.ts`

`callLlmOnce` dynamically imports `@/lib/ai/runtime` and calls
`runCompletion`. The provider layer engages **only** when the learner has
configured connections/models/combos: otherwise `runCompletion` returns
`null` and the untouched legacy Gemini loop runs exactly as before.
Configured-but-failing providers throw their `ProviderError`.

### `src/app/api/ai/chat/route.ts`

Resolves candidates once via `buildCandidates({modelOverride})`:

- Not configured → legacy loop, unchanged (including the original 401 when no
  Gemini key exists).
- Configured → `executeWithCandidates` for both streaming (SSE events in the
  existing `choices[0].delta.content` + `{done:true}` shape consumed by
  `sendGeminiStreamingMessage`) and non-streaming JSON. Failures map through
  `ProviderError.clientStatus` / `toClientMessage()`.

### Settings API (integration contract for the UI)

All routes: `originGuard` → `requireAuth` → `rateLimit` → `apiError`, and
export route handlers only.

| Route | Methods |
| --- | --- |
| `/api/ai/providers` | GET (definitions + connections + `hasConfiguredProviders`), POST |
| `/api/ai/providers/[id]` | PATCH (label/base/enabled/key set/clear), DELETE |
| `/api/ai/providers/test` | POST (saved or ad-hoc connection test, 10/min) |
| `/api/ai/models` | GET (user + catalog + remote list with graceful `remoteError`), POST |
| `/api/ai/models/[id]` | PATCH, DELETE |
| `/api/ai/combos` | GET, POST (validated, ≤5 items, ≤10 combos) |
| `/api/ai/combos/[id]` | PATCH, DELETE |
| `/api/ai/preferences` | GET, PUT (active combo / default model) |

Ad-hoc test keys are accepted in the request body of
`/api/ai/providers/test` only, used in memory for one outbound call, and
never persisted or echoed (messages pass through a sanitizer).

## Verification

- New unit tests: `src/lib/ai/providers/errors.test.ts`,
  `src/lib/ai/combo.test.ts`, `src/lib/ai/runtime.test.ts`,
  `src/lib/ai/provider-layer-contract.test.ts`.
- Protected contract suites still green: `ai-connection.test.ts`,
  `resolve-key.test.ts`, `lessons/course-integration.test.ts`,
  `lessons/visual-objects/pipeline-contract.test.ts`,
  `components/ai/GlobalQuickAI.test.tsx`.
- `npx vitest run` and `npm test` (e2e audit) status recorded at handoff.
