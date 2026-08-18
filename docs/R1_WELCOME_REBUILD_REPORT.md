# R1 Welcome Experience Rebuild — Final Report

**Date:** 2026-08-15 — **Scope:** Parts 1–37 of the R1 Welcome Experience spec
**Engine rule versions:** scoring `r1-scoring-v1`, placement `r1-placement-v1`, path `r1-path-v1`, strategy `r1-strategy-v1`

---

## 20.1 Files created

| File | Purpose |
|---|---|
| `src/lib/r1/assessment/form.ts` | Deterministic five-question diagnostic form selection (`selectDiagnosticForm`, `DIAGNOSTIC_FORM_SIZE = 5`, `DIAGNOSTIC_TIERS = [1,2,3,4,5]`, `isCompleteDiagnosticForm`) |
| `src/lib/r1/assessment/spec-conformance.test.ts` | 18 spec-conformance tests: form, human review, ungraded-evidence honesty, 14 paths, strategy keys |
| `src/app/api/r1/review/route.ts` | Teacher/admin review queue: `GET /api/r1/review` (status/domain filters) and `POST /api/r1/review` (verdict correct/incorrect/partial + note). Only human-review responses are reviewable (422 otherwise); role-gated via `requireAnyRole` |
| `src/components/review/R1ReviewQueue.tsx` | Shared review UI (queue, filters, verdict buttons, notes) used by both dashboards |
| `supabase/migrations/20260814000007_r1_diagnostic_review.sql` | Review workflow migration (generated, see 20.2) |

## 20.1 Files modified

| File | Change |
|---|---|
| `src/lib/r1/types.ts` | `transfer` dimension (12 total); `R1Response.is_correct: boolean \| null`; `R1ReviewStatus`/`R1ReviewVerdict`; `R1Question.grading_mode`/`cognitive_target`; 14 canonical `R1ProfileCode`s; 14-key `R1StrategyParams`; duplicate `R1Response` interface removed; `R1DimensionEvidence.correct` nullable |
| `src/lib/r1/dimensions.ts` | `transfer` added to `R1_DIMENSIONS`, `DIMENSION_LABELS`, `DIMENSION_DESCRIPTIONS` |
| `src/lib/r1/scoring.ts` | Correctness-based scorers return `null` for ungraded responses; `scoreTransfer` added; `stageMastery`/`overallMastery` skip ungraded |
| `src/lib/r1/assessment/scoring.ts` | Skill mastery + `overall_mastery` exclude ungraded responses |
| `src/lib/r1/assessment/evidence.ts` | Evidence `correct` nullable with documentation |
| `src/lib/r1/assessment/integrity.ts` | `isHumanReviewQuestion`, `normalizeFreeTextAnswer`, `MAX_FREE_TEXT_LENGTH = 4000`, `autoReviewStatus`; `buildServerResponses` emits `is_correct: null` + pending for human-review items; fixed timeout precedence bug (timed-out **auto** items are `false`, timed-out **human-review** items stay pending) |
| `src/lib/r1/engine.ts` | `gradeAnswers` handles human review; `fetchAttemptQuestions` uses the attempt's persisted `question_ids` (legacy fallback to full bank) |
| `src/lib/r1/profiles/profiles.ts` | Fully rewritten: 14 canonical paths, `PATH_THRESHOLDS` (high 65, low 45, min_match 0.5, ambiguity_gap 0.15), deterministic `classifyLearner` with candidates/ambiguity/`balanced_adaptive` fallback |
| `src/lib/r1/strategy/strategy-engine.ts` | 14 spec-named strategy keys; updated category/stage/level modifiers; every modifier documented in `reasons` |
| `src/app/api/r1/assessment/route.ts` | Creates attempts with the persisted five-item form (`question_ids`); resume uses the form |
| `src/app/api/r1/assessment/submit/route.ts` | Uses `fetchAttemptQuestions`; persists `review_status`; completion gated on the attempt's question set |
| `src/lib/r1/seed/types.ts` | `R1SeedQuestion.question_type`/`rubric`/`cognitive_target`; new `impossible()` authoring helper (difficulty 5, free text, rubric, 600s) |
| `src/lib/r1/seed/generator.ts` | Rewritten: free-text SQL emission; `buildR1ContentMigration` (0005); new `buildR1ReviewMigration` (0007) |
| `src/lib/r1/seed/*.ts` (9 files) | 40 authored `impossible()` questions (one per domain capstone skill) + import fix |
| `scripts/generate-r1-domain-seed.ts` | Writes both 0005 and 0007; prints row counts |
| `src/app/(welcome)/welcome/page.tsx` | Free-text answer UI for IMPOSSIBLE items (first submission final); results candidate-paths list; `balanced_adaptive` code fix |
| `src/components/admin/AdminDashboard.tsx` | New "R1 Diagnostics" tab with review queue |
| `src/components/teacher/TeacherDashboard.tsx` | New "R1 Diagnostic Review" section with review queue |
| `src/lib/r1/diagnostic-engine.test.ts` | Updated to 14 profiles/14 params; new profile codes; new param names; fixed ambiguity fixture; timeout integrity tests |
| `src/lib/r1/r1-engine.test.ts` | Fixture updated for `grading_mode`/`cognitive_target` |
| `src/lib/r1/seed/seed.test.ts` | Free-text structural contract; 0005 counts (1620 MC + 40 FT); new 0007 regression suite |

## 20.2 Migrations created or modified

| Migration | Status | Content |
|---|---|---|
| `20260814000005_r1_40_domain_diagnostic_content.sql` | **Modified (regenerated)** | 40 domains, 332 skills, 1,660 questions (1,620 MC + 40 free_text), full tier 1–5 ladders, widened unique constraint `(domain_id, skill_code, difficulty)`, coverage flags. Idempotent (`ON CONFLICT DO NOTHING`). |
| `20260814000007_r1_diagnostic_review.sql` | **Created (generated)** | `grading_mode` + `cognitive_target` columns; `attempts.question_ids` JSONB; `is_correct` nullable; `review_status`/`review_note`/`reviewer_id`/`reviewed_at` + pending index; 40 IMPOSSIBLE-tier conversions (per-domain capstone difficulty-5 → free_text + rubric in `correct_answer`); RLS policy `r1_responses_staff_review` (staff may UPDATE only review fields). Rerunnable. |

**Migration status:** generated and validated by the test suite (drift + escaping + content round-trip). **NOT yet applied to the live Supabase database — the user applies migrations manually.** See 20.16.

## 20.3 Domains genuinely operational

All **40 canonical domains** are operationally `complete` (live coverage is computed from DB records — `computeDomainCoverage`), with real question banks. After 0005 + 0007 are applied, every domain card is `ready`; nothing is faked.

## 20.4 Per-domain counts (seed = source of truth; migration = generated from seed)

Integration-test status: every domain is covered by unit/integration tests (seed structural contracts, coverage classification, form completeness, migration 0007 conversions). Live-DB end-to-end runs require the migrations applied (see 20.16, 20.21).

| Domain | Skills | Questions | Tiers | Free-text (IMPOSSIBLE) |
|---|---|---|---|---|
| mathematics | 12 | 60 | 1–5 | 1 |
| physics | 12 | 60 | 1–5 | 1 |
| chemistry | 12 | 60 | 1–5 | 1 |
| biology | 8 | 40 | 1–5 | 1 |
| medicine-and-health-sciences | 8 | 40 | 1–5 | 1 |
| computer-science | 8 | 40 | 1–5 | 1 |
| software-engineering | 8 | 40 | 1–5 | 1 |
| artificial-intelligence-and-machine-learning | 8 | 40 | 1–5 | 1 |
| data-science-and-statistics | 8 | 40 | 1–5 | 1 |
| cybersecurity | 8 | 40 | 1–5 | 1 |
| electronics-and-electrical-engineering | 8 | 40 | 1–5 | 1 |
| mechanical-engineering | 8 | 40 | 1–5 | 1 |
| civil-engineering | 8 | 40 | 1–5 | 1 |
| architecture | 8 | 40 | 1–5 | 1 |
| astronomy-and-space-science | 8 | 40 | 1–5 | 1 |
| environmental-science | 8 | 40 | 1–5 | 1 |
| geography | 8 | 40 | 1–5 | 1 |
| history | 8 | 40 | 1–5 | 1 |
| political-science-and-civics | 8 | 40 | 1–5 | 1 |
| economics | 8 | 40 | 1–5 | 1 |
| finance-and-accounting | 8 | 40 | 1–5 | 1 |
| business-and-entrepreneurship | 8 | 40 | 1–5 | 1 |
| law | 8 | 40 | 1–5 | 1 |
| psychology | 8 | 40 | 1–5 | 1 |
| philosophy | 8 | 40 | 1–5 | 1 |
| sociology | 8 | 40 | 1–5 | 1 |
| languages-and-linguistics | 8 | 40 | 1–5 | 1 |
| literature-and-writing | 8 | 40 | 1–5 | 1 |
| visual-arts-and-design | 8 | 40 | 1–5 | 1 |
| music | 8 | 40 | 1–5 | 1 |
| media-and-communication | 8 | 40 | 1–5 | 1 |
| marketing | 8 | 40 | 1–5 | 1 |
| education-and-teaching | 8 | 40 | 1–5 | 1 |
| agriculture | 8 | 40 | 1–5 | 1 |
| skilled-trades-and-craftsmanship | 8 | 40 | 1–5 | 1 |
| manufacturing-and-industrial-technology | 8 | 40 | 1–5 | 1 |
| robotics-and-automation | 8 | 40 | 1–5 | 1 |
| culinary-arts-and-food-science | 8 | 40 | 1–5 | 1 |
| sports-science-and-physical-performance | 8 | 40 | 1–5 | 1 |
| general-knowledge-and-interdisciplinary-studies | 8 | 40 | 1–5 | 1 |
| **Total** | **332** | **1,660** | — | **40** |

## 20.5–20.6 Incomplete domains

**None.** All 40 domains have full banks, full tier ladders, and an authored IMPOSSIBLE item. The only *operational* gap is that the migrations have not been applied to the live database (20.16); until then the live coverage query reports whatever the applied schema holds.

## 20.7 'Coming soon' UI

The welcome page still contains a `Coming soon` branch, but it is **only reachable when the live database lacks the applied migrations** (coverage computed from real records ⇒ a domain whose bank is missing is honestly `not ready`). Once 0005/0007 are applied, no domain renders `Coming soon` — all 40 are `ready`. The branch is a truthful safety net, not a placeholder, and it is justified.

## 20.8 Deterministic dimensions

12 dimensions: `knowledge`, `reasoning`, `accuracy`, `learning_speed`, `focus`, `adaptability`, `persistence`, `confidence`, `memory`, `independence`, `curiosity`, `transfer`. Each maps to a documented scorer in `src/lib/r1/scoring.ts`; items declare per-dimension weights in `scoring_metadata.dimensions`; evidence is only emitted for declared weights.

## 20.9 Evidence thresholds

- `DIMENSION_MIN_EVIDENCE`: knowledge/reasoning/accuracy/learning_speed = 3; focus/adaptability/confidence/memory = 2; default 3 (`DEFAULT_MIN_EVIDENCE`).
- `MIN_CLASSIFIABLE_DIMENSIONS = 3` — below this, classification is `insufficient_evidence` with no candidates.
- Classification thresholds (`PATH_THRESHOLDS`): high ≥ 65, low ≤ 45, min match 0.5, ambiguity gap 0.15.
- Confidence: `0.35 + 0.08 × evidence_count`, capped at 0.9, modulated by consistency — a single item can never claim precision.
- Pending human-review items contribute **zero** evidence for correctness-based dimensions; stage/overall mastery and skill mastery exclude them.

## 20.10 The 14 profile rules (canonical learning paths)

`foundational_builder`, `structured_practitioner`, `retrieval_reinforcer`, `deep_reasoner`, `rapid_advancer`, `deliberate_accuracy`, `confidence_calibrator`, `exploratory_connector`, `focus_sustainer`, `independent_investigator`, `guided_scaffold`, `transfer_specialist`, `mastery_challenger`, `balanced_adaptive` (fallback). Each path declares dimension rules (high/low + weight); a path is only scored when every rule dimension is measurable; selection is weighted-match, deterministic, with ambiguity preserved and `balanced_adaptive` as the no-extreme-pattern fallback.

## 20.11 Strategy parameters and where each is consumed

14 parameters, all 0..1, composed deterministically (base → profile → domain category → stage → level → mastery → confidence safeguards → clamp) with documented reasons per modifier:

`concept_practice_ratio`, `retrieval_frequency`, `spacing_strength`, `interleaving_strength`, `challenge_frequency`, `scaffolding_level`, `hint_frequency`, `explanation_depth`, `session_chunk_size`, `transfer_frequency`, `feedback_detail`, `worked_example_frequency`, `progression_aggressiveness`, `consolidation_frequency`.

Consumption contract: emitted as `R1StrategyVersioned` in the diagnostic snapshot (`/api/r1/me` → `profile_detail.parameters`), injected into the tutor context (`buildAiContext`), and persisted as the learner's strategy — they are the executable inputs to downstream lesson/path logic (the values are produced by pure arithmetic; the LLM never decides them). The welcome results page shows the resulting strategy items; the teacher/admin review UI shows the raw evidence.

## 20.12 Path ordering algorithm

`buildEvidencePath` in `src/lib/r1/path/path-generator.ts`: skills are ordered stage/level; demonstrated-correct skills are marked mastered; skills below the placement threshold are mastered (`below_placement`); a weak skill whose prerequisites were also missed is `prerequisite_blocked`; remaining weak skills get `weak_skill` and are ordered before the next progression (`next_progression`), with consolidation/transfer-challenge reasons surfaced via `R1PathReasonCode`. The learner sees the top 6 recommended items with stage/level.

## 20.13 Prerequisites

Explicit per-domain prerequisite maps (`SEED_PREREQUISITES`, mirrored in the registry); graph is validated acyclic and self-reference-free by tests; `buildEvidencePath` enforces them via `prerequisite_blocked`; the "one skill per (skill, difficulty)" contract plus stage/level placement keep prerequisites meaningful.

## 20.14 First-answer integrity

Server-side, enforced on every submission: `attempts_count` is forced to 1 (`AUTHORITATIVE_ATTEMPTS_COUNT`); duplicate question ids within one request → 409; cross-request duplicates are skipped (resubmit idempotent, spec §12.6); unknown ids → 400; client never sees `correct_answer`/`explanation`/rubric (`stripQuestionForClient`); grading happens against the DB item bank; the client's auto-advance locks at 500ms. Free-text answers also lock on first submission.

## 20.15 Timers

Per-item `scoring_metadata.time_limit_seconds`; client countdown auto-submits `timed_out: true`; server forces the response time to the item's full time budget and clamps any client-reported time to `[250 ms, max(budget × 1.5, budget + 15 s)]`. Timed-out auto items are final incorrect; timed-out human-review items stay pending for teacher review.

## 20.16 Database migration status

- Applied previously: 0001 (engine/schema), 0004 (core coverage), 0006 (unique-slug dedupe).
- Generated, validated by the test suite, **awaiting manual application by the user**: regenerated **0005** and new **0007** (apply in Supabase SQL editor). 0005 is idempotent; 0007 is guarded/idempotent and converts the canonical difficulty-5 capstone item regardless of whether 0005's rows already exist.

## 20.17–20.20 Verification results

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | **Pass** (0 errors) |
| Unit/integration | `npx vitest run` | **Pass** — 169/169 (10 files; incl. 18 new spec-conformance tests) |
| Production build | `npm run build` | **Pass** (compiled successfully) |
| E2E audit | `npm test` | **Pass** — 261/261 |

## 20.21 Known limitations (honest)

1. **Migrations 0005/0007 not applied to the live DB** — the new form/review behavior is test-validated but not yet live; until applied, the live diagnostic presents the old full-bank behavior and the review queue returns nothing.
2. **Legacy attempts** (created before 0007's `question_ids`) fall back to the full bank — they present more than five questions; this is intentional backward compatibility, not spec completion for those attempts.
3. **Review UI not e2e-tested against a live database** — the queue/verdict flow is typechecked and unit-covered at the logic level, but a live teacher-role round-trip requires applied migrations + a seeded teacher account.
4. **Bank size change** — regenerated 0005 now carries a uniform 1,660-question bank (8–12 skills × 5 tiers). If a previous 0005 was already applied, existing non-capstone difficulty-5 rows remain in the DB (ON CONFLICT DO NOTHING); the diagnostic form still selects exactly five items, so behavior is unaffected, but the DB may hold superseded rows.
5. **Human-review verdicts do not rewrite history** — a verdict updates the response's `is_correct` and review trail but does not recompute a previously persisted diagnostic snapshot (versioned engine); downstream consumers must re-read `/api/r1/me` for the updated evidence.

## 20.22 Completion honesty

Nothing above claims a feature is complete merely because UI exists. Every claim is tied to: applied tests (20.17–20.20), the generated migrations (20.16), or an explicit limitation (20.21). The live end-to-end state is **INCOMPLETE until the user applies 0005 and 0007** — everything else in this report is code- and test-verified.