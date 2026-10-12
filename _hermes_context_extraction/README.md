# Hermes OpenCode Forensic Extraction — R1 University

**Project:** `C:\Users\youssouf\Downloads\Documents\Projects\School\nonamerightnow\R1 School`
**OpenCode project ID:** `b09247bb911c6c316cc26ef9d19665a5e8d799cd` (matches `.git/opencode`)
**Source DB (READ-ONLY, never modified):** `C:\Users\youssouf\.local\share\opencode\opencode.db` (~7.5 GB, opened `mode=ro`)
**Extraction date:** 2026-09-15
**Method:** SQL over `session` / `message` / `part` / `todo` tables + git log + opencode.log scan. No repo files modified (only this new directory was created).

## Sessions discovered (R1 project): 94

- ~45 top-level work sessions, ~40 `@explore`/`@general` subagent audits, 1 fork snapshot, ~8 micro/aborted sessions.
- All message content lives in `message` + `part` tables (`session_message` is empty — legacy schema).

## Status

- Complete (ended `finish=stop`, balanced steps, no pending todos): ~60
- Incomplete / interrupted / truncated: **20 primary** (see `incomplete-sessions.md`)
- Aborted micro-sessions (1–4 msgs, no tools): 8 (see `session-map.md`)
- Corrupted: 0. `ACCESS NOT AVAILABLE`: none — all suspected locations were readable.

## Files

| File | Content |
|---|---|
| `index.md` | Full 94-session index table |
| `session-map.md` | Parent/child chains, forks, continuations |
| `incomplete-sessions.md` | Per-session forensic reports |
| `complete-but-important-sessions.md` | Big complete sessions a future agent must read |
| `project-history.md` | Chronological R1 history from sessions + git |
| `architecture-history.md` | Architecture changes with evidence |
| `decisions.md` | DECISION / WHY / EVIDENCE / STATUS records |
| `unfinished-work.md` | Consolidated open work |
| `bugs-and-failures.md` | Confirmed bugs + recurring failure modes |
| `user-engineering-profile.md` | Youssouf's engineering mindset (evidence-backed) |
| `agent-preferences.md` | How agents must behave (his explicit rules) |
| `hermes-user-context.md` | Hermes-ready long-term context (20 sections) |
| `raw-excerpts/` | 38 per-session evidence dumps (intent, tails, todos, errors, user-msg index) |

## Confidence

- Session catalog / counts / todos / tool errors: **HIGH** (direct SQL).
- First/last message content: **HIGH** (verbatim excerpts).
- Middle-of-session details: **MEDIUM** (sampled, not fully read — excerpts point at what to pull next).
- "All conversations": verified for this machine's OpenCode DB + project dir. Conversations in other tools (Pi, Antigravity, Codex) or other machines are out of scope — **not claimed**.
