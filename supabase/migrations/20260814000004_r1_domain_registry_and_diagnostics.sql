-- ============================================================================
-- 20260814000004 — R1 domain registry + diagnostic persistence
--
--  1. r1_learner_profiles.diagnostics  — deterministic diagnostic snapshot
--     (scoring, classification, strategy parameters) persisted per learner.
--  2. Canonical 40-domain registry seed — every R1 domain exists in the DB.
--     Domains WITHOUT a real question bank are marked assessment_coverage
--     'incomplete'/'none' and the assessment routes refuse them (422):
--     the engine never runs a fake diagnostic on an unseeded domain.
--  3. The three seeded domains (math/physics/chemistry) are flagged
--     assessment_coverage 'complete' and given a registry category.
--
-- Rerunnable: all statements are idempotent.
-- ============================================================================

ALTER TABLE public.r1_learner_profiles
    ADD COLUMN IF NOT EXISTS diagnostics JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.r1_learner_profiles.diagnostics IS
'Deterministic diagnostic snapshot: scoring, learner classification and strategy parameters.';

-- Spec §3.8-3.11: a timed-out item counts as a final answer (forced full time
-- budget, incorrect, no answer). Recorded so the evidence trace is honest.
ALTER TABLE public.r1_assessment_responses
    ADD COLUMN IF NOT EXISTS timed_out BOOLEAN NOT NULL DEFAULT FALSE;

-- Covered domains: merge coverage + category into the existing config
-- (dimension weights and engine knobs are preserved).
UPDATE public.r1_domains
SET config = jsonb_set(
    jsonb_set(config, '{assessment_coverage}', '"complete"'),
    '{category}', '"quantitative"'
)
WHERE slug IN ('mathematics', 'physics', 'chemistry');

-- Canonical registry seed (37 additional domains). The three covered domains
-- already exist and are skipped via ON CONFLICT (slug) DO NOTHING.
INSERT INTO public.r1_domains (slug, name, icon, color, description, config) VALUES
('biology', 'Biology', '🧬', '#22c55e',
 'Life, cells, genetics and ecosystems — the science of living systems.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "sciences"}'),
('medicine-and-health-sciences', 'Medicine & Health Sciences', '🩺', '#ef4444',
 'Human health, disease and clinical reasoning.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "sciences"}'),
('computer-science', 'Computer Science', '💻', '#0ea5e9',
 'Computation, algorithms and the theory behind software.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('software-engineering', 'Software Engineering', '⚙', '#64748b',
 'Designing, building and maintaining software systems.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('artificial-intelligence-and-machine-learning', 'Artificial Intelligence & Machine Learning', '🤖', '#a855f7',
 'Intelligent systems, learning algorithms and data-driven models.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('data-science-and-statistics', 'Data Science & Statistics', '📊', '#06b6d4',
 'Extracting knowledge from data through statistics and computation.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('cybersecurity', 'Cybersecurity', '🛡', '#3f6212',
 'Protecting systems, networks and data from attack.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('electronics-and-electrical-engineering', 'Electronics & Electrical Engineering', '🔌', '#f59e0b',
 'Circuits, signals and power — the engineering of electricity.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('mechanical-engineering', 'Mechanical Engineering', '⚙', '#78716c',
 'Forces, motion, materials and machines.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('civil-engineering', 'Civil Engineering', '🏗', '#d97706',
 'Infrastructure, structures and the built environment.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('architecture', 'Architecture', '🏛', '#b45309',
 'Designing spaces that are functional, safe and beautiful.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "creative"}'),
('astronomy-and-space-science', 'Astronomy & Space Science', '🪐', '#4f46e5',
 'Stars, planets and the universe beyond Earth.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "sciences"}'),
('environmental-science', 'Environmental Science', '🌍', '#16a34a',
 'How natural systems work and how humans affect them.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "sciences"}'),
('geography', 'Geography', '🗺', '#65a30d',
 'The physical and human geography of Earth.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "sciences"}'),
('history', 'History', '📜', '#92400e',
 'Understanding the past through evidence and interpretation.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "humanities"}'),
('political-science-and-civics', 'Political Science & Civics', '🏛', '#1d4ed8',
 'Power, governance, citizenship and political systems.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "humanities"}'),
('economics', 'Economics', '📈', '#059669',
 'How individuals and societies allocate scarce resources.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('finance-and-accounting', 'Finance & Accounting', '💰', '#ca8a04',
 'Money, markets, financial statements and valuation.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('business-and-entrepreneurship', 'Business & Entrepreneurship', '🚀', '#7c3aed',
 'Building and running organisations that create value.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "practical"}'),
('law', 'Law', '⚖', '#475569',
 'Rules, rights and the institutions that enforce them.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "humanities"}'),
('psychology', 'Psychology', '🧠', '#db2777',
 'The science of mind, behaviour and experience.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "sciences"}'),
('philosophy', 'Philosophy', '💭', '#9333ea',
 'Reasoning about knowledge, ethics, reality and meaning.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "humanities"}'),
('sociology', 'Sociology', '👥', '#e11d48',
 'The systematic study of human society and interaction.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "humanities"}'),
('languages-and-linguistics', 'Languages & Linguistics', '🗣', '#0284c7',
 'Structure, meaning and use of human language.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "languages"}'),
('literature-and-writing', 'Literature & Writing', '✍', '#be185d',
 'Reading deeply and writing clearly and persuasively.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "languages"}'),
('visual-arts-and-design', 'Visual Arts & Design', '🎨', '#ea580c',
 'Seeing, composing and creating visual works.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "creative"}'),
('music', 'Music', '🎵', '#7e22ce',
 'Theory, history and practice of organised sound.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "creative"}'),
('media-and-communication', 'Media & Communication', '📡', '#0f766e',
 'Producing and analysing media in a connected world.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "creative"}'),
('marketing', 'Marketing', '📣', '#c026d3',
 'Understanding audiences and creating demand.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "creative"}'),
('education-and-teaching', 'Education & Teaching', '🎓', '#2563eb',
 'How people learn and how to teach them well.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "practical"}'),
('agriculture', 'Agriculture', '🌾', '#4d7c0f',
 'Growing food, raising livestock and managing land.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "practical"}'),
('skilled-trades-and-craftsmanship', 'Skilled Trades & Craftsmanship', '🔨', '#a16207',
 'Hands-on mastery of practical crafts and trades.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "practical"}'),
('manufacturing-and-industrial-technology', 'Manufacturing & Industrial Technology', '🏭', '#57534e',
 'Turning materials into products at scale.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "practical"}'),
('robotics-and-automation', 'Robotics & Automation', '🦾', '#0891b2',
 'Machines that sense, decide and act.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "quantitative"}'),
('culinary-arts-and-food-science', 'Culinary Arts & Food Science', '🍳', '#f97316',
 'Cooking, flavour and the science of food.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "practical"}'),
('sports-science-and-physical-performance', 'Sports Science & Physical Performance', '🏃', '#dc2626',
 'How the body trains, performs and recovers.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "practical"}'),
('general-knowledge-and-interdisciplinary-studies', 'General Knowledge & Interdisciplinary Studies', '🌟', '#6366f1',
 'Connecting ideas across many fields of knowledge.',
 '{"stage_mastery": 70, "levels_per_stage": 4, "assessment_coverage": "incomplete", "category": "humanities"}')
ON CONFLICT (slug) DO NOTHING;