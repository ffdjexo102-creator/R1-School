# R1 University — Session 04: Course Generator + Quick Lab + Global Quick AI
## Implementation Plan

**Context:** Session 04 builds a coherent learning system from Dashboard → Course Generator → structured Course → Practice → Quick Lab, plus a desktop-only Global Quick AI Tutor fixed launcher. This plan is based on full audit of the existing codebase (lessons, AI Tutor, R1 Lab, design system, tests). No rebuild of entire site; reuse existing architecture.

---

## 1. Initial Audit Summary

### 1.1 What Already Works (Keep)
- **Lesson pipeline (3-stage lazy):** `POST /api/lessons` (shell, no LLM) → `POST /api/lessons/blueprint` (6-10 parts) → `POST /api/lessons/part` (one at a time, cached). Idempotent, status `planning→new→ready`, `UNIQUE(lesson_id,part_number)`. RLS owner-only after tightening `20260811000003`. `src/lib/lessons/llm.ts` entire stack (`resolveApiKey` env→RPC→admin provider→client key cascade, `callLlmOnce` 90s timeout, 2-model fallback `gemini-3.5-flash-lite→3.1-flash-lite`, `extractJson` fenced robust, `generateJson` 2-attempt retry, `geminiErrorToR1Error`) is production-hardened and must be reused.
- **Validation/error:** `originGuard → auth → welcomeGate → rateLimit` order uniform on all 3 routes; `validateBlueprint`/`validateLessonPart` guards; safety-block `422`; `LessonMarkdown` with `remarkGfm+remarkMath+rehypeKatex` and `katex-display overflow-x:auto` is correct.
- **AI Tutor:** `src/app/(workspace)/ai-tutor/page.tsx` (1035 LOC) with streaming `sendGeminiStreamingMessage` → `POST /api/ai/chat` (413 LOC, multimodal, persona, rate 12/min, origin, welcome gate, R1 context injection). `src/lib/ai/gemini.ts` canonical provider, `provider-registry.ts` admin fallback, `key-store.ts` SECURITY DEFINER RPCs (`has/save/get_my_gemini_key`), RLS `user_id=auth.uid()`. Layout `AppShell` 83 LOC with `hidden md:flex` header vs mobile bottom nav.
- **R1 Lab:** 167 simulations `src/lib/phet/registry.ts` (single source, `def()` + build folder), `public/phet/sims/<id>/`, `SimulationWorkspace` iframe+bridge `waitForSimBridge`, `SimulationLibraryPage` polished ledger (h-[3px] rule, mono labels), client-only progress `localStorage`. No DB tables — intentional.
- **Design system:** Tailwind `primary hsl(221 46% 24%)`, `ai #1D4ED8`, `slate` warm stone, `radius 0.5rem`, `shadow-card` restrained. `ui/button` cva, `card`/`badge`/`progress`/`tabs` primitives. `AppShell` `h-screen overflow-hidden` with `Sidebar`/`Header`/`MobileBottomNav`.

### 1.2 What Can Be Reused
- `resolveApiKey`/`generateJson`/`validateBlueprint`/`validateLessonPart`/`LessonContext+policyBlock`/`createLesson`/`getMyLessons`/`LessonMarkdown`/`LessonSectionRenderer` (8 types)
- `POST /api/ai/chat` as single AI backend (stream+non-stream, persona, multimodal)
- `SIMULATIONS` registry + `SIMULATION_CATEGORIES` + `types.ts` + `experiences.ts` (6 auto activities) + `simBridge.ts`
- `EDUCATION_LEVELS/SPECIALIZATIONS/UNIVERSITY_YEARS` (`src/lib/r1/education.ts`) for personalization
- `AppShell` fixed-layer injection point after `MobileBottomNav`
- `LessonMarkdown` + `rehypeKatex` for math

### 1.3 What Should Be Extended
- `LessonContext` (currently topic/subject/stage/level/language/policy) → add `educationLevel/specialization/academicYear/welcomeStrong+WeakSubjects/r1DomainSlug`
- `ai_lessons` schema — add nullable `education_level, specialization, academic_year` (or store in blueprint metadata) to preserve course-generational intent without breaking existing rows
- `SUBJECT_OPTIONS` hard-coded 9 → dynamic from `R1_DOMAIN_REGISTRY` (40) with `FEATURED_SPECIALIZATIONS` pattern like welcome (featured + show-all searchable)
- `SectionShell` tones (rainbow `bg-blue-50/60` etc) → desaturated ledger (`bg-slate-50` + `border-l-2 border-primary`)
- No `loading.tsx`/`error.tsx` — inline skeletons; create shared `skeleton/empty-state/error-state` primitives

### 1.4 What Must NOT Be Duplicated
- **No** new `GEMINI_API_BASE`/`callGemini` copy to client, **no** `api/ai/quick-chat` duplicating validation/rate, **no** `lab_sessions` table, **no** fake `user_ai_keys` second table, **no** `ai_conversations` second table, **no** new global theme tokens.

### 1.5 Where Generator Feels Generic
1. 9 fixed subjects unrelated to 40 R1 domains; stage 1-4 orthogonal to welcome `primary→phd`; level hidden; topic raw search no chips; hero copy boilerplate; `My Lessons` cards all `FileText` identical; deferred blueprint promise feels empty.

### 1.6 Where Course UI Can Be Improved Incrementally
- Card wall `Card p-4` 3-col identical; `SectionShell rounded-2xl` 6× stacked rainbow; reader outer `rounded-md shadow-card` + inner shells double radius; blue-wash markdown (`inline code bg-blue-50`, `thead bg-blue-50`); search hero generic. Lab already demonstrates polished ledger — lessons should match its `h-[3px] bg-slate-900` rule + mono labels + `aside sticky` outline.

---

## 2. Architecture

### 2.1 Course Generator Upgrade

**Data Model (additive, non-breaking):**
- Migration `2026xxxx_add_lesson_personalization.sql`: `ALTER TABLE ai_lessons ADD COLUMN education_level TEXT CHECK (IN ('primary','middle','secondary','baccalaureate','university','other')), ADD COLUMN specialization TEXT REFERENCES r1_domains(slug)`, `ADD COLUMN academic_year TEXT`. All nullable, defaults null, no backfill.
- Alternative if migration friction: store `education_level` etc. inside `blueprint` JSON first element `metadata` — but column is cleaner for queries.

**API (`src/app/api/lessons/route.ts`):**
- Extend validation to `z.object({topic: z.string().min(1).max(120), subject: z.string().max(60), stage: enum Stage 1-4, level: 1-16, language: en|ar|fr, educationLevel: enum optional, specialization: slug optional, academicYear: optional})` using `isValidEducationLevel/Specialization/AcademicYear` from `education.ts`. Coerce with 422 messages, not silent slice.

**LLM (`src/lib/lessons/llm.ts`):**
- Extend `LessonContext {educationLevel?, specialization?, academicYear?, welcomeFocus?: {strong, weak}, r1DomainSlug?}`.
- Update `buildBlueprintPrompt`/`buildPartPrompt` to append specialization-aware block *without* breaking `policyBlock` idempotency: e.g. `Learner background: ${educationLevel} ${specialization} Year ${academicYear}; strong: ${weakSubjects} — emphasize transfer to ${specialization} where relevant; for primary use concrete examples`. Keep systemPrompt JSON shape identical, just richer userPrompt.

**UI (`src/app/(app)/lessons/page.tsx`):**
- Replace `SUBJECT_OPTIONS` with dynamic `R1_DOMAIN_REGISTRY` → `SPECIALIZATIONS` searchable combo (featured 18 + show-all 40 like welcome), with icons/colors.
- Auto-fill `stage/level` from `GET /api/r1/welcome/status` + `GET /api/r1/me` (welcome `educationLevel→Stage`, `specialization→subject`, `academicYear→level` mapping: `phd→16, master→13, year5→12` etc., with tooltip “Derived from your R1 placement”).
- Keep single input: topic (chips: “Suggested for you: Neural Networks” if CS+medicine etc., derived deterministically from `specialization` subject list, no AI call).
- Show personalization badge: `R1 placement: physics Stage 2 • Level 4` + `Education: University • Computer Science • Year 3` if available.

### 2.2 Course Experience / Paper Document

**Component layer (incremental, preserve R1 navy/slate):**
- Create `src/components/ui/skeleton.tsx`, `empty-state.tsx`, `error-state.tsx` — migrate inline pulses.
- Tone fix `src/components/lessons/LessonSectionRenderer.tsx`: `SectionShell` `rounded-2xl → rounded-lg`, `bg-blue-50/60 → bg-slate-50`, left accent `border-l-2 border-primary` (ledger like `ExercisePanel`), keep 4 tones desaturated, `mb-6` not `mb-4`.
- Deprecate duplicate `MarkdownRenderer.tsx` → re-export `LessonMarkdown`.
- Course page `src/app/(app)/lessons/[id]/page.tsx`: Keep hero + `h-[3px] bg-slate-900` rule (like `SimulationLibraryPage`), `font-mono 11px` part count, progress `h-1.5`. Change inner: outer white paper `max-w-prose mx-auto` with sections as `border-l pl-4` not nested cards; `Summary` as `bg-amber-50/50` ledger.
- New reusable blocks (thin wrappers over `LessonSectionRenderer` + `LessonMarkdown`):
  - `CourseSection`, `ConceptBlock`, `ExampleBlock`, `FormulaBlock` (wraps KaTeX), `DataTable` (wraps `LessonMarkdown table` with `overflow-x-auto` + `aria-label`), `Chart` (render pre-validated `chartData` via lightweight `svg` or `recharts` if already dep, else `div` fallback), `Diagram` (mermaid/svg placeholder with alt text), `ExerciseBlock`, `SummaryBlock`, `LabCallout`.
- Structured content contract: `LessonSection` union already covers explanation/definition/formula/example/note/warning/practice/summary; extend `content` JSON to optional `table?: {headers:string[], rows:string[][]}`, `chart?: {type:'bar'|'line', labels:string[], values:number[]}`, `diagram?: {kind:'mermaid'|'svg', src:string}`. `validateLessonPart` must filter invalid visual data without dropping entire part (return `sections` without malformed visual, log warning).

**Responsive:** `katex-display overflow-x-auto`, `pre overflow-x-auto`, `table` wrapper `overflow-x-auto`, `grid-cols-1 lg:grid-cols-4` outline collapses to `<details>` on `<768px`.

### 2.3 Quick Lab Integration

**Matcher (`src/lib/phet/matcher.ts` — new, pure, deterministic, no AI):**
- Implements `matchSimsForTopic(opts:{r1DomainSlug?, r1SkillCode?, topic?, gradeLevel?, limit?})` as audited: `slug→discipline` map (`physics→physics`, `chemistry→chemistry`, `mathematics→mathematics` etc.), tokenize `topic+skillCode`, score against `sim.id+title+category+discipline+subjects+keywords+objectives` lowercased, sort by score then difficulty proximity (middle→1, high→2). No network.

**Component (`src/components/phet/QuickLabCard.tsx` — new):**
- Props `{topic, domainSlug, skillCode, compact?}` → `matchSimsForTopic` limit 1; if empty return null (no-match graceful).
- Renders paper-integrated callout: `rounded-lg border border-slate-200 bg-slate-50` with `Beaker` header `QUICK LAB • Try this concept yourself`, title, 1-line relevance (`Investigate: ${sim.objectives[0]}`), preview `aspect[16/10] thumbnail` via `https://phet.colorado.edu/...-600.png` lazy, `Open in R1 Lab` → `Link href={`/lab/sim/${sim.id}`}` (reuse existing `SIMULATIONS` `id` → `launchUrl` → iframe). No duplication, no fake `origin:r1` unless needed. Optional `exp` badge `Hands-on • 12 min`.

**Course integration (`lessons/[id]/page.tsx`):**
- After `Example`/`Formula` sections where `part.summary` or `section.title` contains lab-relevant keywords, render `<QuickLabCard topic={part.title} domainSlug={lesson.subject→slug} />`. If `matchSimsForTopic` returns empty, omit (no broken UI). Deterministic position: after first `Example`, before `Practice`.

**No new DB, no new simulation system.**

### 2.4 Global Quick AI Tutor

**Reuse path — no new AI system:**
- Backend `POST /api/ai/chat` (stream+non-stream, multimodal, persona, provider cascade, rate 12/min, origin, welcome gate). Widget calls `fetch('/api/ai/chat', {method:'POST', body:JSON.stringify({model:'gemini-3.5-flash-lite', persona:'tutor', messages:[...history], stream:true})})` via existing `sendGeminiStreamingMessage` helper (`src/lib/ai/gemini.ts:569`). Persistance optional: if keep history, reuse `src/lib/supabase/ai-tutor.ts` `createAiConversation/saveAiMessage` (RLS `user_id=auth.uid()`), else ephemeral `useState<Message[]>`.
- Auth: `requireAuth` via `supabase.auth.getUser()` + `get_my_roles` RPC, `hasMyGeminiKey` banner if missing → reuse `GeminiSettingsModal`.
- No new `api_key`/`provider`/`conversation` table.

**UI injection (`src/components/layout/AppShell.tsx`):**
- After `<MobileBottomNav />` inside `div flex h-screen` sibling, still inside `<WelcomeGate>`+`<div>`.
- `hidden md:block fixed bottom-6 right-6 z-50` FAB: `h-12 w-12 rounded-full bg-slate-900 text-white shadow-elevated hover:bg-slate-800` with `Sparkles` + `aria-label="Open Quick AI Tutor"` + `title`.
- Panel: `hidden md:flex fixed bottom-20 right-6 w-[360px] max-h-[520px] flex-col rounded-xl border border-slate-200 bg-white shadow-elevated overflow-hidden` (portaled if clipping observed). Header `h-11 border-b px-3 flex items-center justify-between` with `Bot + R1 Quick Assist` + `X` close + `Maximize` → `Link href="/ai-tutor"` (expand to full workspace). Body `flex-1 overflow-y-auto p-3 space-y-3` with `MarkdownRenderer` for assistant. Composer `border-t p-2.5` single `textarea rows=1` auto-grow `max-h-[120px]` + `ArrowUp` send + `loader` when streaming. `Esc` closes, click outside closes, focus-trap via `focus-visible`.
- Visibility: `hidden md:block` ensures `display:none` on `<768px` (mobile retains full `/ai-tutor` page + `MobileBottomNav`). Early returns for `isAuthPage/isLanding/isWelcome` keep launcher off those; optionally hide on `isStudioPage` (full-viewport IDE).

**Security:** keep `originGuard`, `rateLimit namespace:'ai-quick'` (or share `ai-chat`), `validateMultimodal` if attaching images (initially text-only to simplify). No provider credentials hardcoded, no client-side `fetch('generativelanguage.googleapis.com')`.

---

## 3. File Touch List (Minimal)

**Create (4):**
- `supabase/migrations/2026xxxx_add_lesson_personalization.sql` (nullable `education_level/specialization/academic_year` if needed)
- `src/lib/phet/matcher.ts`
- `src/components/phet/QuickLabCard.tsx`
- `src/components/ai/GlobalQuickAI.tsx` (FAB+Panel, reuses `sendGeminiStreamingMessage`, `MarkdownRenderer`)
- `src/components/ui/{skeleton,empty-state,error-state}.tsx` (optional polish)

**Modify (6):**
- `src/lib/lessons/llm.ts` — extend `LessonContext`, `buildBlueprintPrompt/PartPrompt`
- `src/lib/supabase/lessons.ts` + `src/lib/lessons/types.ts` — client signature + types for new fields
- `src/app/(app)/lessons/page.tsx` — subject select dynamic + auto personalization badges + chips + error/rate hint
- `src/app/(app)/lessons/[id]/page.tsx` — paper ledger, reusable blocks, QuickLab integration, responsive outline
- `src/components/lessons/LessonSectionRenderer.tsx` + `LessonMarkdown.tsx` — tone/radius dedup
- `src/components/layout/AppShell.tsx` — inject `GlobalQuickAI` fixed layer

**Do NOT touch:** `Welcome Experience`, `Dashboard design`, `Curriculum/Tower`, `Global Theme`, `R1 Studio` permissions, `Chat`, `Plans/Billing`, `course` legacy tables.

---

## 4. Validation, Error, Performance, A11y

**Validation:** Zod on `POST /api/lessons` for new personalization enums; `validateBlueprint`/`validateLessonPart` extend to filter malformed `table/chart/diagram` but keep rest; `QuickLab` matcher returns `[]` not throw; `GlobalQuickAI` reuses `MAX_MESSAGES 32 / per-msg 16k / total 48k` and `rateLimit`.

**Error handling:** Generator `planError/genError` keeps polished `AlertCircle + Retry`; Course `errorState` per part, malformed visual → fallback `Note: chart data unavailable`; Quick Lab no-match → omitted; Quick AI `onError` persists assistant error block like main tutor, offline banner if `historyError`.

**Performance:** No `POST /api/lessons` on widget open; Quick Lab deterministic (no AI call); widget AI only on Send; lesson parts cached `cached:true` never regenerated; progress via `getMyLessons` 20 limit; avoid N+1 (single lesson fetch + parts).

**Responsive:** Lesson paper `max-w-prose` + `overflow-x-auto` for math/tables; AppShell widget `hidden md:block`; Mobile lessons `details` outline; safe-area `env()` preserved.

**Accessibility:** Launcher `aria-label`, panel `role="dialog" aria-modal="true"` + `Close` button, focus-trap, `Esc`, headings `h1→h2→h3` in paper, tables `scope="col"` + `aria-label`, charts alt text, contrast `slate-900` on white.

**Security:** Reuse `requireAuth`, `requireWelcomeCompleted`, `originGuard`, `rateLimit`, `getMyGeminiKey` cascade; never expose `api_key` to client (still `undefined` in widget), never log payload.

---

## 5. Testing Plan (Part O)

**Course Generator (8):** valid generation (topic → shell → blueprint → parts), invalid input 400 (empty/topic>120/invalid subject), AI failure 502 → fallback error, malformed JSON → validate → graceful, duplicate blueprint `cached:true`, persistence owner-only RLS, unauthorized `!auth → 401`, cross-user `creator_id != auth.uid() → 404/403`.

**Course Rendering (5):** sections render (all 8 types), tables (`thead/tbody` rounded), graphs (valid `chart` → svg, invalid → omit without crash), long KaTeX/table no `overflow-x` break, mobile outline collapsible.

**Quick Lab (4):** `phy-ohm-law → ohms-law` match, `che-balancing-equations → balancing-chemical-equations`, no-match returns `[]` (omitted), link `href=/lab/sim/${id}` correct, no duplicated `registry` entry, not duplicated simulation system.

**Global Quick AI (7):** launcher `hidden md:block` (jsdom check `getComputedStyle`), desktop appears, mobile `display:none`, panel open/close + `Esc`, reuses `POST /api/ai/chat` (network spy, no `api/ai/quick-chat`), `requireAuth` 401 if anon, AI call only after `click Send` (spy `fetch` call count 0 until interaction), full tutor `/ai-tutor` still loads history.

**Roles (4):** student can generate/own lessons + open lab sim + use quick AI; teacher same + no Studio; admin same + can access `/studio`; `WELCOME_GATED` still blocks `/lab` pre-welcome.

---

## 6. Risks & Mitigations

**Risk:** Extending `LessonContext` with welcome fields increases prompt tokens → cost. *Mitigation:* Keep specialization string short (slug) + weakSubjects 2 max + append at end of userPrompt, not system.

**Risk:** Global widget `z-50` overlaps `Header` dropdown `z-50`. *Mitigation:* Widget `z-40` or portal to `document.body`, test with open modals.

**Risk:** Quick Lab matcher false positive (e.g., `functions` matches `function-builder` for philosophy). *Mitigation:* Prioritize `r1DomainSlug→discipline` filter before keyword score, and tie-break by `subjects` exact match count.

**Risk:** Mobile widget hidden via CSS still mounts and fetches. *Mitigation:* Gate mount on `window.matchMedia('(min-width:768px)').matches` + `useEffect`, so no fetch on mobile.

**Risk:** Modifying `LessonSectionRenderer` tone breaks tower tests expecting `blue-50`. *Mitigation:* Keep variant mapping but change values to `slate-50` + `border-l-primary`; update snapshot tests if needed, not tower.

---

## 7. Implementation Order

1. **Migrations + LLM context** — add nullable columns, extend `LessonContext`/`buildBlueprintPrompt` (no UI yet), verify `npm run build` + `vitest`.
2. **Quick Lab matcher + card** — pure, testable, no layout risk; integrate into `lessons/[id]` behind feature flag `if (matched.length)`.
3. **Design polish** — `Skeleton`/`EmptyState` + `SectionShell` tone/radius + reader paper ledger + hero rule; snapshot tests.
4. **Course generator UI** — dynamic subjects + auto personalization + chips; keep input simple.
5. **Global Quick AI** — `AppShell` injection, reuse `sendGeminiStreamingMessage`, desktop-only, panel a11y, no AI on mount.

Each step leaves existing tests green and can be shipped independently.

---

## 8. Success Criteria (PASS)

- Topic → structured Course with sections/tables/graphs where pedagogically appropriate, validated, paper-like, responsive, no neon/glass.
- Quick Lab appears inside relevant Courses (e.g., Newton’s Laws → `forces-and-motion-basics`), routes to `/lab/sim/[id]`, no duplication, no fake, graceful no-match.
- Desktop FAB fixed bottom-right, hidden on mobile, panel reuses `POST /api/ai/chat` + auth + persona, no AI until Send, full tutor intact.
- All security/performance/responsive/a11y/test gates pass (Part O).
