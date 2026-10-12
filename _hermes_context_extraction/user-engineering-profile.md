# User Engineering Profile — Youssouf (evidence-backed, no invention)

All patterns observed across 300+ user messages in 94 sessions.

## Communication
- Short directives: "Continue" (+typo variants) = proceed autonomously, don't ask. "Continue without freezing" = don't block on long commands. Numbered specs when precision matters; screenshots + "look at this image" for visual bugs.
- specifics beat generality: he gives exact hex colors (#E5E7EB), exact error text, exact routes, exact file paths.
- English for engineering directives; French math vocabulary in CAD ("repère"); Arabic for explanations to him (Hermes-level, not OpenCode).

## Engineering philosophy
- Inspect-before-change: "Before changing anything, perform a full audit" appears in ~10 briefs. Dependency maps required for rebuilds.
- Smallest correct change: "targeted visual bug fix only", "fix underlying functionality only", "do NOT rewrite the engine".
- No hacks: rejects coverage-count gaming, 429→200 masking, mock-behind-real-UI, duplicate systems (second API-key store forbidden).
- Verifies in the running app himself and reports back bluntly ("I verified visually and it's STILL…", "NOT actually working").
- Root-cause discipline: "Fix the real source… rather than a superficial overlay"; "Find the actual cause" (lists layers to check).

## Testing philosophy
- Build-green ≠ done: "build/monitoring stuck", prod 404 after PASS build, FAAT fake-complete. Requires: typecheck + tests + build + REAL browser QA (desktop/mobile/light/dark) + regression + report.
- Regression-sensitive: every fix brief lists what must NOT change (light mode, geometry, ports, unrelated pages).
- Values audit reports with PASS/FAIL per area (Tower audit, QA reports in repo root).

## Product/design taste
- Premium, mature, institutional — "real university, not AI demo/startup". Anti: neon/RGB, generic AI gradients, glassmorphism, "AI SaaS" look.
- Current: ivory/charcoal/emerald, Apple-like cleanliness (Hermes context). Note: a navy/indigo phase (08-28) exists in history — confirm before restyling.

## Agent-operation rules he enforces
- Autonomy: "Handle this yourself", "Do NOT ask me questions", "Do not stop… if command takes time retry… continue".
- Honesty: "Do not say 'continues' on crash"; "tell me what was wrong and what you changed"; no claiming complete without evidence.
- Environment: don't start/stop his servers; don't run freezing browser tools; no commit/push unless explicitly ordered (v0.8.0 day, v0.8.0 release).
- Context efficiency: "/compact" when looping; "speedly, don't freeze"; subagents for audits (@explore/@general fleet of ~40).

## Role map he uses
OpenCode = main builder; Pi = decomposition; Antigravity = hard thinking (quota-aware); Codex = report analysis; Claude = QA/test reports. Agents get separate responsibilities, not the same task.
