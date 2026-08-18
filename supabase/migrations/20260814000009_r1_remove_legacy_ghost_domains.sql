-- ============================================================================
-- 20260814000009: remove legacy ghost domains (canonical reconciliation)
--
-- WHY (proven against the live database):
--   Migration 0004 seeded 59 r1_domains rows (short-form slugs). Migration
--   0005 then seeded the 40 CANONICAL domains (long-form registry slugs) with
--   full content, and 0006 deduplicated only EXACT-slug duplicates. The 19
--   short-form rows were never re-homed: they have no stages, no levels, no
--   skills, no questions (verified live: 0 in every content table) and the
--   app already renders them as ghost "coming-soon" cards.
--
--   THIS MIGRATION deletes ONLY those 19 legacy slugs, and ONLY rows with
--   ZERO dependents in every child table. Any row that somehow accumulated
--   attempts/placements/paths/profiles/progress is preserved (with a NOTICE)
--   so no learner data is ever destroyed. Canonical domain rows are never
--   touched (their slugs are not in the target list).
--
-- Desired final state: 40 canonical domains, 0 ghost/duplicate rows,
-- exactly one card per canonical domain.
-- ============================================================================

DO $$
DECLARE
    v_targets TEXT[] := ARRAY[
        'ai-machine-learning',
        'astronomy-space-science',
        'business-entrepreneurship',
        'culinary-arts-food-science',
        'data-science-statistics',
        'education-teaching',
        'electronics-electrical-engineering',
        'finance-accounting',
        'general-knowledge-interdisciplinary',
        'languages-linguistics',
        'literature-writing',
        'manufacturing-industrial-technology',
        'media-communication',
        'medicine-health-sciences',
        'political-science-civics',
        'robotics-automation',
        'skilled-trades-craftsmanship',
        'sports-science-physical-performance',
        'visual-arts-design'
    ];
    v_row RECORD;
    v_kept INT := 0;
    v_deleted INT := 0;
BEGIN
    FOR v_row IN
        SELECT id, slug FROM public.r1_domains
        WHERE slug = ANY (v_targets)
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM public.r1_domain_stages s WHERE s.domain_id = v_row.id
        ) AND NOT EXISTS (
            SELECT 1 FROM public.r1_domain_levels l WHERE l.domain_id = v_row.id
        ) AND NOT EXISTS (
            SELECT 1 FROM public.r1_domain_skills k WHERE k.domain_id = v_row.id
        ) AND NOT EXISTS (
            SELECT 1 FROM public.r1_assessment_questions q WHERE q.domain_id = v_row.id
        ) AND NOT EXISTS (
            SELECT 1 FROM public.r1_assessment_attempts a WHERE a.domain_id = v_row.id
        ) AND NOT EXISTS (
            SELECT 1 FROM public.r1_learner_profiles p WHERE p.domain_id = v_row.id
        ) AND NOT EXISTS (
            SELECT 1 FROM public.r1_learner_placements pl WHERE pl.domain_id = v_row.id
        ) AND NOT EXISTS (
            SELECT 1 FROM public.r1_learning_paths pa WHERE pa.domain_id = v_row.id
        ) AND NOT EXISTS (
            SELECT 1 FROM public.r1_learner_progress_events e WHERE e.domain_id = v_row.id
        ) THEN
            DELETE FROM public.r1_domains WHERE id = v_row.id;
            v_deleted := v_deleted + 1;
        ELSE
            RAISE NOTICE 'PRESERVED ghost domain % (%), it has dependent records', v_row.slug, v_row.id;
            v_kept := v_kept + 1;
        END IF;
    END LOOP;

    RAISE NOTICE 'r1 ghost reconciliation: deleted %, preserved %', v_deleted, v_kept;
END;
$$;