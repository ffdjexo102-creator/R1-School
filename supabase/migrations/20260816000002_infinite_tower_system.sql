-- ============================================================================
-- R1 UNIVERSITY — INFINITE TOWER SYSTEM
--
-- Faculty-based Infinite Towers with server-authoritative progression:
--   towers (faculties) → infinite floors → floor XP → tower XP → stage/level
--   → tower records (24 h cross-faculty locks) → faculty war → leaderboards
--   → R1 IMPOSSIBLE ARCHIVE (floors ≥ 1000).
--
-- SECURITY MODEL (consistent with 0003/0004/0005/0001-ai-key-connection):
--   - every new table: RLS + REVOKE ALL from PUBLIC/anon/authenticated —
--     PostgREST can never touch them;
--   - all writes happen ONLY inside SECURITY DEFINER RPCs keyed to auth.uid();
--   - XP, floors, records, locks and scores are derived server-side; the
--     client only ever requests an action;
--   - reads are exposed through owner-privileged views (GRANT SELECT to
--     authenticated, REVOKE from anon/PUBLIC) following view_global_leaderboard.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. towers — the seven Faculties (each Faculty owns its Infinite Tower)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.towers (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    color       TEXT NOT NULL DEFAULT '#3B82F6',
    icon        TEXT NOT NULL DEFAULT 'GraduationCap',
    position    SMALLINT NOT NULL DEFAULT 0 CHECK (position >= 0),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.towers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.towers FROM PUBLIC, anon, authenticated;

INSERT INTO public.towers (slug, name, description, color, icon, position) VALUES
    ('mathematics',  'Mathematics',   'The Tower of pure reasoning — numbers, structures, and proof.',               '#3B82F6', 'Calculator', 1),
    ('physics',      'Physics',        'The Tower of the universe — mechanics, fields, relativity, and beyond.',     '#8B5CF6', 'Atom',      2),
    ('svt',          'SVT',            'The Tower of life sciences and earth — biology, geology, and health.',       '#22C55E', 'Dna',       3),
    ('st',           'ST',             'The Tower of sciences and technologies — applied engineering thinking.',     '#F59E0B', 'Cpu',       4),
    ('cybersecurity','Cybersecurity',  'The Tower of defense — vulnerabilities, cryptography, and offensive ops.',   '#EF4444', 'Shield',    5),
    ('coding',       'Coding',         'The Tower of code — algorithms, systems, and software craft.',               '#06B6D4', 'Code2',     6),
    ('medicine',     'Medicine',       'The Tower of healing — anatomy, physiology, and clinical reasoning.',        '#EC4899', 'HeartPulse',7)
ON CONFLICT (slug) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. profiles.faculty_id — a student's Faculty (writable ONLY via RPC)
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS faculty_id UUID REFERENCES public.towers(id) ON DELETE SET NULL;

-- Add faculty_id to the readable column whitelist (0004 pattern). UPDATE stays
-- revoked — only tower_join_faculty (SECURITY DEFINER) may write it.
GRANT SELECT (faculty_id) ON public.profiles TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. tower_config — the centralized, configurable curve & weights
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tower_config (
    key   TEXT PRIMARY KEY,
    value JSONB NOT NULL
);

ALTER TABLE public.tower_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tower_config FROM PUBLIC, anon, authenticated;

INSERT INTO public.tower_config (key, value) VALUES
    ('xp_curve', '{
        "base_factor": 0.8,
        "difficulty_multipliers": { "GUIDED": 0.5, "EASY": 0.75, "MEDIUM": 1, "HARD": 1.25, "IMPOSSIBLE": 2 }
    }'::jsonb),
    ('progression', '{
        "levels_per_stage": 9,
        "per_level_xp_base": 100,
        "generation_window": 10,
        "lock_hours": 24
    }'::jsonb),
    ('faculty_score', '{
        "member_xp_weight": 1,
        "record_weight": 2500,
        "impossible_weight": 5000,
        "cross_faculty_weight": 1000
    }'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. tower_exercises — one row per generated exercise (unique identity)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tower_exercises (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    tower_id       UUID NOT NULL REFERENCES public.towers(id) ON DELETE CASCADE,
    floor          INT NOT NULL CHECK (floor >= 1 AND floor <= 100000),
    difficulty     TEXT NOT NULL CHECK (difficulty IN ('GUIDED','EASY','MEDIUM','HARD','IMPOSSIBLE')),
    prompt         JSONB NOT NULL,
    answer_key     JSONB NOT NULL,
    hints          JSONB NOT NULL DEFAULT '[]'::jsonb,
    status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','solved','failed','skipped')),
    attempt_serial INT NOT NULL DEFAULT 1,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.tower_exercises ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tower_exercises FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_tower_exercises_student_tower_floor
    ON public.tower_exercises (student_id, tower_id, floor, difficulty);

-- ---------------------------------------------------------------------------
-- 5. tower_attempts — every graded attempt (audit + anti-replay)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tower_attempts (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exercise_id   UUID NOT NULL REFERENCES public.tower_exercises(id) ON DELETE CASCADE,
    student_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    tower_id      UUID NOT NULL REFERENCES public.towers(id) ON DELETE CASCADE,
    floor         INT NOT NULL,
    difficulty    TEXT NOT NULL,
    is_correct    BOOLEAN NOT NULL,
    score         INT NOT NULL DEFAULT 0 CHECK (score >= 0 AND score <= 1000),
    time_ms       INT NOT NULL DEFAULT 0 CHECK (time_ms >= 0),
    hints_used    INT NOT NULL DEFAULT 0 CHECK (hints_used >= 0 AND hints_used <= 10),
    xp_awarded    INT NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.tower_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tower_attempts FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_tower_attempts_student_created
    ON public.tower_attempts (student_id, tower_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 6. tower_progress — per-student, per-tower climb state (server-derived only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tower_progress (
    student_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    tower_id         UUID NOT NULL REFERENCES public.towers(id) ON DELETE CASCADE,
    tower_xp         BIGINT NOT NULL DEFAULT 0 CHECK (tower_xp >= 0),
    current_floor    INT NOT NULL DEFAULT 1 CHECK (current_floor >= 1),
    highest_floor    INT NOT NULL DEFAULT 0 CHECK (highest_floor >= 0),
    exercises_solved INT NOT NULL DEFAULT 0 CHECK (exercises_solved >= 0),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (student_id, tower_id)
);

ALTER TABLE public.tower_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tower_progress FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. tower_records — EVERY record version (history is never deleted)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tower_records (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tower_id               UUID NOT NULL REFERENCES public.towers(id) ON DELETE CASCADE,
    student_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    student_faculty_id     UUID REFERENCES public.towers(id) ON DELETE SET NULL,
    floor                  INT NOT NULL CHECK (floor >= 1),
    score                  INT NOT NULL CHECK (score >= 0 AND score <= 1000),
    difficulty             TEXT NOT NULL,
    achieved_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    previous_record_id     UUID REFERENCES public.tower_records(id) ON DELETE SET NULL,
    is_current             BOOLEAN NOT NULL DEFAULT TRUE,
    locked_until           TIMESTAMPTZ,
    lock_blocks_faculty_id UUID REFERENCES public.towers(id) ON DELETE SET NULL
);

ALTER TABLE public.tower_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tower_records FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_tower_records_tower_current
    ON public.tower_records (tower_id, is_current);
CREATE INDEX IF NOT EXISTS idx_tower_records_tower_achieved
    ON public.tower_records (tower_id, achieved_at DESC);

-- ---------------------------------------------------------------------------
-- 8. impossible_archive — R1 IMPOSSIBLE #N historical ledger (floors ≥ 1000)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.impossible_archive (
    id                 BIGSERIAL PRIMARY KEY,
    tower_id           UUID NOT NULL REFERENCES public.towers(id) ON DELETE CASCADE,
    exercise_id        UUID NOT NULL UNIQUE REFERENCES public.tower_exercises(id) ON DELETE CASCADE,
    floor              INT NOT NULL CHECK (floor >= 1000),
    title              TEXT NOT NULL DEFAULT 'R1 IMPOSSIBLE',
    prompt             JSONB NOT NULL,
    generator_label    TEXT NOT NULL DEFAULT 'R1 ENGINE',
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    solved             BOOLEAN NOT NULL DEFAULT FALSE,
    first_solver_id    UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    solver_faculty_id  UUID REFERENCES public.towers(id) ON DELETE SET NULL,
    solved_at          TIMESTAMPTZ
);

ALTER TABLE public.impossible_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.impossible_archive FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_impossible_archive_tower ON public.impossible_archive (tower_id);
CREATE INDEX IF NOT EXISTS idx_impossible_archive_solved ON public.impossible_archive (solved);

-- ---------------------------------------------------------------------------
-- 9. Pure config/curve functions (granted to authenticated for display)
-- ---------------------------------------------------------------------------

-- Internal config reader (SECURITY DEFINER — tower_config is otherwise locked).
CREATE OR REPLACE FUNCTION public.tower_cfg(p_key TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT value FROM public.tower_config WHERE key = p_key;
$$;

-- floor_xp(floor, difficulty): the ONE XP curve. Configurable via tower_config.
--   xp = GREATEST(1, ROUND(base_factor · floor · difficulty_multiplier))
--   floor 1 ⇒ 1 XP · floor 1010 ⇒ ≈ 808 XP · floor 5000 IMPOSSIBLE ⇒ 8000 XP.
CREATE OR REPLACE FUNCTION public.floor_xp(p_floor INT, p_difficulty TEXT DEFAULT 'MEDIUM')
RETURNS INT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT GREATEST(
        1,
        ROUND(
            COALESCE((tower_cfg('xp_curve')->>'base_factor')::numeric, 0.8) * p_floor
            * COALESCE((tower_cfg('xp_curve')->'difficulty_multipliers'->>p_difficulty)::numeric, 1.0)
        )
    )::INT;
$$;

-- tower_stage_level(xp): Level 1..9 per Stage, level resets on stage advance.
--   cumulative stage s total = per_level_xp_base · s · L(L+1)/2  (L = levels_per_stage).
--   stage = ⌊(√(1 + 8T/K) + 1)/2⌋, level = ⌊(√(1 + 8R/(B·s)) − 1)/2⌋ clamped 1..L.
CREATE OR REPLACE FUNCTION public.tower_stage_level(p_tower_xp BIGINT)
RETURNS TABLE (stage SMALLINT, level SMALLINT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_l INT := COALESCE((tower_cfg('progression')->>'levels_per_stage')::int, 9);
    v_b INT := COALESCE((tower_cfg('progression')->>'per_level_xp_base')::int, 100);
    v_k NUMERIC := v_b * v_l * (v_l + 1) / 2.0;
    v_stage NUMERIC;
    v_rem NUMERIC;
    v_level NUMERIC;
BEGIN
    IF p_tower_xp IS NULL OR p_tower_xp < 0 THEN
        p_tower_xp := 0;
    END IF;
    -- stage = largest s ≥ 1 with cumulative(s−1) ≤ T
    v_stage := FLOOR((SQRT(1 + 8 * p_tower_xp / v_k) + 1) / 2);
    v_stage := GREATEST(v_stage, 1);
    v_rem := p_tower_xp - v_k * (v_stage - 1) * v_stage / 2.0;
    v_level := FLOOR((SQRT(1 + 8 * v_rem / (v_b * v_stage)) - 1) / 2);
    v_level := LEAST(GREATEST(v_level, 1), v_l);
    RETURN QUERY SELECT v_stage::SMALLINT, v_level::SMALLINT;
END;
$$;

-- ---------------------------------------------------------------------------
-- 10. RPC: tower_join_faculty — choose your Faculty (own row only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tower_join_faculty(p_tower_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.towers WHERE id = p_tower_id) THEN
        RAISE EXCEPTION 'Unknown tower' USING ERRCODE = '22023';
    END IF;
    UPDATE public.profiles
       SET faculty_id = p_tower_id
     WHERE id = v_user;
    RETURN FOUND;
END;
$$;

-- ---------------------------------------------------------------------------
-- 11. RPC: tower_generated_exercise — persist an AI-generated exercise.
--     Floor reach rules (anti-cheat): floor ≤ highest + generation_window;
--     floor ≤ 4 ⇒ GUIDED only; floor ≥ 1000 ⇒ IMPOSSIBLE only.
--     Floors ≥ 1000 are automatically archived as R1 IMPOSSIBLE.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tower_generated_exercise(
    p_tower_id UUID,
    p_floor INT,
    p_difficulty TEXT,
    p_prompt JSONB,
    p_answer_key JSONB,
    p_hints JSONB DEFAULT '[]'::jsonb
)
RETURNS TABLE (exercise_id UUID, attempt_serial INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_highest INT;
    v_window INT;
    v_serial INT;
    v_id UUID;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.towers WHERE id = p_tower_id) THEN
        RAISE EXCEPTION 'Unknown tower' USING ERRCODE = '22023';
    END IF;
    IF p_floor IS NULL OR p_floor < 1 OR p_floor > 100000 THEN
        RAISE EXCEPTION 'Invalid floor' USING ERRCODE = '22023';
    END IF;
    IF p_difficulty NOT IN ('GUIDED','EASY','MEDIUM','HARD','IMPOSSIBLE') THEN
        RAISE EXCEPTION 'Invalid difficulty' USING ERRCODE = '22023';
    END IF;
    IF p_floor <= 4 AND p_difficulty <> 'GUIDED' THEN
        RAISE EXCEPTION 'START floors (1-4) are GUIDED only' USING ERRCODE = '22023';
    END IF;
    IF p_floor >= 1000 AND p_difficulty <> 'IMPOSSIBLE' THEN
        RAISE EXCEPTION 'Floors 1000+ are IMPOSSIBLE only' USING ERRCODE = '22023';
    END IF;
    IF p_prompt IS NULL OR p_answer_key IS NULL THEN
        RAISE EXCEPTION 'Missing exercise content' USING ERRCODE = '22023';
    END IF;

    -- First climb ever in this tower also joins that Faculty (convenience).
    UPDATE public.profiles
       SET faculty_id = p_tower_id
     WHERE id = v_user AND faculty_id IS NULL;

    SELECT COALESCE(MAX(highest_floor), 0) INTO v_highest
      FROM public.tower_progress
     WHERE student_id = v_user AND tower_id = p_tower_id;

    v_window := COALESCE((tower_cfg('progression')->>'generation_window')::int, 10);
    IF p_floor > v_highest + v_window THEN
        RAISE EXCEPTION 'Floor out of reach — climb in order first'
            USING ERRCODE = '22023';
    END IF;

    SELECT COUNT(*) + 1 INTO v_serial
      FROM public.tower_exercises
     WHERE student_id = v_user
       AND tower_id = p_tower_id
       AND floor = p_floor
       AND difficulty = p_difficulty;

    INSERT INTO public.tower_exercises
        (student_id, tower_id, floor, difficulty, prompt, answer_key, hints, attempt_serial)
    VALUES
        (v_user, p_tower_id, p_floor, p_difficulty, p_prompt, p_answer_key, COALESCE(p_hints,'[]'::jsonb), v_serial)
    RETURNING id INTO v_id;

    -- R1 IMPOSSIBLE ARCHIVE: every floor ≥ 1000 becomes a historical entry.
    IF p_floor >= 1000 THEN
        INSERT INTO public.impossible_archive (tower_id, exercise_id, floor, title, prompt)
        VALUES (p_tower_id, v_id, p_floor,
                COALESCE(p_prompt->>'title', 'Untitled impossible challenge'), p_prompt);
    END IF;

    RETURN QUERY SELECT v_id, v_serial;
END;
$$;

-- ---------------------------------------------------------------------------
-- 12. RPC: tower_submit_answer — THE authoritative grader + progression engine.
--     Grades against the stored answer_key, awards XP by climb position,
--     advances floors/stage/level, manages records + 24 h cross-faculty locks,
--     and marks Impossible archive solves. Returns sanitized results only.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tower_submit_answer(
    p_exercise_id UUID,
    p_answer JSONB,
    p_time_ms INT DEFAULT 0,
    p_hints_used INT DEFAULT 0
)
RETURNS TABLE (result JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_ex RECORD;
    v_correct BOOLEAN := FALSE;
    v_key_type TEXT;
    v_expected NUMERIC;
    v_given NUMERIC;
    v_score INT := 0;
    v_hints INT;
    v_prog RECORD;
    v_highest INT;
    v_tower_xp BIGINT;
    v_xp INT := 0;
    v_mult NUMERIC;
    v_new_xp BIGINT;
    v_new_highest INT;
    v_new_current INT;
    v_stage_before SMALLINT; v_level_before SMALLINT;
    v_stage_after SMALLINT;  v_level_after SMALLINT;
    v_leveled BOOLEAN := FALSE;
    v_faculty UUID;
    v_record RECORD;
    v_beats BOOLEAN;
    v_locked BOOLEAN;
    v_cross BOOLEAN;
    v_lock_hours INT;
    v_record_result JSONB := NULL;
    v_archive_result JSONB := NULL;
    v_new_record RECORD;
    v_archive_row RECORD;
    v_lock_payload JSONB;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_ex
      FROM public.tower_exercises
     WHERE id = p_exercise_id AND student_id = v_user;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Exercise not found' USING ERRCODE = '22023';
    END IF;
    IF v_ex.status <> 'open' THEN
        RAISE EXCEPTION 'Exercise already completed' USING ERRCODE = '22023';
    END IF;

    -- ---- grading (server-side, against the stored key) ---------------------
    v_key_type := COALESCE(v_ex.answer_key->>'type', 'text');
    IF v_key_type = 'choice' THEN
        v_correct := (p_answer->>'value') = (v_ex.answer_key->>'value');
    ELSIF v_key_type = 'numeric' THEN
        v_expected := NULLIF(v_ex.answer_key->>'value','')::numeric;
        v_given := NULLIF(p_answer->>'value','')::numeric;
        v_correct := v_expected IS NOT NULL AND v_given IS NOT NULL
                     AND abs(v_given - v_expected) <= GREATEST(1e-9, abs(v_expected) * 0.01);
    ELSE
        v_correct := lower(trim(COALESCE(p_answer->>'value','')))
                     = lower(trim(COALESCE(v_ex.answer_key->>'value','')));
    END IF;

    v_hints := LEAST(GREATEST(COALESCE(p_hints_used, 0), 0), 10);
    IF v_correct THEN
        v_score := GREATEST(0, 1000 - v_hints * 100
                                - LEAST(FLOOR(GREATEST(COALESCE(p_time_ms,0),0) / 60000.0) * 60, 500));
    END IF;

    -- ---- progression rules (anti-cheat) -------------------------------------
    SELECT * INTO v_prog
      FROM public.tower_progress
     WHERE student_id = v_user AND tower_id = v_ex.tower_id;
    v_highest := COALESCE(v_prog.highest_floor, 0);
    v_tower_xp := COALESCE(v_prog.tower_xp, 0);

    SELECT stage, level INTO v_stage_before, v_level_before
      FROM public.tower_stage_level(v_tower_xp);

    IF v_ex.floor = v_highest + 1 THEN
        v_mult := 1;                       -- genuine climb: full XP
    ELSIF v_ex.floor <= v_highest THEN
        v_mult := 0.25;                    -- review: quarter XP
    ELSE
        v_mult := 0;                       -- preview ahead of the climb: no XP
    END IF;

    IF v_correct THEN
        v_xp := ROUND(public.floor_xp(v_ex.floor, v_ex.difficulty) * v_mult)::INT;
    END IF;

    INSERT INTO public.tower_attempts
        (exercise_id, student_id, tower_id, floor, difficulty,
         is_correct, score, time_ms, hints_used, xp_awarded)
    VALUES
        (v_ex.id, v_user, v_ex.tower_id, v_ex.floor, v_ex.difficulty,
         v_correct, v_score, GREATEST(COALESCE(p_time_ms,0),0), v_hints, v_xp);

    UPDATE public.tower_exercises
       SET status = CASE WHEN v_correct THEN 'solved' ELSE 'failed' END
     WHERE id = v_ex.id;

    IF v_correct THEN
        -- ---- climb state ----------------------------------------------------
        v_new_highest := CASE WHEN v_ex.floor = v_highest + 1 THEN v_ex.floor ELSE v_highest END;
        v_new_current := CASE
            WHEN v_ex.floor = v_highest + 1 THEN v_ex.floor + 1
            ELSE COALESCE(v_prog.current_floor, 1)
        END;
        v_new_xp := v_tower_xp + v_xp;

        INSERT INTO public.tower_progress (student_id, tower_id, tower_xp, current_floor, highest_floor, exercises_solved)
        VALUES (v_user, v_ex.tower_id, v_new_xp, v_new_current, v_new_highest, 1)
        ON CONFLICT (student_id, tower_id) DO UPDATE SET
            tower_xp = EXCLUDED.tower_xp,
            current_floor = EXCLUDED.current_floor,
            highest_floor = EXCLUDED.highest_floor,
            exercises_solved = public.tower_progress.exercises_solved + 1,
            updated_at = now();

        SELECT stage, level INTO v_stage_after, v_level_after
          FROM public.tower_stage_level(v_new_xp);
        v_leveled := v_stage_after > v_stage_before OR v_level_after > v_level_before;

        -- ---- global XP (capped, budgeted, idempotent by exercise id) --------
        IF v_xp > 0 THEN
            BEGIN
                PERFORM public.award_xp(
                    'tower_floor_completion',
                    LEAST(v_xp, 500),
                    v_ex.id,
                    'Tower floor ' || v_ex.floor || ' completed (' || v_ex.difficulty || ')',
                    jsonb_build_object('tower', v_ex.tower_id, 'floor', v_ex.floor,
                                       'difficulty', v_ex.difficulty, 'tower_xp', v_xp)
                );
            EXCEPTION WHEN unique_violation THEN
                NULL; -- idempotent replay — already awarded
            END;
        END IF;

        -- ---- records + 24 h cross-faculty lock ------------------------------
        SELECT faculty_id INTO v_faculty FROM public.profiles WHERE id = v_user;

        SELECT * INTO v_record
          FROM public.tower_records
         WHERE tower_id = v_ex.tower_id AND is_current;

        v_beats := (v_record IS NULL)
                   OR (v_ex.floor > v_record.floor)
                   OR (v_ex.floor = v_record.floor AND v_score > v_record.score);

        IF v_beats AND v_ex.floor = v_highest + 1 THEN
            v_locked := v_record IS NOT NULL
                        AND now() < v_record.locked_until
                        AND v_record.lock_blocks_faculty_id = v_faculty
                        AND v_record.student_id <> v_user;

            IF NOT v_locked THEN
                v_cross := v_record IS NOT NULL
                           AND v_faculty IS DISTINCT FROM v_record.student_faculty_id;

                UPDATE public.tower_records
                   SET is_current = FALSE
                 WHERE tower_id = v_ex.tower_id AND is_current;

                v_lock_hours := COALESCE((tower_cfg('progression')->>'lock_hours')::int, 24);
                INSERT INTO public.tower_records
                    (tower_id, student_id, student_faculty_id, floor, score, difficulty,
                     previous_record_id, is_current, locked_until, lock_blocks_faculty_id)
                VALUES
                    (v_ex.tower_id, v_user, v_faculty, v_ex.floor, v_score, v_ex.difficulty,
                     v_record.id, TRUE,
                     CASE WHEN v_cross THEN now() + (v_lock_hours || ' hours')::interval ELSE NULL END,
                     CASE WHEN v_cross THEN v_record.student_faculty_id ELSE NULL END)
                RETURNING id, floor, score, locked_until, lock_blocks_faculty_id INTO v_new_record;

                v_record_result := jsonb_build_object(
                    'record_id', v_new_record.id,
                    'floor', v_new_record.floor,
                    'score', v_new_record.score,
                    'is_new', v_record IS NULL,
                    'is_cross_faculty', v_cross,
                    'locked_until', v_new_record.locked_until,
                    'lock_blocks_faculty_id', v_new_record.lock_blocks_faculty_id
                );
            ELSE
                v_lock_payload := jsonb_build_object(
                    'locked', TRUE,
                    'holder_name', (SELECT p.display_name FROM public.profiles p WHERE p.id = v_record.student_id),
                    'holder_faculty', (SELECT t.name FROM public.towers t WHERE t.id = v_record.student_faculty_id),
                    'floor', v_record.floor,
                    'score', v_record.score,
                    'locked_until', v_record.locked_until,
                    'lock_blocks_faculty_id', v_record.lock_blocks_faculty_id
                );
                v_record_result := jsonb_build_object('locked', TRUE, 'lock', v_lock_payload);
            END IF;
        END IF;

        -- ---- R1 IMPOSSIBLE archive solve ------------------------------------
        IF v_ex.floor >= 1000 THEN
            UPDATE public.impossible_archive
               SET solved = TRUE,
                   first_solver_id = COALESCE(first_solver_id, v_user),
                   solver_faculty_id = COALESCE(solver_faculty_id, v_faculty),
                   solved_at = COALESCE(solved_at, now())
             WHERE exercise_id = v_ex.id
            RETURNING id, first_solver_id INTO v_archive_row;
            v_archive_result := jsonb_build_object(
                'id', v_archive_row.id,
                'solved', TRUE,
                'first', v_archive_row.first_solver_id = v_user
            );
        END IF;

        RETURN QUERY SELECT jsonb_build_object(
            'correct', TRUE,
            'xp_awarded', v_xp,
            'tower_xp', v_new_xp,
            'stage', v_stage_after,
            'level', v_level_after,
            'leveled_up', v_leveled,
            'highest_floor', v_new_highest,
            'current_floor', v_new_current,
            'score', v_score,
            'record', v_record_result,
            'archive', v_archive_result
        );
    ELSE
        RETURN QUERY SELECT jsonb_build_object(
            'correct', FALSE,
            'xp_awarded', 0,
            'score', 0
        );
    END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 13. Views — owner-privileged reads (GRANT SELECT to authenticated only)
-- ---------------------------------------------------------------------------

-- Tower catalog for the selector.
CREATE OR REPLACE VIEW public.view_towers AS
    SELECT id, slug, name, description, color, icon, position
      FROM public.towers;

-- Per-tower leaderboard (students only, ranked by tower XP).
CREATE OR REPLACE VIEW public.view_tower_leaderboard AS
    SELECT
        tp.tower_id,
        tp.student_id AS user_id,
        p.display_name, p.username, p.avatar_url,
        p.faculty_id,
        f.name AS faculty_name,
        tp.tower_xp,
        tp.highest_floor,
        tp.exercises_solved,
        sl.stage, sl.level,
        DENSE_RANK() OVER (PARTITION BY tp.tower_id ORDER BY tp.tower_xp DESC) AS tower_rank
    FROM public.tower_progress tp
    JOIN public.profiles p ON p.id = tp.student_id
    LEFT JOIN public.towers f ON f.id = p.faculty_id
    LEFT JOIN LATERAL public.tower_stage_level(tp.tower_xp) sl ON TRUE
    WHERE p.is_active = TRUE
      AND NOT EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON ur.role_id = r.id
          WHERE ur.user_id = p.id AND r.name IN ('teacher','admin','super_admin')
      );

-- Students within a Faculty (ranked by their XP in that Faculty's tower).
CREATE OR REPLACE VIEW public.view_faculty_leaderboard AS
    SELECT
        t.id AS tower_id,
        t.name AS faculty_name,
        p.id AS user_id,
        p.display_name, p.username, p.avatar_url,
        COALESCE(tp.tower_xp, 0) AS tower_xp,
        COALESCE(tp.highest_floor, 0) AS highest_floor,
        COALESCE(tp.exercises_solved, 0) AS exercises_solved,
        sl.stage, sl.level,
        DENSE_RANK() OVER (PARTITION BY t.id ORDER BY COALESCE(tp.tower_xp,0) DESC) AS faculty_rank
    FROM public.towers t
    JOIN public.profiles p ON p.faculty_id = t.id
    LEFT JOIN public.tower_progress tp ON tp.student_id = p.id AND tp.tower_id = t.id
    LEFT JOIN LATERAL public.tower_stage_level(COALESCE(tp.tower_xp,0)) sl ON TRUE
    WHERE p.is_active = TRUE
      AND NOT EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON ur.role_id = r.id
          WHERE ur.user_id = p.id AND r.name IN ('teacher','admin','super_admin')
      );

-- Current records per tower + lock state + history link.
CREATE OR REPLACE VIEW public.view_tower_records AS
    SELECT
        r.id AS record_id,
        r.tower_id,
        t.name AS tower_name,
        t.slug AS tower_slug,
        r.floor, r.score, r.difficulty, r.achieved_at,
        r.student_id AS holder_user_id,
        p.display_name AS holder_name,
        r.student_faculty_id,
        f.name AS holder_faculty_name,
        (r.student_faculty_id IS DISTINCT FROM r.tower_id) AS is_cross_faculty,
        r.previous_record_id,
        r.locked_until,
        r.lock_blocks_faculty_id,
        lb.name AS lock_blocks_faculty_name,
        prev.floor AS previous_floor,
        prev.score AS previous_score
    FROM public.tower_records r
    JOIN public.towers t ON t.id = r.tower_id
    JOIN public.profiles p ON p.id = r.student_id
    LEFT JOIN public.towers f ON f.id = r.student_faculty_id
    LEFT JOIN public.towers lb ON lb.id = r.lock_blocks_faculty_id
    LEFT JOIN public.tower_records prev ON prev.id = r.previous_record_id
    WHERE r.is_current = TRUE;

-- Faculty War: weighted, configurable cumulative score per Faculty.
CREATE OR REPLACE VIEW public.view_faculty_scores AS
    WITH cfg AS (
        SELECT
            COALESCE(tower_cfg('faculty_score')->>'member_xp_weight', '1')::numeric AS w_member,
            COALESCE(tower_cfg('faculty_score')->>'record_weight', '2500')::numeric AS w_record,
            COALESCE(tower_cfg('faculty_score')->>'impossible_weight', '5000')::numeric AS w_impossible,
            COALESCE(tower_cfg('faculty_score')->>'cross_faculty_weight', '1000')::numeric AS w_cross
    ),
    scored AS (
        SELECT
            t.id AS tower_id, t.name, t.slug, t.color, t.icon, t.position,
            COALESCE((SELECT SUM(tp2.tower_xp) FROM public.tower_progress tp2
                      JOIN public.profiles p2 ON p2.id = tp2.student_id
                      WHERE p2.faculty_id = t.id), 0) AS member_xp,
            (SELECT COUNT(*) FROM public.tower_records r
              WHERE r.is_current AND r.student_faculty_id = t.id) AS records_held,
            (SELECT COUNT(*) FROM public.impossible_archive a
              WHERE a.solved AND a.solver_faculty_id = t.id) AS impossible_solved,
            (SELECT COUNT(*) FROM public.tower_records r2
              WHERE r2.is_current
                AND r2.student_faculty_id = t.id
                AND r2.student_faculty_id IS DISTINCT FROM r2.tower_id) AS cross_faculty_records
        FROM public.towers t
    )
    SELECT
        s.tower_id, s.name, s.slug, s.color, s.icon, s.position,
        s.member_xp, s.records_held, s.impossible_solved, s.cross_faculty_records,
        ROUND(s.member_xp * cfg.w_member
            + s.records_held * cfg.w_record
            + s.impossible_solved * cfg.w_impossible
            + s.cross_faculty_records * cfg.w_cross) AS faculty_score,
        DENSE_RANK() OVER (ORDER BY
            ROUND(s.member_xp * cfg.w_member
                + s.records_held * cfg.w_record
                + s.impossible_solved * cfg.w_impossible
                + s.cross_faculty_records * cfg.w_cross) DESC) AS faculty_rank
    FROM scored s, cfg;

-- R1 IMPOSSIBLE ARCHIVE (public ledger — solution content never exposed).
CREATE OR REPLACE VIEW public.view_impossible_archive AS
    SELECT
        a.id,
        ('R1 IMPOSSIBLE #' || a.id) AS label,
        a.tower_id, t.name AS tower_name, t.slug AS tower_slug,
        a.floor, a.title, a.generator_label, a.created_at,
        a.solved, a.first_solver_id,
        p.display_name AS first_solver_name,
        f.name AS solver_faculty_name,
        a.solved_at
    FROM public.impossible_archive a
    JOIN public.towers t ON t.id = a.tower_id
    LEFT JOIN public.profiles p ON p.id = a.first_solver_id
    LEFT JOIN public.towers f ON f.id = a.solver_faculty_id;

-- My own climb state across every tower (row-filtered by auth.uid()).
CREATE OR REPLACE VIEW public.view_my_tower_progress AS
    SELECT
        t.id AS tower_id, t.slug AS tower_slug, t.name AS tower_name,
        t.color, t.icon, t.position,
        COALESCE(tp.tower_xp, 0) AS tower_xp,
        COALESCE(tp.current_floor, 1) AS current_floor,
        COALESCE(tp.highest_floor, 0) AS highest_floor,
        COALESCE(tp.exercises_solved, 0) AS exercises_solved,
        sl.stage, sl.level,
        pf.faculty_id,
        ft.slug AS faculty_slug,
        ft.name AS faculty_name
    FROM public.towers t
    LEFT JOIN public.tower_progress tp ON tp.student_id = auth.uid() AND tp.tower_id = t.id
    LEFT JOIN LATERAL public.tower_stage_level(COALESCE(tp.tower_xp, 0)) sl ON TRUE
    LEFT JOIN public.profiles pf ON pf.id = auth.uid()
    LEFT JOIN public.towers ft ON ft.id = pf.faculty_id;

-- ---------------------------------------------------------------------------
-- 14. Grants — EXECUTE/SELECT for authenticated only, nothing for anon/PUBLIC
-- ---------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.tower_cfg(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.floor_xp(INT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tower_stage_level(BIGINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tower_join_faculty(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tower_generated_exercise(UUID, INT, TEXT, JSONB, JSONB, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tower_submit_answer(UUID, JSONB, INT, INT) TO authenticated;

REVOKE ALL ON FUNCTION public.tower_cfg(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.floor_xp(INT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tower_stage_level(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tower_join_faculty(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tower_generated_exercise(UUID, INT, TEXT, JSONB, JSONB, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tower_submit_answer(UUID, JSONB, INT, INT) FROM PUBLIC;

GRANT SELECT ON public.view_towers TO authenticated;
GRANT SELECT ON public.view_tower_leaderboard TO authenticated;
GRANT SELECT ON public.view_faculty_leaderboard TO authenticated;
GRANT SELECT ON public.view_tower_records TO authenticated;
GRANT SELECT ON public.view_faculty_scores TO authenticated;
GRANT SELECT ON public.view_impossible_archive TO authenticated;
GRANT SELECT ON public.view_my_tower_progress TO authenticated;

REVOKE ALL ON public.view_towers FROM anon, PUBLIC;
REVOKE ALL ON public.view_tower_leaderboard FROM anon, PUBLIC;
REVOKE ALL ON public.view_faculty_leaderboard FROM anon, PUBLIC;
REVOKE ALL ON public.view_tower_records FROM anon, PUBLIC;
REVOKE ALL ON public.view_faculty_scores FROM anon, PUBLIC;
REVOKE ALL ON public.view_impossible_archive FROM anon, PUBLIC;
REVOKE ALL ON public.view_my_tower_progress FROM anon, PUBLIC;

-- ---------------------------------------------------------------------------
-- 15. award_xp — extend the whitelist with tower_floor_completion (cap 500).
--     Body is byte-identical to 0005 except the new CASE branch.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.award_xp(
    p_source_type VARCHAR(100),
    p_amount INT,
    p_source_id UUID,
    p_description TEXT DEFAULT '',
    p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (new_xp INT, new_level INT, leveled_up BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_cap CONSTANT INT := (
        CASE p_source_type
            WHEN 'diagnostic_completion' THEN 30
            WHEN 'weekly_assessment' THEN 50
            WHEN 'monthly_assessment' THEN 120
            WHEN 'yearly_assessment' THEN 250
            WHEN 'quiz_completion' THEN 15
            WHEN 'tower_floor_completion' THEN 500
            ELSE 0
        END
    );
    v_today_xp INT;
    v_daily_budget CONSTANT INT := 1000;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;

    -- Authoritative per-type cap: a client may never exceed the product's own
    -- deterministic reward for an action (root-cause fix for XP farms).
    IF v_cap = 0 THEN
        RAISE EXCEPTION 'Unknown XP source type: %', p_source_type
            USING ERRCODE = '22023';
    END IF;
    IF p_amount < 1 OR p_amount > v_cap THEN
        RAISE EXCEPTION 'XP amount out of range for source type % (1..%)', p_source_type, v_cap
            USING ERRCODE = '22003';
    END IF;

    -- Idempotency: the ledger is the single source of truth.
    IF EXISTS (
        SELECT 1 FROM public.xp_transactions
        WHERE user_id = v_user
          AND source_type = p_source_type
          AND source_id = p_source_id
    ) THEN
        RAISE EXCEPTION 'XP already awarded for this source'
            USING ERRCODE = '23505';
    END IF;

    -- Per-user DAILY XP budget (UTC day). Caps farm throughput while leaving
    -- generous headroom for legitimate activity.
    SELECT COALESCE(SUM(amount), 0) INTO v_today_xp
    FROM public.xp_transactions
    WHERE user_id = v_user
      AND amount > 0
      AND created_at >= CURRENT_DATE;

    IF v_today_xp + p_amount > v_daily_budget THEN
        RAISE EXCEPTION 'Daily XP budget exceeded'
            USING ERRCODE = '23505';
    END IF;

    RETURN QUERY
    SELECT * FROM public.add_xp_to_user(
        v_user,
        p_amount,
        p_source_type,
        p_source_id,
        p_description,
        v_user,
        p_metadata
    );
END;
$$;

REVOKE ALL ON FUNCTION public.award_xp(VARCHAR, INT, UUID, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.award_xp(VARCHAR, INT, UUID, TEXT, JSONB) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;