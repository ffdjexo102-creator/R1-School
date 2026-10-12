# Decisions (do not reverse casually)

## D-01 Theia is dead; RStudio = OpenCode engine + R1 UI
WHY: Theia backend unreachable/white screens across 5 sessions; FAAT twice claimed-done but fake in running app. EVIDENCE: `ses_f787af50` U1 directive; `ses_fbb20fdb` U44/U45/U48. STATUS: current.

## D-02 Work uses user's Zen key, no local daemon, no backend keys
WHY: security + user ownership; fail-closed BYOK. EVIDENCE: `ses_f656de6f` U3 constraints + 7 completed todos. STATUS: current; working tree has uncommitted Work changes — re-verify.

## D-03 Gemini single provider (BYOK), OpenRouter removed
WHY: backend prepared around Gemini; OpenRouter 429s. EVIDENCE: `ses_fbf4fb08`; `8e29a31` commit. STATUS: current.

## D-04 No `0.0.0.0` as user-facing URL
WHY: `ERR_ADDRESS_INVALID` in browser. EVIDENCE: `ses_fbb20fdb` U34/U36 + `/compact`. STATUS: current — regression-test on URL changes.

## D-05 Targeted fixes only unless rebuild ordered
WHY: user repeatedly scopes: "targeted visual bug fix only… do NOT redesign" (circuits), "functionality only, DO NOT CHANGE UI" (teacher queue), "do NOT rewrite the CAD engine". EVIDENCE: S4/S6/S11 excerpts. STATUS: standing rule.

## D-06 Real verification over counts
WHY: 596/596 syllabus hack rejected; 167/167 registry-vs-UI mismatch; FAAT fake-complete ×2; "build passes ≠ feature works" (prod 404 after PASS build). EVIDENCE: S2/S4/S7. STATUS: standing rule — always browser-verify.

## D-07 Don't run/stop servers casually; agent-browser freezes loop
WHY: user orders "Continue without run servers", "stop starting serves", "don't run agent-browser becuz you freeze". EVIDENCE: `ses_fbb20fdb` U40/U42; `ses_f64467c1` U3; `ses_f5ad5a07` chrome-profile lock errors. STATUS: standing constraint — use isolated browser contexts, never kill his live servers.

## D-08 R1 naming: "R1 University", never "R1 School" for current product
WHY: user brand rule (repo dir name is legacy). STATUS: standing.
