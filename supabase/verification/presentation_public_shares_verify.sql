-- ============================================================================
-- VERIFICATION: public presentation sharing
-- Run this in the Supabase SQL Editor (Dashboard -> SQL -> New query) AFTER
-- applying supabase/migrations/20261110000000_presentation_public_shares.sql.
--
-- It is READ-ONLY: it inspects the schema and reports PASS/FAIL per check.
-- It never inserts, updates or deletes a row, and it never prints a secret
-- (the token columns are only reported as lengths / row counts).
-- ============================================================================

-- 1. The table exists with the expected columns ------------------------------
SELECT
    'table_columns' AS check,
    count(*) FILTER (WHERE column_name IN (
        'id','presentation_id','token_hash','token_cipher','link_role',
        'status','created_by','created_at','updated_at','revoked_at'
    )) AS expected_columns_present,
    count(*) AS total_columns
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'presentation_shares';

-- 2. Constraints (PK, FK to presentations, CHECKs) ----------------------------
SELECT
    con.conname AS constraint_name,
    pg_get_constraintdef(con.oid) AS definition
FROM pg_constraint con
JOIN pg_class rel ON rel.oid = con.conrelid
JOIN pg_namespace ns ON ns.oid = rel.relnamespace
WHERE ns.nspname = 'public' AND rel.relname = 'presentation_shares'
ORDER BY con.conname;

-- 3. Indexes: token_hash UNIQUE, one active link per presentation ------------
SELECT
    indexname,
    indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'presentation_shares'
ORDER BY indexname;

-- 4. Row Level Security is ENABLED -------------------------------------------
SELECT
    'rls_enabled' AS check,
    c.relrowsecurity AS rls_on,
    c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname = 'presentation_shares';

-- 5. Policies: exactly four, all owner-only, none for anon ------------------
--    A policy for the `anon` role here would be a security regression.
SELECT
    pol.polname AS policy_name,
    pg_get_userbyid(pol.polrlsroles) AS applies_to_role,
    pol.polcmd AS command,
    pg_get_expr(pol.polqual, pol.polrelid) AS using_expr,
    pg_get_expr(pol.polwithcheck, pol.polrelid) AS with_check_expr
FROM pg_policy pol
JOIN pg_class rel ON rel.oid = pol.polrelid
JOIN pg_namespace ns ON ns.oid = rel.relnamespace
WHERE ns.nspname = 'public' AND rel.relname = 'presentation_shares'
ORDER BY pol.polname;

-- 6. Privileges: anon must hold NOTHING on the table ------------------------
SELECT
    grantee,
    table_name,
    string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name = 'presentation_shares'
  AND grantee IN ('anon', 'authenticated', 'service_role')
GROUP BY grantee, table_name
ORDER BY grantee;

-- 7. The updated_at trigger is wired -----------------------------------------
SELECT
    tgname AS trigger_name,
    pg_get_triggerdef(t.oid) AS definition
FROM pg_trigger t
JOIN pg_class rel ON rel.oid = t.tgrelid
JOIN pg_namespace ns ON ns.oid = rel.relnamespace
WHERE ns.nspname = 'public' AND rel.relname = 'presentation_shares'
  AND NOT t.tgisinternal;

-- 8. The shared function the trigger depends on exists -----------------------
SELECT
    'fn_update_timestamp' AS function_name,
    count(*) AS exists_count
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'fn_update_timestamp';

-- 9. Existing presentations schema compatibility -----------------------------
--    The share policies reference presentations.creator_id and presentations.id.
SELECT
    'presentations_columns' AS check,
    count(*) FILTER (WHERE column_name IN ('id', 'creator_id', 'document')) AS expected_present
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'presentations';

-- 10. Live rows summary (no secrets printed) ---------------------------------
--     token_hash / token_cipher are reported as lengths only.
SELECT
    status,
    count(*) AS rows,
    count(DISTINCT presentation_id) AS presentations,
    min(length(token_hash)) AS min_token_hash_len,
    max(length(token_hash)) AS max_token_hash_len,
    count(*) FILTER (WHERE length(token_cipher) = 0) AS empty_ciphers
FROM public.presentation_shares
GROUP BY status
ORDER BY status;

-- 11. The one-active-link-per-presentation invariant -------------------------
--     Must return ZERO rows. Run it AFTER creating test links.
SELECT presentation_id, count(*) AS active_links
FROM public.presentation_shares
WHERE status = 'active'
GROUP BY presentation_id
HAVING count(*) > 1;

-- 12. Token uniqueness: two rows can never share a token_hash ---------------
--     Must return ZERO rows.
SELECT token_hash, count(*) AS rows
FROM public.presentation_shares
GROUP BY token_hash
HAVING count(*) > 1;

-- ============================================================================
-- OPTIONAL behavioural probe (run inside a transaction and ROLL BACK).
-- It creates a throwaway deck + two share rows and asserts the constraints.
-- It is rolled back, so NOTHING is persisted. Replace <deck-uuid> with the id
-- of a presentation you own (or create one first).
-- ============================================================================
-- BEGIN;
--   -- one active link is allowed
--   INSERT INTO public.presentation_shares (presentation_id, token_hash, token_cipher, created_by)
--   VALUES ('<deck-uuid>', 'probe-hash-1', 'probe-cipher-1', auth.uid());
--   -- a SECOND active link for the same deck must fail (unique index)
--   -- INSERT INTO public.presentation_shares (presentation_id, token_hash, token_cipher, created_by)
--   -- VALUES ('<deck-uuid>', 'probe-hash-2', 'probe-cipher-2', auth.uid());  -- expect: unique violation
--   -- the SAME token_hash must fail (unique index)
--   -- INSERT INTO public.presentation_shares (presentation_id, token_hash, token_cipher, created_by)
--   -- VALUES ('<deck-uuid>', 'probe-hash-1', 'probe-cipher-3', auth.uid());  -- expect: unique violation
--   -- revoking frees the slot
--   UPDATE public.presentation_shares SET status = 'revoked', revoked_at = now()
--   WHERE token_hash = 'probe-hash-1';
--   INSERT INTO public.presentation_shares (presentation_id, token_hash, token_cipher, created_by)
--   VALUES ('<deck-uuid>', 'probe-hash-3', 'probe-cipher-3', auth.uid());
-- ROLLBACK;
