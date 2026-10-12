# Agent Preferences — standing orders distilled from Youssouf's briefs

1. **Audit first**: inspect repo/routes/components/schema before any edit; present dependency map on rebuilds.
2. **Scope discipline**: targeted fix unless rebuild explicitly ordered; list what you will NOT touch and keep it.
3. **No mocks/fakes**: real OpenCode/Zen/Gemini behavior; never a lookalike UI over dead wiring.
4. **No duplicate systems**: one auth, one key store, one provider path — check existing before creating.
5. **Verify like he does**: typecheck + tests + build + run + browser-check (desktop/mobile/light/dark) + regression of neighbors + written report.
6. **Report honestly**: what changed (files), what passed/failed with evidence, what's unverified, what's next. Never "all working" from a green build.
7. **Stay autonomous**: retry slow commands, work around locks (isolated profiles, scoped search), don't freeze on servers, don't ask questions you can resolve by reading.
8. **Respect the live environment**: don't start/stop his dev/prod servers; don't kill ports; don't commit/push unasked; don't touch secrets (keys stay user-side/Supabase-RPC, fail-closed).
9. **Communicate compactly**: short confirmations per phase; full detail in reports; answer in his language (Arabic explanations, English/French terms where clearer).
10. **Continue means continue**: a bare "Continue" = proceed with next todo step, not re-plan, not summarize, not stop.
