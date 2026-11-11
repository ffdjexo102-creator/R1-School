# Public Presentation Sharing - R1 University

How a presentation owner publishes a deck to the open web, and how a visitor
with the link experiences it.

## The shape of the feature

> **Deployment order.** `supabase/migrations/20261110000000_presentation_public_shares.sql`
> MUST be applied before this code is deployed. The share table is the source
> of truth for "is this link live"; without it the owner API refuses to mint a
> link (it fails loudly with `Could not create the share link.` rather than
> silently falling back to a weaker scheme). Decks that were shared BEFORE the
> migration keep working through the legacy path.
>
> **Status: APPLIED.** 2026-11-10, project `R1-school`
> (`pdioqpxvgiotuhkvbchj`, production), recorded in
> `supabase_migrations.schema_migrations` as version `20261110000000`
> (`presentation_public_shares`). The schema was verified in the live
> database: table + 10 columns, PK, both FKs, both CHECKs, 3 indexes
> (token_hash UNIQUE, one-active partial UNIQUE), RLS enabled, 4
> owner-only policies, `anon` holds no privileges, `updated_at` trigger
> live. See `supabase/verification/presentation_public_shares_verify.sql`.
>
> `PRESENTATION_SHARE_SECRET` is optional but recommended: without it the
> token key falls back to `SUPABASE_SERVICE_ROLE_KEY`. Both are server-only.

### Applying the migration (reference)

Preferred (CLI, authenticated):

```bash
supabase login                                  # or: set SUPABASE_ACCESS_TOKEN
supabase link --project-ref pdioqpxvgiotuhkvbchj # R1-school (production)
supabase migration list --linked                # confirm it is PENDING
supabase db push --linked
```

If the CLI cannot be used, open the **Supabase Dashboard -> SQL Editor -> New
query**, paste the whole content of
`supabase/migrations/20261110000000_presentation_public_shares.sql` and run it.
The script is idempotent (`IF NOT EXISTS` / `DROP ... IF EXISTS` everywhere),
so re-running it is safe.

Then run `supabase/verification/presentation_public_shares_verify.sql` in the
same SQL Editor. It is read-only and reports PASS/FAIL per check (table,
constraints, indexes, RLS enabled, the four owner-only policies, the grants,
the trigger, the `fn_update_timestamp` dependency, the one-active-link
invariant and token uniqueness). It never prints a secret.

```
Owner (Studio)                         Visitor (no account)
     |                                       |
     |  Share button -> Share dialog          |
     |  POST/PUT /api/presentations/:id/share |
     |        |                              |
     |        v                              v
     |  presentation_shares row          GET /presentation/share/:token
     |  (token_hash + token_cipher)           |
     |        |                              v
     |        +--> document.sharing mirror   findSharedPresentation(token)
     |                                         |  (server side, service role)
     |                                         v
     |                                   PublicPresentationViewer
     |                                   (same stage + same playback as Present Mode)
```

## Routes

| Route | Auth | Purpose |
| --- | --- | --- |
| `GET/PUT /api/presentations/:id/share` | owner only | Read/mutate the sharing state of a deck. |
| `GET /api/shared/:token` | none (token) | Token-validated public read (used by the legacy client flows and the comment endpoints). |
| `GET /presentation/share/:token` | none (token) | **Canonical public route.** Renders the viewer. |
| `GET /s/:token` | none (token) | Legacy short link. Redirects to the canonical route. |

Both share routes are `noindex` and disallowed in `robots.txt`. The public
route never redirects to a sign-in screen.

## Token model

* The secret is **32 random bytes** (256 bits) rendered base64url - 43
  characters (`share-token-server.ts`).
* The database never stores the plaintext. `presentation_shares.token_hash`
  is `HMAC-SHA256(server key, token)` and is the lookup key; `token_cipher`
  is `AES-256-GCM(token)` so the owner can read the published link back.
* The server key is `PRESENTATION_SHARE_SECRET`, falling back to
  `SUPABASE_SERVICE_ROLE_KEY`. Both are server-only; neither ever reaches the
  browser.
* **The key must be stable.** The same key derives both the lookup hash and
  the encryption key, so rotating it invalidates every live share link and
  makes the stored ciphertext unreadable. Set `PRESENTATION_SHARE_SECRET` once
  per deployment and never rotate it.
  - Vercel: project environment variable.
  - Cloudflare Workers: `npx wrangler secret put PRESENTATION_SHARE_SECRET --config wrangler.jsonc`.
  - Local: `.dev.vars` (gitignored; see `.dev.vars.example`).
* The secret is never accepted from the client: the owner API mints it or
  recovers it from storage.
* Legacy decks (secret still inside `document.sharing.token`) are MIGRATED,
  not rotated: the published link keeps working and the plaintext finally
  leaves the document.

## Revocation and regeneration

* A deck has **at most one live link** (`presentation_shares_one_active`
  partial unique index).
* **Disable / revoke** flips the row to `status = 'revoked'` and sets the
  document mirror to `visibility = 'private'`. The lookup then matches
  nothing, so the link is dead immediately.
* **Regenerate** revokes the live row and inserts a new one with a new
  secret. The old secret is never reissued: its row stays revoked forever.
* The plaintext secret is dropped from the document on every share write, so
  the legacy lookup path cannot resurrect a revoked link either.

## Security

* RLS stays enabled on `presentation_shares` and every policy is owner-only
  (`EXISTS (SELECT 1 FROM presentations p WHERE p.id = presentation_id AND
  p.creator_id = auth.uid())`). **No anonymous policy is created.**
* Public reads happen only in the server routes, with the service-role
  client, after the token has been validated. The service key is never
  exposed to the browser.
* The public payload is stripped: `ownerId`, `sharing.token`,
  `sharing.tokenHash`, `sharing.shareId` and `sharing.revokedAt` never leave
  the server (`publicDocument`).
* The owner API is scoped by `creator_id = auth.uid()`; a non-owner gets
  `404` (no existence leak) and an anonymous caller gets `401`.
* Token resolution is rate limited (`shared-read`).
* A link holder can VIEW and navigate. They can never edit the deck, reach
  the owner's dashboard or the studio, or read another deck.

## Consistency model (what a visitor sees after the owner edits)

**Read-through, latest-saved version.** The public route resolves the
presentation row on every request (`dynamic = 'force-dynamic'`), so:

* Saving an edit does **not** invalidate the link: the save path
  (`PATCH /api/presentations/:id`) always restores the stored `sharing`
  block, and the share table is never touched by a document save.
* The visitor never sees unsaved editor state: the viewer is rendered from
  the persisted document, not from the editor's in-memory state.
* Reloading the public URL retrieves the newest persisted version.
* Revoking stops access on the next request.
* No duplicate presentation rows or snapshots are created - the share link
  always points at the one canonical `presentations` row.

## Rendering parity

The public viewer is NOT a preview. It renders through:

* `PresentationStage.tsx` - the same stage component used by Present Mode
  (`ScaledSlide` + `SlideSourceView` + `ElementView`), including the
  authored slide source layer, native elements, charts, SVG, images, video
  and audio.
* `useDeckPlayback.ts` - the same navigation lifecycle: build steps, exit
  animations before a slide change, the "no double navigation" guarantee and
  the reset of entrance animations on every slide change.
* `@/lib/presentations/motion` - the same CSS keyframe engine, so entrance,
  emphasis and exit animations keep their duration, delay, easing, order and
  repeat behaviour.
* `@/lib/presentations/transitions` - the same slide transitions, with their
  duration, direction and easing.

There is exactly **one** renderer and **one** playback engine in the app.

## Media delivery

Slide images live in the private `presentation-images` bucket and are stored
in the document as time-limited signed URLs. A signed URL is a capability:
the anonymous viewer can load it without any account, while the bucket itself
stays private and unlisted. No storage bucket is made public and no
unrestricted storage access is granted.

## Media

Images, video, audio, SVG, charts, shapes, gradients, authored HTML and
embedded media are all preserved, because they are rendered by the same
`ElementView` the editor and the export use.

## Rollback

The feature is additive. To roll it back:

```sql
DROP TABLE IF EXISTS public.presentation_shares;
```

and revert the route/dialog files. The `document.sharing` block stays
compatible with the legacy `token` field, so an older build keeps serving
the decks that were shared before the migration.
