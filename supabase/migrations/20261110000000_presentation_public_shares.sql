-- ============================================================================
-- R1 PRESENTATION STUDIO: PUBLIC PRESENTATION SHARING (additive)
-- ----------------------------------------------------------------------------
-- A dedicated, narrowly scoped table for the public share links of a
-- presentation. It is ADDITIVE: the existing `presentations` row, its
-- document JSONB and every existing policy stay exactly as they are.
--
-- Why a table at all?
--   * The public secret is never stored in the clear. The row keeps
--     `token_hash` (HMAC-SHA256 of the secret) for lookups and
--     `token_cipher` (AES-256-GCM ciphertext, server key only) so the OWNER
--     can still read back the link they already published.
--   * Revocation and regeneration are first class rows with timestamps
--     instead of a mutable field on a JSONB blob.
--   * The public read path can be scoped to exactly one row, so a revoked
--     link stops working immediately and can never be reused.
--
-- Security model
--   * RLS is ENABLED and every policy is owner-only (the deck's creator).
--     There is deliberately NO anon/authenticated read policy for anonymous
--     visitors: public access is resolved SERVER SIDE (service role) after
--     the token has been validated, exactly like the existing
--     `/api/shared/[token]` endpoints.
--   * The service-role key is never exposed to the browser.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.presentation_shares (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    presentation_id UUID NOT NULL REFERENCES public.presentations(id) ON DELETE CASCADE,
    -- HMAC-SHA256 of the public secret (hex). Unique: a secret identifies
    -- exactly one share link, forever.
    token_hash TEXT NOT NULL,
    -- AES-256-GCM ciphertext of the public secret, so the owner can copy the
    -- link again without the plaintext ever touching the database.
    token_cipher TEXT NOT NULL,
    -- What a holder of the link may do with the deck.
    link_role TEXT NOT NULL DEFAULT 'view'
        CHECK (link_role IN ('view', 'comment', 'edit')),
    -- 'active' = the link works. 'revoked' = the link is dead for good.
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'revoked')),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at TIMESTAMPTZ
);

-- A secret belongs to exactly one share row, forever.
CREATE UNIQUE INDEX IF NOT EXISTS idx_presentation_shares_token_hash
    ON public.presentation_shares (token_hash);

-- At most ONE live link per presentation. Regenerating revokes the old row
-- first and inserts the new one, so the invariant holds at every instant.
CREATE UNIQUE INDEX IF NOT EXISTS idx_presentation_shares_one_active
    ON public.presentation_shares (presentation_id)
    WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_presentation_shares_presentation
    ON public.presentation_shares (presentation_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- Row Level Security: owner-only, exactly like `presentations`.
-- No anonymous policy is created - public reads go through the service role
-- in the server routes, after the token has been validated.
-- ----------------------------------------------------------------------------
ALTER TABLE public.presentation_shares ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "presentation_shares_select_own" ON public.presentation_shares;
CREATE POLICY "presentation_shares_select_own" ON public.presentation_shares
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "presentation_shares_insert_own" ON public.presentation_shares;
CREATE POLICY "presentation_shares_insert_own" ON public.presentation_shares
    FOR INSERT TO authenticated
    WITH CHECK (
        created_by = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "presentation_shares_update_own" ON public.presentation_shares;
CREATE POLICY "presentation_shares_update_own" ON public.presentation_shares
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "presentation_shares_delete_own" ON public.presentation_shares;
CREATE POLICY "presentation_shares_delete_own" ON public.presentation_shares
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    );

-- ----------------------------------------------------------------------------
-- updated_at trigger (reuses the project's shared function)
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_presentation_shares_updated_at ON public.presentation_shares;
CREATE TRIGGER trg_presentation_shares_updated_at
    BEFORE UPDATE ON public.presentation_shares
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- ----------------------------------------------------------------------------
-- Grants: the table is owner-only, so `anon` gets NOTHING at all.
--
-- RLS already makes an anonymous SELECT return zero rows, but the project
-- convention (see 20260815000004_reapply_security_revokes.sql) is to make the
-- privilege posture explicit as well: even if RLS were ever disabled by
-- mistake, the anonymous role could not read a single share row.
--
-- `service_role` is deliberately NOT revoked: the public read path resolves
-- the secret with the service client AFTER validating the token.
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.presentation_shares FROM anon;
REVOKE ALL ON public.presentation_shares FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.presentation_shares TO authenticated;

-- ----------------------------------------------------------------------------
-- Rollback (documented, NOT executed automatically):
--   DROP TABLE IF EXISTS public.presentation_shares;
-- ----------------------------------------------------------------------------
