# `src/features` — the Agent 1 / Agent 2 contract

This folder is where the boundary between **foundation** (Agent 1) and **feature
work** (Agent 2) is written down in code.

## `registry.ts` is the single list of what the app does

`FEATURES` names every product surface with three things that must never
disagree: its **status**, the **route** that renders it, and the **catalogue key**
that labels it.

```ts
export interface Feature {
  id: string;
  titleKey: MessageKey;      // shared with the web nav registry
  blurbKey?: MessageKey;     // optional supporting copy
  icon: IconName;
  status: FeatureStatus;     // 'implemented' | 'integrated' | 'partial' | 'planned'
  href: string | null;       // route in the app shell, or null
  roles?: readonly string[]; // who may see it; absent = everyone
}
```

Statuses mean exactly this — no optimism:

| Status | Means |
|---|---|
| `implemented` | Fully wired on device against real data. |
| `integrated` | Reachable and calling the shared backend contract (may be read-only). |
| `partial` | Some of the surface works; the gap is documented next to the code. |
| `planned` | Reserved for Agent 2. The route renders an honest placeholder. |

## How to add a feature (Agent 2)

1. **Replace the placeholder route.** The `href` already exists (e.g.
   `src/app/(app)/lessons.tsx`); swap its `<FeaturePlaceholder featureId="lessons" />`
   for the real screen. Do not add a second route for the same feature.
2. **Read data through the shared layers** — `useAsyncData` for loading / error /
   refresh / offline state, the direct Supabase data layer for rows, and
   `apiFetch` only for the allow-listed `/api/*` routes. Do not hand-roll a
   fetch or a second error vocabulary.
3. **Flip the status** in `registry.ts` in the same change, and add the feature's
   own catalogue keys to all three locales (en/fr/ar) in
   `src/lib/i18n/messages.ts`. Remember RTL: use the `direction` helpers rather
   than `marginLeft` / `flexDirection: 'row'`.
4. **Extend the data layer in place.** Add to `src/lib/supabase/<domain>.ts`
   mirroring the web function of the same name — same table, same columns, same
   RPC. Never invent a table, column or RPC.

## What must not change

`FEATURES` is rendered by the dashboard quick-access grid, the tab bar and the
settings/about surfaces. Keeping one list is what stops the app claiming a
feature works when it does not. If a route does not exist yet, `href` stays
`null` and a companion placeholder is shown — never a link to nowhere.