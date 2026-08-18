-- ============================================================================
-- R1 SCHOOL — Migration 20260814000001: R1 Native Learning Engine
--
-- Deterministic, data-driven assessment → profile → placement → learning-path
-- system. The R1 engine (Typescript, src/lib/r1) reads this schema and always
-- computes Stage / Level / learner profile itself; the LLM is only ever used
-- as a teacher afterwards. Purely additive — no existing tables are altered
-- except profiles (two onboarding columns).
--
-- Tables:
--   r1_domains            domain configuration (weights, dimension config)
--   r1_domain_stages      stages per domain (e.g. Foundations, Algebra, ...)
--   r1_domain_levels      levels per stage
--   r1_domain_skills      skills per (stage, level)
--   r1_assessment_questions  the diagnostic item bank (per domain)
--   r1_assessment_attempts   one diagnostic run per (user, domain)
--   r1_assessment_responses  per-question signals (answer, timing, attempts,
--                            self-reported confidence)
--   r1_assessment_scores     computed dimension scores per attempt
--   r1_learner_profiles      merged dimension profile per (user, domain)
--   r1_learner_placements    persisted Stage + Level + mastery + strategy
--   r1_learning_paths        recommended skill sequence
--   r1_learner_progress_events  continuous adaptation events (EMA updates)
-- ============================================================================

-- ── Onboarding flags on profiles ───────────────────────────────────────────
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS r1_onboarded BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS r1_onboarded_at TIMESTAMPTZ;

-- ============================================================================
-- 1. DOMAIN CONFIGURATION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.r1_domains (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(80) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    icon VARCHAR(20) NOT NULL DEFAULT 'book',
    color VARCHAR(20) NOT NULL DEFAULT '#3b82f6',
    description TEXT NOT NULL DEFAULT '',
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMENT ON TABLE public.r1_domains IS
'R1 domains. config carries engine knobs, e.g. {"dimensions": {...}} weights.';

CREATE TABLE IF NOT EXISTS public.r1_domain_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    stage_number SMALLINT NOT NULL CHECK (stage_number BETWEEN 1 AND 12),
    title VARCHAR(120) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    criteria JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (domain_id, stage_number)
);

CREATE TABLE IF NOT EXISTS public.r1_domain_levels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    stage_number SMALLINT NOT NULL,
    level_number SMALLINT NOT NULL CHECK (level_number BETWEEN 1 AND 8),
    title VARCHAR(120) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    UNIQUE (domain_id, stage_number, level_number)
);

CREATE TABLE IF NOT EXISTS public.r1_domain_skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    stage_number SMALLINT NOT NULL,
    level_number SMALLINT NOT NULL CHECK (level_number BETWEEN 1 AND 8),
    code VARCHAR(60) NOT NULL,
    name VARCHAR(140) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    UNIQUE (domain_id, code),
    UNIQUE (domain_id, stage_number, level_number, code)
);

-- ============================================================================
-- 2. DIAGNOSTIC ITEM BANK
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.r1_assessment_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    stage_number SMALLINT NOT NULL,
    level_number SMALLINT NOT NULL CHECK (level_number BETWEEN 1 AND 8),
    skill_code VARCHAR(60) NOT NULL,
    difficulty SMALLINT NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5),
    question_type VARCHAR(30) NOT NULL DEFAULT 'multiple_choice',
    prompt TEXT NOT NULL,
    options JSONB NOT NULL DEFAULT '[]'::jsonb,
    correct_answer JSONB NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    scoring_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT r1_q_domain_skill_unique UNIQUE (domain_id, skill_code),
    CONSTRAINT r1_q_domain_skill_fk FOREIGN KEY (domain_id, skill_code)
        REFERENCES public.r1_domain_skills(domain_id, code) ON DELETE CASCADE
);

COMMENT ON TABLE public.r1_assessment_questions IS
'Deterministic diagnostic items. correct_answer stores the canonical answer
(multiple_choice: option index; true_false: boolean). scoring_metadata carries
dimension weights + time_limit_seconds + confidence flags used by the engine.';

-- Idempotent guard: if this migration was previously applied with a partially
-- committed state (table created before the seed insert failed), make sure the
-- unique constraint backing `ON CONFLICT (domain_id, skill_code)` exists.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'r1_q_domain_skill_unique'
          AND conrelid = 'public.r1_assessment_questions'::regclass
    ) THEN
        ALTER TABLE public.r1_assessment_questions
            ADD CONSTRAINT r1_q_domain_skill_unique UNIQUE (domain_id, skill_code);
    END IF;
END $$;

-- ============================================================================
-- 3. ASSESSMENT RUNS & SIGNALS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.r1_assessment_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'in_progress'
        CHECK (status IN ('in_progress', 'completed', 'abandoned')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_r1_attempts_user_domain
    ON public.r1_assessment_attempts (user_id, domain_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.r1_assessment_responses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id UUID NOT NULL REFERENCES public.r1_assessment_attempts(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES public.r1_assessment_questions(id) ON DELETE CASCADE,
    user_answer JSONB NOT NULL,
    is_correct BOOLEAN NOT NULL,
    response_time_ms INTEGER,
    attempts_count SMALLINT NOT NULL DEFAULT 1,
    confidence SMALLINT CHECK (confidence BETWEEN 1 AND 5),
    answered_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (attempt_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_r1_responses_attempt
    ON public.r1_assessment_responses (attempt_id);

CREATE TABLE IF NOT EXISTS public.r1_assessment_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id UUID NOT NULL REFERENCES public.r1_assessment_attempts(id) ON DELETE CASCADE,
    dimension_code VARCHAR(60) NOT NULL,
    score NUMERIC(6, 2) NOT NULL CHECK (score BETWEEN 0 AND 100),
    UNIQUE (attempt_id, dimension_code)
);
CREATE INDEX IF NOT EXISTS idx_r1_scores_attempt
    ON public.r1_assessment_scores (attempt_id);

-- ============================================================================
-- 4. LEARNER STATE (PROFILE / PLACEMENT / PATH)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.r1_learner_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    dimensions JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, domain_id)
);
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_r1_profiles_updated_at'
          AND tgrelid = 'public.r1_learner_profiles'::regclass
    ) THEN
        CREATE TRIGGER trg_r1_profiles_updated_at BEFORE UPDATE ON public.r1_learner_profiles
            FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.r1_learner_placements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    stage_number SMALLINT NOT NULL CHECK (stage_number BETWEEN 1 AND 12),
    level_number SMALLINT NOT NULL CHECK (level_number BETWEEN 1 AND 8),
    mastery_pct NUMERIC(5, 2) NOT NULL CHECK (mastery_pct BETWEEN 0 AND 100),
    strategy JSONB NOT NULL DEFAULT '{}'::jsonb,
    path JSONB NOT NULL DEFAULT '{}'::jsonb,
    placed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, domain_id)
);
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_r1_placements_updated_at'
          AND tgrelid = 'public.r1_learner_placements'::regclass
    ) THEN
        CREATE TRIGGER trg_r1_placements_updated_at BEFORE UPDATE ON public.r1_learner_placements
            FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.r1_learning_paths (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    skill_code VARCHAR(60) NOT NULL,
    position SMALLINT NOT NULL DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'recommended'
        CHECK (status IN ('recommended', 'in_progress', 'mastered', 'skipped')),
    UNIQUE (user_id, domain_id, skill_code)
);
CREATE INDEX IF NOT EXISTS idx_r1_paths_user_domain
    ON public.r1_learning_paths (user_id, domain_id, position);

CREATE TABLE IF NOT EXISTS public.r1_learner_progress_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    dimension_code VARCHAR(60) NOT NULL,
    value NUMERIC(6, 2) NOT NULL CHECK (value BETWEEN 0 AND 100),
    source VARCHAR(40) NOT NULL DEFAULT 'lesson',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_r1_progress_events_user_domain
    ON public.r1_learner_progress_events (user_id, domain_id, created_at);

-- ============================================================================
-- 5. ROW LEVEL SECURITY (owner-scoped, staff read-only)
-- ============================================================================
ALTER TABLE public.r1_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_domain_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_domain_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_domain_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_assessment_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_assessment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_assessment_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_assessment_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_learner_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_learner_placements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_learning_paths ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_learner_progress_events ENABLE ROW LEVEL SECURITY;

-- Config / item bank: readable by all authenticated users, mutable only by staff.
DROP POLICY IF EXISTS r1_domains_read ON public.r1_domains;
CREATE POLICY r1_domains_read ON public.r1_domains FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS r1_domains_staff_write ON public.r1_domains;
CREATE POLICY r1_domains_staff_write ON public.r1_domains FOR ALL TO authenticated
    USING (public.is_admin() OR public.is_teacher()) WITH CHECK (public.is_admin() OR public.is_teacher());
DROP POLICY IF EXISTS r1_stages_read ON public.r1_domain_stages;
CREATE POLICY r1_stages_read ON public.r1_domain_stages FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS r1_stages_staff_write ON public.r1_domain_stages;
CREATE POLICY r1_stages_staff_write ON public.r1_domain_stages FOR ALL TO authenticated
    USING (public.is_admin() OR public.is_teacher()) WITH CHECK (public.is_admin() OR public.is_teacher());
DROP POLICY IF EXISTS r1_levels_read ON public.r1_domain_levels;
CREATE POLICY r1_levels_read ON public.r1_domain_levels FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS r1_levels_staff_write ON public.r1_domain_levels;
CREATE POLICY r1_levels_staff_write ON public.r1_domain_levels FOR ALL TO authenticated
    USING (public.is_admin() OR public.is_teacher()) WITH CHECK (public.is_admin() OR public.is_teacher());
DROP POLICY IF EXISTS r1_skills_read ON public.r1_domain_skills;
CREATE POLICY r1_skills_read ON public.r1_domain_skills FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS r1_skills_staff_write ON public.r1_domain_skills;
CREATE POLICY r1_skills_staff_write ON public.r1_domain_skills FOR ALL TO authenticated
    USING (public.is_admin() OR public.is_teacher()) WITH CHECK (public.is_admin() OR public.is_teacher());
DROP POLICY IF EXISTS r1_questions_read ON public.r1_assessment_questions;
CREATE POLICY r1_questions_read ON public.r1_assessment_questions FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS r1_questions_staff_write ON public.r1_assessment_questions;
CREATE POLICY r1_questions_staff_write ON public.r1_assessment_questions FOR ALL TO authenticated
    USING (public.is_admin() OR public.is_teacher()) WITH CHECK (public.is_admin() OR public.is_teacher());

-- Attempts / responses / scores: full owner control, staff read-only.
DROP POLICY IF EXISTS r1_attempts_owner ON public.r1_assessment_attempts;
CREATE POLICY r1_attempts_owner ON public.r1_assessment_attempts FOR ALL TO authenticated
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS r1_attempts_staff_read ON public.r1_assessment_attempts;
CREATE POLICY r1_attempts_staff_read ON public.r1_assessment_attempts FOR SELECT TO authenticated
    USING (public.is_admin() OR public.is_teacher());
DROP POLICY IF EXISTS r1_responses_owner ON public.r1_assessment_responses;
CREATE POLICY r1_responses_owner ON public.r1_assessment_responses FOR ALL TO authenticated
    USING (attempt_id IN (SELECT id FROM public.r1_assessment_attempts WHERE user_id = auth.uid()))
    WITH CHECK (attempt_id IN (SELECT id FROM public.r1_assessment_attempts WHERE user_id = auth.uid()));
DROP POLICY IF EXISTS r1_responses_staff_read ON public.r1_assessment_responses;
CREATE POLICY r1_responses_staff_read ON public.r1_assessment_responses FOR SELECT TO authenticated
    USING (public.is_admin() OR public.is_teacher());
DROP POLICY IF EXISTS r1_scores_owner ON public.r1_assessment_scores;
CREATE POLICY r1_scores_owner ON public.r1_assessment_scores FOR ALL TO authenticated
    USING (attempt_id IN (SELECT id FROM public.r1_assessment_attempts WHERE user_id = auth.uid()))
    WITH CHECK (attempt_id IN (SELECT id FROM public.r1_assessment_attempts WHERE user_id = auth.uid()));
DROP POLICY IF EXISTS r1_scores_staff_read ON public.r1_assessment_scores;
CREATE POLICY r1_scores_staff_read ON public.r1_assessment_scores FOR SELECT TO authenticated
    USING (public.is_admin() OR public.is_teacher());

-- Learner state: owner-scoped.
DROP POLICY IF EXISTS r1_profiles_owner ON public.r1_learner_profiles;
CREATE POLICY r1_profiles_owner ON public.r1_learner_profiles FOR ALL TO authenticated
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS r1_profiles_staff_read ON public.r1_learner_profiles;
CREATE POLICY r1_profiles_staff_read ON public.r1_learner_profiles FOR SELECT TO authenticated
    USING (public.is_admin() OR public.is_teacher());
DROP POLICY IF EXISTS r1_placements_owner ON public.r1_learner_placements;
CREATE POLICY r1_placements_owner ON public.r1_learner_placements FOR ALL TO authenticated
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS r1_placements_staff_read ON public.r1_learner_placements;
CREATE POLICY r1_placements_staff_read ON public.r1_learner_placements FOR SELECT TO authenticated
    USING (public.is_admin() OR public.is_teacher());
DROP POLICY IF EXISTS r1_paths_owner ON public.r1_learning_paths;
CREATE POLICY r1_paths_owner ON public.r1_learning_paths FOR ALL TO authenticated
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS r1_paths_staff_read ON public.r1_learning_paths;
CREATE POLICY r1_paths_staff_read ON public.r1_learning_paths FOR SELECT TO authenticated
    USING (public.is_admin() OR public.is_teacher());
DROP POLICY IF EXISTS r1_events_owner ON public.r1_learner_progress_events;
CREATE POLICY r1_events_owner ON public.r1_learner_progress_events FOR ALL TO authenticated
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS r1_events_staff_read ON public.r1_learner_progress_events;
CREATE POLICY r1_events_staff_read ON public.r1_learner_progress_events FOR SELECT TO authenticated
    USING (public.is_admin() OR public.is_teacher());

-- ============================================================================
-- 6. SEED DATA — Domains, Stages, Levels, Skills
-- ============================================================================
INSERT INTO public.r1_domains (slug, name, icon, color, description, config) VALUES
('mathematics', 'Mathematics', 'Σ', '#3b82f6',
 'Numbers, algebra, geometry and data — the language of exact reasoning.',
 '{"dimensions": {"knowledge": 1.0, "reasoning": 1.2, "accuracy": 1.0, "learning_speed": 0.9, "focus": 0.8, "persistence": 0.8, "confidence": 0.7, "memory": 0.9, "adaptability": 0.8, "independence": 0.7, "curiosity": 0.6}, "stage_mastery": 70, "levels_per_stage": 4}'),
('physics', 'Physics', '⚛', '#8b5cf6',
 'Motion, energy, waves and electricity — how the physical world works.',
 '{"dimensions": {"knowledge": 1.0, "reasoning": 1.2, "accuracy": 0.9, "learning_speed": 0.9, "focus": 0.9, "persistence": 0.8, "confidence": 0.7, "memory": 0.9, "adaptability": 0.8, "independence": 0.7, "curiosity": 0.8}, "stage_mastery": 70, "levels_per_stage": 4}'),
('chemistry', 'Chemistry', '⚗', '#10b981',
 'Matter, atoms and reactions — the science of substances and change.',
 '{"dimensions": {"knowledge": 1.0, "reasoning": 1.1, "accuracy": 1.0, "learning_speed": 0.9, "focus": 0.8, "persistence": 0.9, "confidence": 0.7, "memory": 1.1, "adaptability": 0.7, "independence": 0.7, "curiosity": 0.7}, "stage_mastery": 70, "levels_per_stage": 4}')
ON CONFLICT (slug) DO NOTHING;

WITH d AS (SELECT id, slug FROM public.r1_domains)
INSERT INTO public.r1_domain_stages (domain_id, stage_number, title, description) VALUES
((SELECT id FROM d WHERE slug = 'mathematics'), 1, 'Foundations', 'Core arithmetic: numbers, fractions, negatives and order of operations.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 2, 'Algebra', 'Expressions, equations, inequalities and the start of functions.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 3, 'Geometry & Data', 'Shapes, measurement, ratios and statistics.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 4, 'Advanced', 'Capstone reasoning beyond the standard track.'),
((SELECT id FROM d WHERE slug = 'physics'), 1, 'Motion', 'Speed, velocity, acceleration and Newton''s laws.'),
((SELECT id FROM d WHERE slug = 'physics'), 2, 'Energy', 'Work, energy forms and conservation.'),
((SELECT id FROM d WHERE slug = 'physics'), 3, 'Waves & Electricity', 'Wave behaviour, sound, light and basic circuits.'),
((SELECT id FROM d WHERE slug = 'physics'), 4, 'Advanced', 'Capstone reasoning beyond the standard track.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 1, 'Matter', 'States of matter, mixtures and physical vs chemical change.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 2, 'Atoms', 'Atomic structure, the periodic table, bonding and formulas.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 3, 'Reactions', 'Reaction types, balancing, moles and stoichiometry.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 4, 'Advanced', 'Capstone reasoning beyond the standard track.')
ON CONFLICT (domain_id, stage_number) DO NOTHING;

WITH d AS (SELECT id, slug FROM public.r1_domains)
INSERT INTO public.r1_domain_levels (domain_id, stage_number, level_number, title, description)
SELECT dd.id, s.stage_number, lv, lv || '.', 'Level ' || lv || ' within stage ' || s.stage_number
FROM d dd
JOIN public.r1_domain_stages s ON s.domain_id = dd.id
CROSS JOIN generate_series(1, 4) AS lv
ON CONFLICT DO NOTHING;

WITH d AS (SELECT id, slug FROM public.r1_domains)
INSERT INTO public.r1_domain_skills (domain_id, stage_number, level_number, code, name, description) VALUES
-- Mathematics ────────────────────────────────────────────────────────────────
((SELECT id FROM d WHERE slug = 'mathematics'), 1, 1, 'math-arithmetic-basics', 'Arithmetic Basics', 'Addition, subtraction, multiplication and division of whole numbers.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 1, 2, 'math-fractions-decimals', 'Fractions & Decimals', 'Converting, comparing and operating with fractions and decimals.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 1, 3, 'math-negative-numbers', 'Negative Numbers', 'Working with signed numbers on the number line.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 1, 4, 'math-order-of-operations', 'Order of Operations', 'Applying PEMDAS and evaluating multi-step expressions.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 2, 1, 'math-linear-expressions', 'Linear Expressions', 'Simplifying and evaluating linear algebraic expressions.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 2, 2, 'math-solving-equations', 'Solving Equations', 'Solving linear equations in one variable.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 2, 3, 'math-inequalities', 'Inequalities', 'Solving and graphing linear inequalities.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 2, 4, 'math-functions-basics', 'Functions Basics', 'Function notation, inputs and outputs, and simple graphs.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 3, 1, 'math-geometry-shapes', 'Geometry Shapes', 'Angles, triangles and basic polygon properties.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 3, 2, 'math-area-perimeter', 'Area & Perimeter', 'Computing area and perimeter of common figures.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 3, 3, 'math-ratios-proportions', 'Ratios & Proportions', 'Solving problems with ratios, rates and proportions.'),
((SELECT id FROM d WHERE slug = 'mathematics'), 3, 4, 'math-data-statistics', 'Data & Statistics', 'Mean, median, mode and interpreting data sets.'),
-- Physics ────────────────────────────────────────────────────────────────────
((SELECT id FROM d WHERE slug = 'physics'), 1, 1, 'phy-speed-velocity', 'Speed & Velocity', 'Distance, speed and the vector nature of velocity.'),
((SELECT id FROM d WHERE slug = 'physics'), 1, 2, 'phy-acceleration', 'Acceleration', 'Rate of change of velocity and motion graphs.'),
((SELECT id FROM d WHERE slug = 'physics'), 1, 3, 'phy-forces-basics', 'Forces Basics', 'Net force, friction and free-body reasoning.'),
((SELECT id FROM d WHERE slug = 'physics'), 1, 4, 'phy-newton-laws', 'Newton''s Laws', 'Applying the three laws of motion to real situations.'),
((SELECT id FROM d WHERE slug = 'physics'), 2, 1, 'phy-work-energy', 'Work & Energy', 'Work, kinetic energy and the work–energy relationship.'),
((SELECT id FROM d WHERE slug = 'physics'), 2, 2, 'phy-kinetic-potential', 'Kinetic & Potential', 'Gravitational potential energy and energy transformations.'),
((SELECT id FROM d WHERE slug = 'physics'), 2, 3, 'phy-conservation-energy', 'Conservation of Energy', 'Energy conservation in closed systems.'),
((SELECT id FROM d WHERE slug = 'physics'), 2, 4, 'phy-power', 'Power', 'Rate of doing work and power calculations.'),
((SELECT id FROM d WHERE slug = 'physics'), 3, 1, 'phy-wave-properties', 'Wave Properties', 'Wavelength, frequency, amplitude and wave speed.'),
((SELECT id FROM d WHERE slug = 'physics'), 3, 2, 'phy-sound-light', 'Sound & Light', 'Properties and behaviour of sound and light waves.'),
((SELECT id FROM d WHERE slug = 'physics'), 3, 3, 'phy-circuits-basics', 'Circuits Basics', 'Series and parallel circuits and current flow.'),
((SELECT id FROM d WHERE slug = 'physics'), 3, 4, 'phy-ohm-law', 'Ohm''s Law', 'Voltage, current and resistance relationships.'),
-- Chemistry ──────────────────────────────────────────────────────────────────
((SELECT id FROM d WHERE slug = 'chemistry'), 1, 1, 'che-states-matter', 'States of Matter', 'Solids, liquids and gases and particle behaviour.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 1, 2, 'che-mixtures-solutions', 'Mixtures & Solutions', 'Separating mixtures and understanding solutions.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 1, 3, 'che-physical-chemical-changes', 'Physical vs Chemical Change', 'Distinguishing physical and chemical changes.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 1, 4, 'che-density', 'Density', 'Mass, volume and density relationships.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 2, 1, 'che-atomic-structure', 'Atomic Structure', 'Protons, neutrons, electrons and atomic number.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 2, 2, 'che-periodic-table', 'Periodic Table', 'Groups, periods and element organisation.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 2, 3, 'che-bonding', 'Bonding', 'Ionic and covalent bonds and electron transfer.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 2, 4, 'che-chemical-formulas', 'Chemical Formulas', 'Reading and writing chemical formulas.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 3, 1, 'che-reaction-types', 'Reaction Types', 'Synthesis, decomposition and displacement reactions.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 3, 2, 'che-balancing-equations', 'Balancing Equations', 'Conservation of mass when balancing reactions.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 3, 3, 'che-mole-concepts', 'Mole Concepts', 'The mole, molar mass and Avogadro''s number.'),
((SELECT id FROM d WHERE slug = 'chemistry'), 3, 4, 'che-stoichiometry', 'Stoichiometry', 'Quantitative relationships in reactions.')
ON CONFLICT (domain_id, code) DO NOTHING;

-- ============================================================================
-- 7. SEED DATA — Diagnostic questions (one per skill, deterministic)
-- ============================================================================
-- scoring_metadata.dimensions: weights on which R1 dimensions each item informs.
WITH d AS (SELECT id, slug FROM public.r1_domains)
INSERT INTO public.r1_assessment_questions
    (domain_id, stage_number, level_number, skill_code, difficulty, question_type, prompt, options, correct_answer, explanation, scoring_metadata)
VALUES
-- ── Mathematics ─────────────────────────────────────────────────────────────
((SELECT id FROM d WHERE slug = 'mathematics'), 1, 1, 'math-arithmetic-basics', 1, 'multiple_choice',
 'What is 48 ÷ 6 × 2?',
 '["4", "8", "16", "24"]', '1',
 'Division and multiplication have equal precedence and are evaluated left to right: 48 ÷ 6 = 8, then 8 × 2 = 16.',
 '{"time_limit_seconds": 30, "dimensions": {"knowledge": 1.0, "accuracy": 1.0, "learning_speed": 0.6}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 1, 2, 'math-fractions-decimals', 1, 'multiple_choice',
 'Which is the largest?',
 '["0.35", "3/8", "0.4", "1/3"]', '2',
 '0.4 = 0.400, 3/8 = 0.375, 1/3 ≈ 0.333, 0.35 = 0.350. So 0.4 is the largest.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.7, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 1, 3, 'math-negative-numbers', 2, 'multiple_choice',
 'What is −7 − (−3)?',
 '["−10", "−4", "4", "10"]', '1',
 'Subtracting a negative is the same as adding: −7 + 3 = −4.',
 '{"time_limit_seconds": 30, "dimensions": {"knowledge": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 1, 4, 'math-order-of-operations', 2, 'multiple_choice',
 'Evaluate: 3 + 4 × 2²',
 '["14", "19", "28", "46"]', '1',
 'Exponent first: 2² = 4; multiply: 4 × 4 = 16; add: 3 + 16 = 19.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.8, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 2, 1, 'math-linear-expressions', 2, 'multiple_choice',
 'Simplify: 3(x + 2) − x',
 '["2x + 6", "2x + 2", "3x + 6", "x + 6"]', '0',
 'Distribute: 3x + 6 − x = 2x + 6.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.9, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 2, 2, 'math-solving-equations', 3, 'multiple_choice',
 'Solve for x: 2x − 5 = 11',
 '["3", "6", "8", "16"]', '2',
 'Add 5 to both sides: 2x = 16; divide by 2: x = 8.',
 '{"time_limit_seconds": 45, "dimensions": {"knowledge": 1.0, "reasoning": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 2, 3, 'math-inequalities', 3, 'multiple_choice',
 'Solve: −3x > 9',
 '["x > −3", "x < −3", "x > 3", "x < 3"]', '1',
 'Dividing by a negative flips the inequality: x < −3.',
 '{"time_limit_seconds": 45, "dimensions": {"knowledge": 1.0, "reasoning": 1.0, "adaptability": 0.7}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 2, 4, 'math-functions-basics', 3, 'multiple_choice',
 'If f(x) = 3x − 1, what is f(4)?',
 '["7", "11", "12", "13"]', '1',
 'f(4) = 3(4) − 1 = 12 − 1 = 11.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.8, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 3, 1, 'math-geometry-shapes', 3, 'multiple_choice',
 'The angles of a triangle are 50° and 60°. What is the third angle?',
 '["50°", "60°", "70°", "80°"]', '2',
 'Angles in a triangle sum to 180°: 180 − 50 − 60 = 70°.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 3, 2, 'math-area-perimeter', 3, 'multiple_choice',
 'A rectangle is 7 cm long and 5 cm wide. What is its perimeter?',
 '["12 cm", "24 cm", "35 cm", "48 cm"]', '1',
 'Perimeter = 2 × (7 + 5) = 24 cm.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "accuracy": 1.0, "learning_speed": 0.6}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 3, 3, 'math-ratios-proportions', 4, 'multiple_choice',
 'A recipe needs 3 cups of flour for 12 cookies. How much flour for 30 cookies?',
 '["5.5 cups", "6 cups", "7.5 cups", "9 cups"]', '2',
 'Ratio is 3:12 = 1:4, so for 30 cookies: 30 ÷ 4 = 7.5 cups.',
 '{"time_limit_seconds": 50, "dimensions": {"knowledge": 1.0, "reasoning": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'mathematics'), 3, 4, 'math-data-statistics', 4, 'multiple_choice',
 'What is the mean of 4, 8, 12 and 16?',
 '["8", "10", "12", "14"]', '1',
 'Sum = 40; 40 ÷ 4 = 10.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "accuracy": 1.0}}'),
-- ── Physics ─────────────────────────────────────────────────────────────────
((SELECT id FROM d WHERE slug = 'physics'), 1, 1, 'phy-speed-velocity', 1, 'multiple_choice',
 'A runner covers 100 m in 20 s. What is their average speed?',
 '["2 m/s", "5 m/s", "20 m/s", "200 m/s"]', '1',
 'Speed = distance ÷ time = 100 ÷ 20 = 5 m/s.',
 '{"time_limit_seconds": 35, "dimensions": {"knowledge": 1.0, "accuracy": 1.0, "learning_speed": 0.6}}'),
((SELECT id FROM d WHERE slug = 'physics'), 1, 2, 'phy-acceleration', 2, 'multiple_choice',
 'A car goes from rest to 20 m/s in 5 s. What is its acceleration?',
 '["2 m/s²", "4 m/s²", "5 m/s²", "100 m/s²"]', '1',
 'Acceleration = change in velocity ÷ time = 20 ÷ 5 = 4 m/s².',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.8, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'physics'), 1, 3, 'phy-forces-basics', 2, 'multiple_choice',
 'Two forces of 8 N and 3 N act in the same direction on a box. What is the net force?',
 '["5 N", "8 N", "11 N", "24 N"]', '2',
 'Same direction forces add: 8 + 3 = 11 N.',
 '{"time_limit_seconds": 35, "dimensions": {"knowledge": 1.0, "reasoning": 0.8, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'physics'), 1, 4, 'phy-newton-laws', 3, 'multiple_choice',
 'A rocket accelerates in empty space. Which law best explains that a force is needed to change its motion?',
 '["First law (inertia)", "Second law (F = ma)", "Third law (action–reaction)", "Law of universal gravitation"]', '0',
 'The first law states an object stays at constant velocity unless a net force acts — a force is needed to change motion.',
 '{"time_limit_seconds": 45, "dimensions": {"knowledge": 1.0, "reasoning": 1.0, "confidence": 0.5}}'),
((SELECT id FROM d WHERE slug = 'physics'), 2, 1, 'phy-work-energy', 3, 'multiple_choice',
 'A force of 10 N moves an object 5 m in the direction of the force. How much work is done?',
 '["2 J", "5 J", "50 J", "500 J"]', '2',
 'Work = force × distance = 10 × 5 = 50 J.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'physics'), 2, 2, 'phy-kinetic-potential', 3, 'multiple_choice',
 'A 2 kg ball is 10 m above the ground. What is its gravitational potential energy? (g = 10 m/s²)',
 '["20 J", "100 J", "200 J", "2000 J"]', '2',
 'PE = mgh = 2 × 10 × 10 = 200 J.',
 '{"time_limit_seconds": 45, "dimensions": {"knowledge": 1.0, "reasoning": 0.8, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'physics'), 2, 3, 'phy-conservation-energy', 4, 'multiple_choice',
 'A pendulum at its highest point has 8 J of potential energy. Ignoring friction, what is its kinetic energy at the lowest point?',
 '["0 J", "4 J", "8 J", "16 J"]', '2',
 'Energy is conserved: PE at the top becomes KE at the bottom, so 8 J.',
 '{"time_limit_seconds": 45, "dimensions": {"knowledge": 1.0, "reasoning": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'physics'), 2, 4, 'phy-power', 4, 'multiple_choice',
 'A machine does 600 J of work in 30 s. What is its power?',
 '["20 W", "30 W", "200 W", "18000 W"]', '0',
 'Power = work ÷ time = 600 ÷ 30 = 20 W.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'physics'), 3, 1, 'phy-wave-properties', 3, 'multiple_choice',
 'A wave has a frequency of 5 Hz and wavelength 2 m. What is its speed?',
 '["0.4 m/s", "2.5 m/s", "7 m/s", "10 m/s"]', '3',
 'Wave speed = frequency × wavelength = 5 × 2 = 10 m/s.',
 '{"time_limit_seconds": 45, "dimensions": {"knowledge": 1.0, "reasoning": 0.8, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'physics'), 3, 2, 'phy-sound-light', 3, 'multiple_choice',
 'Which travels fastest in a vacuum?',
 '["Sound waves", "Light waves", "Both equally", "Neither can travel in a vacuum"]', '1',
 'Light is an electromagnetic wave and travels through a vacuum; sound needs a medium.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.7}}'),
((SELECT id FROM d WHERE slug = 'physics'), 3, 3, 'phy-circuits-basics', 4, 'multiple_choice',
 'Two identical bulbs are connected in series to a battery. If one bulb burns out, what happens to the other?',
 '["It stays lit", "It goes out", "It gets brighter", "It flickers"]', '1',
 'In a series circuit the current path is broken, so the other bulb goes out.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 1.0, "adaptability": 0.6}}'),
((SELECT id FROM d WHERE slug = 'physics'), 3, 4, 'phy-ohm-law', 4, 'multiple_choice',
 'A 6 V battery drives a current of 2 A through a resistor. What is the resistance?',
 '["0.33 Ω", "3 Ω", "8 Ω", "12 Ω"]', '1',
 'R = V ÷ I = 6 ÷ 2 = 3 Ω.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.8, "accuracy": 1.0}}'),
-- ── Chemistry ───────────────────────────────────────────────────────────────
((SELECT id FROM d WHERE slug = 'chemistry'), 1, 1, 'che-states-matter', 1, 'multiple_choice',
 'Which state has a definite shape and a definite volume?',
 '["Solid", "Liquid", "Gas", "Plasma"]', '0',
 'Solids keep both shape and volume because their particles are tightly packed.',
 '{"time_limit_seconds": 30, "dimensions": {"knowledge": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 1, 2, 'che-mixtures-solutions', 2, 'multiple_choice',
 'Which method best separates a mixture of salt dissolved in water?',
 '["Filtration", "Evaporation", "Magnetism", "Decanting"]', '1',
 'Salt is dissolved — evaporating the water leaves the salt behind.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.9}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 1, 3, 'che-physical-chemical-changes', 2, 'multiple_choice',
 'Which is a chemical change?',
 '["Melting ice", "Rusting iron", "Cutting paper", "Dissolving sugar"]', '1',
 'Rusting forms a new substance (iron oxide); the others only change form or arrangement.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.9}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 1, 4, 'che-density', 2, 'multiple_choice',
 'An object has a mass of 40 g and a volume of 8 cm³. What is its density?',
 '["0.2 g/cm³", "5 g/cm³", "32 g/cm³", "320 g/cm³"]', '1',
 'Density = mass ÷ volume = 40 ÷ 8 = 5 g/cm³.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 2, 1, 'che-atomic-structure', 3, 'multiple_choice',
 'An atom has 6 protons and 7 neutrons. What is its atomic number?',
 '["6", "7", "13", "Not enough information"]', '0',
 'The atomic number equals the number of protons (6).',
 '{"time_limit_seconds": 35, "dimensions": {"knowledge": 1.0, "accuracy": 1.0, "memory": 1.0}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 2, 2, 'che-periodic-table', 3, 'multiple_choice',
 'Elements in the same group of the periodic table share what property?',
 '["Same number of electron shells", "Same number of valence electrons", "Same atomic mass", "Same atomic number"]', '1',
 'Elements in a group have the same number of valence electrons, giving similar chemistry.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.8, "memory": 1.0}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 2, 3, 'che-bonding', 3, 'multiple_choice',
 'A metal atom transfers an electron to a non-metal atom. What type of bond forms?',
 '["Covalent", "Ionic", "Metallic", "Hydrogen"]', '1',
 'Electron transfer between a metal and non-metal forms an ionic bond.',
 '{"time_limit_seconds": 40, "dimensions": {"knowledge": 1.0, "reasoning": 0.8}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 2, 4, 'che-chemical-formulas', 4, 'multiple_choice',
 'How many oxygen atoms are in one molecule of Ca(NO₃)₂?',
 '["2", "3", "6", "8"]', '2',
 'The subscript 2 applies to the whole nitrate group: 2 × 3 = 6 oxygen atoms.',
 '{"time_limit_seconds": 50, "dimensions": {"knowledge": 1.0, "reasoning": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 3, 1, 'che-reaction-types', 3, 'multiple_choice',
 'A + B → AB is an example of which reaction type?',
 '["Decomposition", "Synthesis", "Single displacement", "Combustion"]', '1',
 'Two reactants combining into one product is a synthesis reaction.',
 '{"time_limit_seconds": 35, "dimensions": {"knowledge": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 3, 2, 'che-balancing-equations', 4, 'multiple_choice',
 'Balance: H₂ + O₂ → H₂O. What coefficient makes oxygen balance?',
 '["1", "2", "3", "4"]', '1',
 '2 H₂ + O₂ → 2 H₂O: four H and two O on each side.',
 '{"time_limit_seconds": 50, "dimensions": {"knowledge": 1.0, "reasoning": 1.0, "accuracy": 1.0}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 3, 3, 'che-mole-concepts', 4, 'multiple_choice',
 'Approximately how many particles are in one mole of any substance?',
 '["6.02 × 10²³", "3.00 × 10⁸", "1.38 × 10⁻²³", "9.81 × 10¹"]', '0',
 'Avogadro''s number, 6.02 × 10²³, defines one mole.',
 '{"time_limit_seconds": 35, "dimensions": {"knowledge": 1.0, "memory": 1.0}}'),
((SELECT id FROM d WHERE slug = 'chemistry'), 3, 4, 'che-stoichiometry', 5, 'multiple_choice',
 '2 H₂ + O₂ → 2 H₂O. How many moles of water form from 4 moles of H₂?',
 '["1", "2", "4", "8"]', '2',
 'The ratio of H₂ to H₂O is 2:2 = 1:1, so 4 moles of H₂ give 4 moles of water.',
 '{"time_limit_seconds": 55, "dimensions": {"knowledge": 1.0, "reasoning": 1.0, "accuracy": 1.0}}')
ON CONFLICT (domain_id, skill_code) DO NOTHING;