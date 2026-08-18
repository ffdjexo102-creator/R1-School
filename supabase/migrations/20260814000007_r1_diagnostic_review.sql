-- ============================================================================
-- 20260814000007 — R1 diagnostic review workflow + IMPOSSIBLE-tier grading
--
-- Generated from src/lib/r1/seed (single source of truth). Do not edit by hand;
-- re-run: node scripts/generate-r1-domain-seed.ts
--
-- 1. Questions: adds grading_mode + cognitive_target. Every domain
--    IMPOSSIBLE (free_text, difficulty 5) item is flipped to grading_mode
--    'human_review' — the engine NEVER auto-grades it (spec Parts 5, 7, 24).
-- 2. Attempts: persists the canonical five-question diagnostic form
--    (question_ids) so refresh/resume/submit always use the same form.
-- 3. Responses: is_correct becomes nullable (pending review); adds the
--    auditable review trail (review_status, review_note, reviewer_id,
--    reviewed_at). Auto-graded items carry their verdict immediately;
--    free-text items enter the queue as 'pending'.
-- 4. RLS: teachers/admins may UPDATE responses ONLY through the review
--    fields (verdict + note + reviewer + timestamp).
--
-- Rerunnable: every statement is guarded/idempotent.
-- ============================================================================

-- 1. Question schema -----------------------------------------------------------
ALTER TABLE public.r1_assessment_questions
    ADD COLUMN IF NOT EXISTS grading_mode VARCHAR(20) NOT NULL DEFAULT 'auto'
        CHECK (grading_mode IN ('auto', 'human_review'));
ALTER TABLE public.r1_assessment_questions
    ADD COLUMN IF NOT EXISTS cognitive_target VARCHAR(120);

COMMENT ON COLUMN public.r1_assessment_questions.grading_mode IS
'auto = deterministic server grading; human_review = free-text item graded by a teacher/admin (never auto-graded).';
COMMENT ON COLUMN public.r1_assessment_questions.cognitive_target IS
'What the item observes: knowledge recall, multi-step reasoning, transfer, design, proof…';

-- 2. Attempts: the canonical five-question diagnostic form ---------------------
ALTER TABLE public.r1_assessment_attempts
    ADD COLUMN IF NOT EXISTS question_ids JSONB;

COMMENT ON COLUMN public.r1_assessment_attempts.question_ids IS
'Question ids of the attempt''s five-item diagnostic form (one per tier 1..5).';

-- 3. Response review trail -----------------------------------------------------
ALTER TABLE public.r1_assessment_responses
    ALTER COLUMN is_correct DROP NOT NULL;

ALTER TABLE public.r1_assessment_responses
    ADD COLUMN IF NOT EXISTS review_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (review_status IN ('pending', 'reviewed_correct', 'reviewed_incorrect', 'reviewed_partial'));
ALTER TABLE public.r1_assessment_responses
    ADD COLUMN IF NOT EXISTS review_note TEXT;
ALTER TABLE public.r1_assessment_responses
    ADD COLUMN IF NOT EXISTS reviewer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.r1_assessment_responses
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

COMMENT ON COLUMN public.r1_assessment_responses.is_correct IS
'NULL while a human-review (free-text) answer awaits a teacher/admin verdict.';
COMMENT ON COLUMN public.r1_assessment_responses.review_status IS
'pending | reviewed_correct | reviewed_incorrect | reviewed_partial — auditable diagnostic evidence.';

CREATE INDEX IF NOT EXISTS idx_r1_responses_review_status
    ON public.r1_assessment_responses (review_status) WHERE review_status = 'pending';

-- 4. IMPOSSIBLE-tier conversion (40 domains, one item each) ---------------------
-- Converts the canonical difficulty-5 item of each domain's capstone skill to
-- a free-text, human-review challenge. Idempotent: repeated runs converge.
-- (Fresh databases already carry the free_text rows from migration 0005;
-- applied databases have their existing multiple_choice row converted.)
-- mathematics: IMPOSSIBLE tier (math-data-statistics)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete response states an explicit hypothesis and population; specifies random sampling and (ideally) random assignment; identifies plausible confounders (prior ability, teacher effects, school resources, selection into the method); explains why correlation is insufficient for causation; and hedges the conclusion accordingly. Partial credit for each solid element."',
    grading_mode = 'human_review',
    cognitive_target = 'experimental-design-and-statistical-inference',
    prompt = 'A school district wants to know whether a new teaching method raises test scores. Design the study: state the hypothesis and population, specify sampling and assignment, identify the confounders you must control, and explain why correlation between method use and scores cannot prove causation. Then state the strongest conclusion the data could support.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'mathematics'
  AND q.skill_code = 'math-data-statistics'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- physics: IMPOSSIBLE tier (phy-ohm-law)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"Strong answers distinguish the electric field inside the conductor (E = rho*J in the normal state, zero in steady superconducting state), explain how zero resistance follows from the absence of scattering, give the energy conservation argument (persistent current without dissipation), and propose a credible measurement (persistent-current decay over long times, or the Meissner effect)."',
    grading_mode = 'human_review',
    cognitive_target = 'multi-step-physical-reasoning-and-measurement-design',
    prompt = 'A long wire carries a steady current. In the normal state a voltage exists across the wire; in the superconducting state it vanishes. Explain both regimes at the level of electric fields and charge drift, give the energy argument that forbids Joule heating in a steady supercurrent, and propose a measurement that would convince you the wire is truly superconducting.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'physics'
  AND q.skill_code = 'phy-ohm-law'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- chemistry: IMPOSSIBLE tier (che-stoichiometry)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"Requires: mole conversion via n = m/M; carbon and hydrogen masses derived from CO2 and H2O; oxygen mass by difference; empirical formula C6H12; molecular formula consistent with M about 84 (C6H12); balanced equation C6H12 + 9 O2 -> 6 CO2 + 6 H2O; and an error analysis (incomplete combustion, water absorption from atmosphere, mass measurement precision)."',
    grading_mode = 'human_review',
    cognitive_target = 'multi-step-quantitative-reasoning-and-error-analysis',
    prompt = 'A student combusts 1.000 g of an unknown hydrocarbon and collects 3.14 g of CO2 and 1.29 g of H2O. Determine the empirical formula, propose the molecular formula if the molar mass is about 84 g/mol, write the balanced combustion equation, then identify the single largest source of experimental error and how you would reduce it.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'chemistry'
  AND q.skill_code = 'che-stoichiometry'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- biology: IMPOSSIBLE tier (bio-systems-biology)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A strong answer identifies the failed assumption (a single irreplaceable predator, no functional redundancy); offers a redesigned model with functional redundancy, competitive release, or alternative stable states; and proposes discriminating evidence such as diet analyses, repeated removal experiments, or long-term monitoring that distinguishes one mechanism from another."',
    grading_mode = 'human_review',
    cognitive_target = 'model-critique-and-evidence-based-redesign',
    prompt = 'A keystone predator is removed from a rocky intertidal community. A model predicts trophic collapse, yet field data show the community stabilises because a different predator takes over. Reconcile model with data: identify the assumption that failed, redesign the model, and state what new evidence would discriminate between the possible stabilising mechanisms.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'biology'
  AND q.skill_code = 'bio-systems-biology'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- medicine-and-health-sciences: IMPOSSIBLE tier (med-health-systems)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer gives a multi-component design (discharge planning, medication reconciliation, early follow-up, transitional care), an explicit causal mechanism per component, an evidence bar before scaling (randomised trial or matched registry), and metrics including adverse outcomes, readmission gaming, and workload shift to primary care."',
    grading_mode = 'human_review',
    cognitive_target = 'intervention-design-and-evidence-evaluation',
    prompt = 'Design a care-coordination intervention for a hospital with high 30-day readmission rates among elderly heart-failure patients. Specify the mechanism by which each component reduces readmission, the evidence threshold you would demand before scaling, and the metrics � including unintended consequences � you would track.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'medicine-and-health-sciences'
  AND q.skill_code = 'med-health-systems'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- computer-science: IMPOSSIBLE tier (csc-theory-computation)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer proves that every undecidable language A is many-one reducible to the Halting problem K (standard construction or dovetailing argument), is precise about m-reducibility versus Turing reducibility, and correctly scopes Rice''s theorem (properties of indices of computable functions, not arbitrary undecidable sets)."',
    grading_mode = 'human_review',
    cognitive_target = 'proof-construction-and-theorem-scoping',
    prompt = 'Prove or disprove: every undecidable language is reducible to the Halting Problem. Give the reduction argument in full, state precisely what it does and does not show about the structure of undecidable sets, and identify where Rice''s theorem applies to your argument.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'computer-science'
  AND q.skill_code = 'csc-theory-computation'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- software-engineering: IMPOSSIBLE tier (sft-software-maintenance)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer hypothesises concrete silent-corruption failure modes (partial writes, migration bugs, replication lag), designs detection (checksums, invariants, canary analysis, alerting on divergence), gives decision criteria for rollback versus forward-fix, and defines permanent changes (testing, observability, playbooks)."',
    grading_mode = 'human_review',
    cognitive_target = 'incident-analysis-and-reliability-engineering',
    prompt = 'A production incident silently corrupted 200 users'' data two weeks ago, and no alert fired. Write the incident analysis as a senior engineer: hypothesise the failure modes, design the detection mechanism that should have caught it, specify the rollback versus forward-fix decision criteria, and define the permanent engineering changes.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'software-engineering'
  AND q.skill_code = 'sft-software-maintenance'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- artificial-intelligence-and-machine-learning: IMPOSSIBLE tier (ai-applied-ml)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer diagnoses engagement-based metrics as a proxy failure, redesigns evaluation with user-defined quality signals (retention, satisfaction, follow-through), and specifies objective engineering, data changes and guardrails, with a validation plan (holdout on new metrics, counterfactual evaluation, monitoring) that resists Goodhart''s law."',
    grading_mode = 'human_review',
    cognitive_target = 'metric-design-and-model-evaluation',
    prompt = 'A recommendation model wins its A/B test but users complain about quality. Diagnose the metric misalignment, redesign the evaluation to include user-defined quality, and specify the model changes (objective, data, guardrails) with a validation plan that prevents Goodhart''s law from recurring.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'artificial-intelligence-and-machine-learning'
  AND q.skill_code = 'ai-applied-ml'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- data-science-and-statistics: IMPOSSIBLE tier (dsc-communicating-insights)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer defines the estimand, analyses confounders (store traits, timing, marketing) and selection bias, picks an identification strategy (difference-in-differences, matching, instrumental variables), specifies model and sensitivity analyses, and writes a memo whose causal language is honest."',
    grading_mode = 'human_review',
    cognitive_target = 'causal-inference-and-communication',
    prompt = 'A retailer asks which store layout increases sales, but you only have observational data. Construct the full analysis: state the estimand, identify confounding and selection bias, choose an identification strategy, specify the statistical model and sensitivity analyses, and write the decision memo with the exact language you would use to the CEO.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'data-science-and-statistics'
  AND q.skill_code = 'dsc-communicating-insights'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- cybersecurity: IMPOSSIBLE tier (cyb-secure-development)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer has a threat model with trust boundaries and adversary capabilities; layered controls (TLS, encryption at rest, signed URLs, input validation, access control, rate limiting, sandboxed processing); explicit residual risks; and a realistic penetration-testing plan covering auth bypass, traversal, malicious uploads and denial of service."',
    grading_mode = 'human_review',
    cognitive_target = 'threat-modelling-and-security-design',
    prompt = 'Design a secure upload-and-share feature for a web application holding sensitive documents. Produce a threat model (assets, adversaries, attack surface), the layered controls (transport, storage, access, injection, denial of service), the failure modes you accept, and a penetration-testing plan that would validate the design.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'cybersecurity'
  AND q.skill_code = 'cyb-secure-development'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- electronics-and-electrical-engineering: IMPOSSIBLE tier (ele-power-electronics)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer derives P_in = P_out / eta (125 W input, 25 W losses), breaks losses down (switching, conduction, magnetics, control), chooses a topology with justification (e.g. LLC or phase-shifted full bridge over flyback at this power), justifies switching-frequency trade-offs, and specifies an efficiency verification plan (calorimetric or precision power measurement)."',
    grading_mode = 'human_review',
    cognitive_target = 'power-stage-design-and-loss-analysis',
    prompt = 'An 80%-efficient charger converts mains AC to 100 W DC output. Derive the input power and the losses, then redesign the power stage to exceed 92% efficiency: choose a topology, switching frequency and component trade-offs, quantify where the remaining losses live, and state how you would verify the result.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'electronics-and-electrical-engineering'
  AND q.skill_code = 'ele-power-electronics'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- mechanical-engineering: IMPOSSIBLE tier (mec-design)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer identifies the weld-modelling gap (residual stress, heat-affected zone, defects), redesigns the workflow (weld geometry and submodelling, realistic boundary conditions, measured material data), specifies validation experiments (strain gauging, coupon and full-scale tests), and justifies safety factors that close the model-reality gap."',
    grading_mode = 'human_review',
    cognitive_target = 'simulation-validation-and-design-judgement',
    prompt = 'A welded beam assembly passes FEA but fails in a simple physical test because the model ignored weld defects and residual stress. Redesign the FEA workflow: define the modelling decisions that matter (welds, boundary conditions, material data), the validation experiments, and the safety factors that account for the gap between model and reality.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'mechanical-engineering'
  AND q.skill_code = 'mec-design'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- civil-engineering: IMPOSSIBLE tier (civ-sustainability)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer combines seawalls or levees with wetlands, dunes or living shorelines; sets hydraulic performance targets (return periods, overtopping limits); assigns design lives and maintenance regimes per component; and defines monitoring with adaptive triggers, showing how the elements interact for system-level resilience rather than isolated local protection."',
    grading_mode = 'human_review',
    cognitive_target = 'integrated-resilience-and-adaptive-design',
    prompt = 'Design a flood-resilience strategy for a coastal city combining hard and nature-based defences. Specify the hydraulic performance targets, the design lives of each component, the maintenance regime, and the monitoring that triggers adaptive changes. Quantify how each element contributes to system-level resilience, not just local protection.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'civil-engineering'
  AND q.skill_code = 'civ-sustainability'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- architecture: IMPOSSIBLE tier (arc-professional-practice)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer analyses liability (standard of care, contract allocation, insurance), identifies the documentation that matters (drawing revisions, RFIs, correspondence), designs a communication strategy, proposes process changes (QA/QC, verification steps), and states the ethical obligations at each step."',
    grading_mode = 'human_review',
    cognitive_target = 'professional-liability-and-ethical-practice',
    prompt = 'A site error costs money and the client blames the drawings. Construct the professional response: the liability analysis (who owns the error), the documentation that matters, the communication strategy, and the process changes that prevent recurrence � with the ethical obligations at each step.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'architecture'
  AND q.skill_code = 'arc-professional-practice'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- astronomy-and-space-science: IMPOSSIBLE tier (ast-exoplanets-astrobiology)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A strong answer builds the chain spectrum -> molecule -> chemistry -> process; lists abiotic alternates (photochemistry, geochemistry, instrumental false positives) at each link; and designs an observational program (multi-epoch transit spectroscopy, consistency across molecules, photochemical and forward modelling) that explicitly raises confidence step by step."',
    grading_mode = 'human_review',
    cognitive_target = 'evidence-chain-construction-and-observation-design',
    prompt = 'You observe a biosignature in an exoplanet atmosphere. Construct the argument chain from raw spectrum to the claim of life, list the abiotic alternative explanations at each link, and design the observation sequence (wavelengths, time baselines, model checks) that would raise confidence to the level used for a major discovery claim.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'astronomy-and-space-science'
  AND q.skill_code = 'ast-exoplanets-astrobiology'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- environmental-science: IMPOSSIBLE tier (env-systems-thinking)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"Needs a system map with economic, environmental and regulatory feedback loops; an analysis of externality and responsibility misalignment; a concrete policy (extended producer responsibility, border measures, domestic capacity) with realistic enforcement; and a leakage check showing the problem is not merely displaced."',
    grading_mode = 'human_review',
    cognitive_target = 'systems-analysis-and-policy-design',
    prompt = 'A nation exports plastic waste to a country with lax regulation. Analyse this as a systems problem: map the feedback loops, identify where responsibility and cost are misaligned, and design a policy intervention with a plausible enforcement mechanism that does not simply relocate the problem.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'environmental-science'
  AND q.skill_code = 'env-systems-thinking'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- geography: IMPOSSIBLE tier (geo-environmental-geography)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer explains the coupling of subsidence and sea-level rise, compares options (seawalls, managed retreat, aquifer recharge, zoning) with time horizons and costs, and addresses governance: institutions, funding, stakeholders and equity �\u001d with explicit monitoring and triggers for adaptation."',
    grading_mode = 'human_review',
    cognitive_target = 'integrated-assessment-and-governance-design',
    prompt = 'A coastal city is sinking from groundwater extraction while sea level rises. Produce an integrated adaptation strategy: quantify the coupled drivers, compare structural and non-structural options with their cost and benefit time horizons, and identify the governance arrangement that makes implementation possible.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'geography'
  AND q.skill_code = 'geo-environmental-geography'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- history: IMPOSSIBLE tier (his-heritage)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer treats heritage as multivocal (whose history counts, including workers'' memories), quantifies the economic and cultural trade-offs, proposes a legitimate participatory decision process, and ends with a concrete plan (adaptive reuse, commemoration, or redevelopment) with explicit success criteria."',
    grading_mode = 'human_review',
    cognitive_target = 'interpretive-judgement-and-participatory-decision-making',
    prompt = 'A town must decide the future of a factory district residents associate with hardship. Construct the heritage evaluation: whose history counts, the economic and cultural trade-offs, the decision process that is legitimate, and a concrete preservation-or-redevelopment plan with its criteria for success.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'history'
  AND q.skill_code = 'his-heritage'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- political-science-and-civics: IMPOSSIBLE tier (pol-civic)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer explores both interpretations with institutional theory, identifies design features that distinguish legitimate regulation from suppression (generality of application, due process, independent review), lists accountability mechanisms (courts, elections, media, civil society), and specifies the empirical evidence that would discriminate between the interpretations."',
    grading_mode = 'human_review',
    cognitive_target = 'institutional-analysis-and-evidence-standards',
    prompt = 'A government restricts NGO activity. Analyse this through institutional theory: the plausible public-interest justifications, the design features that distinguish legitimate regulation from suppression, the accountability mechanisms available to citizens, and the empirical evidence you would demand before accepting either interpretation.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'political-science-and-civics'
  AND q.skill_code = 'pol-civic'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- economics: IMPOSSIBLE tier (eco-public-choice)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer formalises the prisoner''s dilemma / public-goods payoff structure, demonstrates the free-rider and holdout logic of voluntary agreement, compares taxes, cap-and-trade and liability under uncertainty (including a Weitzman-style price-versus-quantity argument), and states the conditions under which each dominates."',
    grading_mode = 'human_review',
    cognitive_target = 'game-theoretic-modelling-and-policy-comparison',
    prompt = 'Two firms pollute a river; neither cleans up. Build the game-theoretic model of this externality, show why voluntary agreements fail, compare the policy instruments (Pigouvian tax, cap-and-trade, liability rules) under uncertainty, and specify when each instrument dominates.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'economics'
  AND q.skill_code = 'eco-public-choice'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- finance-and-accounting: IMPOSSIBLE tier (fin-ethics)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer covers restatement obligations (correctness, materiality), legal and reputational exposure, the proper sequencing of disclosures (auditor, board, regulators, then market), the internal control changes required, and an explicit analysis of the ethical trade-offs at each step (transparency versus market impact)."',
    grading_mode = 'human_review',
    cognitive_target = 'ethical-decision-framework-and-disclosure-design',
    prompt = 'A firm discovers its auditor''s methodology overstated profit for three years. Construct the response framework: the accounting restatement obligations, the legal and reputational analysis, the sequencing of disclosures, and the internal controls that must change � with the exact ethical trade-offs at each step.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'finance-and-accounting'
  AND q.skill_code = 'fin-ethics'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- business-and-entrepreneurship: IMPOSSIBLE tier (bus-ethics-csr)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer specifies information gathering (audits, local interviews, supply-chain mapping), builds a remediation versus exit decision with costs and risks, maps stakeholders and their legitimate claims, and proposes governance changes (code of conduct, monitoring, escalation, worker voice), ending with a justified recommendation that acknowledges the trade-offs."',
    grading_mode = 'human_review',
    cognitive_target = 'ethical-decision-making-under-uncertainty',
    prompt = 'A supplier uses child labour. Construct the sourcing decision under uncertainty: the information you would gather, the remediation versus exit analysis, the stakeholder mapping, and the supply-chain governance changes that make the dilemma less likely to recur. Justify your recommendation with the trade-offs.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'business-and-entrepreneurship'
  AND q.skill_code = 'bus-ethics-csr'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- law: IMPOSSIBLE tier (law-legal-reasoning)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer sets out the conflict-resolution doctrine (hierarchy of courts, later versus earlier authority, distinguishing on material facts), correctly separates ratio from obiter, produces a model judgment with the reasoning that governs, and identifies where formalist reasoning reaches its limits (values, policy, factual uncertainty)."',
    grading_mode = 'human_review',
    cognitive_target = 'legal-reasoning-and-judgment-construction',
    prompt = 'Two precedents conflict and the court chooses one. Construct the proper judicial reasoning: the doctrine for resolving conflict (hierarchy, chronology, distinguishing), the role of obiter versus ratio, and a model judgment explaining why one precedent governs. Identify the limits of formalist reasoning in this case.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'law'
  AND q.skill_code = 'law-legal-reasoning'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- psychology: IMPOSSIBLE tier (psy-psychological-reasoning)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer specifies a randomised controlled design (waitlist or active control), randomisation and blinding of assessors, pre-registered analysis, multiple outcome measures, and handling of regression to the mean, Hawthorne effects and demand characteristics �\u001d and states plainly that the original design cannot support causal claims."',
    grading_mode = 'human_review',
    cognitive_target = 'research-design-and-validity-reasoning',
    prompt = 'A study claims an app raises happiness, measured with a pre/post design and no control group. Rebuild the study so it can support a causal claim: specify design, sampling, blinding, outcome measures, the analysis plan, and the threats to validity you must rule out. State which claims the original study could never support.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'psychology'
  AND q.skill_code = 'psy-psychological-reasoning'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- philosophy: IMPOSSIBLE tier (phi-applied-philosophy)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer applies each framework to the case (consequences, duties and rights, character of the institution), identifies the empirical facts that matter (discrimination metrics, irrelevance of protected attributes, transparency), derives the design changes each framework requires, and defends a position with structured arguments."',
    grading_mode = 'human_review',
    cognitive_target = 'applied-ethics-and-argument-construction',
    prompt = 'An AI system denies loans using biased data. Construct the applied ethical analysis: the moral frameworks at stake (consequentialist, deontological, virtue-based), the empirical facts that matter, the design changes each framework requires, and the argument for the position you defend.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'philosophy'
  AND q.skill_code = 'phi-applied-philosophy'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- sociology: IMPOSSIBLE tier (soc-global-society)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer engages globalisation theories (homogenisation, hybridisation, glocalisation), designs evidence collection that could distinguish them (consumption practices, ritual continuity, identity discourse), and analyses the normative stakes of interpreting the case as either hybridity or disguised homogenisation."',
    grading_mode = 'human_review',
    cognitive_target = 'theory-application-and-evidence-design',
    prompt = 'A culture adopts global brands yet keeps local festivals. Analyse this as a case of cultural globalisation: the theories that explain hybridity, the evidence you would collect to distinguish hybridity from homogenisation, and the normative stakes of each interpretation.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'sociology'
  AND q.skill_code = 'soc-global-society'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- languages-and-linguistics: IMPOSSIBLE tier (lan-typology)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer marshals the sociolinguistic evidence (transfer of literacy skills, identity and attainment effects), designs an additive bilingual policy that serves the school''s goals while respecting linguistic rights, and defines evaluation criteria for success (attainment, language maintenance, wellbeing)."',
    grading_mode = 'human_review',
    cognitive_target = 'evidence-synthesis-and-policy-design',
    prompt = 'A school punishes students for speaking their home language. Analyse this through sociolinguistics: the evidence on first-language maintenance and academic transfer, the policy design that respects both the school''s goals and linguistic rights, and the evaluation criteria for success.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'languages-and-linguistics'
  AND q.skill_code = 'lan-typology'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- literature-and-writing: IMPOSSIBLE tier (lit-creative)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer distinguishes the levels of revision (structural, sentence, word), sets reader-based criteria for judging a draft (clarity, coherence, effect on audience), and gives a concrete revision protocol (outline-check, transition repair, sentence tightening, read-aloud) with measurable evidence of improvement."',
    grading_mode = 'human_review',
    cognitive_target = 'revision-process-design-and-criteria-setting',
    prompt = 'A first draft is messy and the writer sends it out unchanged. Construct the revision process: the levels at which revision operates (structure, sentence, word), the reader-based criteria for judging a draft, and a concrete revision protocol with its evidence of improvement.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'literature-and-writing'
  AND q.skill_code = 'lit-creative'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- visual-arts-and-design: IMPOSSIBLE tier (art-artistic-process)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer analyses perceptual and procedural causes of overworking (loss of value hierarchy, wet-over-wet mud, endless correction), states stopping criteria professionals use (freshness, focal clarity, intention check), and designs a studio protocol �\u001d structured evaluation, timeboxing, planned alternatives �\u001d that keeps ambition without destroying the work."',
    grading_mode = 'human_review',
    cognitive_target = 'artistic-judgement-and-process-design',
    prompt = 'A painter reworks a canvas until it becomes muddy. Analyse the failure: the perceptual and procedural causes of overworking, the stopping criteria professional artists use, and a studio protocol (evaluation, timeboxing, alternatives) that preserves ambition without overworking.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'visual-arts-and-design'
  AND q.skill_code = 'art-artistic-process'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- music: IMPOSSIBLE tier (mus-ensemble)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer gives criteria separating error from expressive choice (harmonic function, context, repetition, intention), analyses the recovery skills demonstrated (harmonic adjustment, continuity, rhythmic integrity), and designs coaching for both accuracy and resilient performance under pressure."',
    grading_mode = 'human_review',
    cognitive_target = 'evaluative-judgement-and-coaching-design',
    prompt = 'A soloist plays a wrong note and continues seamlessly. Evaluate the performance: the criteria that separate error from expressive choice, the recovery skills demonstrated, and how a director should coach both accuracy and resilient performance under pressure.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'music'
  AND q.skill_code = 'mus-ensemble'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- media-and-communication: IMPOSSIBLE tier (mcom-audience-analysis)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer identifies the sampling-frame problem (followers are not the market), analyses the direction of the selection bias, designs a mixed-methods plan (probability sampling, interviews, secondary data), and provides the exact reporting language that discloses the limitation honestly."',
    grading_mode = 'human_review',
    cognitive_target = 'research-methodology-and-honest-reporting',
    prompt = 'A company surveys only its own followers to size the whole market. Construct the corrected research design: the sampling frame problem, the selection bias it produces, the mixed-methods plan that would fix it, and the exact reporting language that would have disclosed the limitation.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'media-and-communication'
  AND q.skill_code = 'mcom-audience-analysis'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- marketing: IMPOSSIBLE tier (mkt-marketing-ethics)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer diagnoses the vanity-metric failure (clicks uncoupled from value), redesigns the KPI hierarchy around customer value (satisfaction, retention, lifetime value), and specifies organisational levers �\u001d incentive redesign, experimentation culture, governance of metric definitions �\u001d that make the new metrics durable."',
    grading_mode = 'human_review',
    cognitive_target = 'metric-system-design-and-organisational-change',
    prompt = 'A campaign generates clicks but the product disappoints customers. Diagnose the metric system failure, redesign the KPI hierarchy around customer value rather than engagement, and specify the organisational changes (incentives, testing, governance) that make the new metrics stick.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'marketing'
  AND q.skill_code = 'mkt-marketing-ethics'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- education-and-teaching: IMPOSSIBLE tier (edu-teacher-professionalism)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer states the confidentiality obligations (legal and professional), specifies the reporting path (to leadership, not public airing), designs support for the affected student, proposes school-policy changes, and gives the ethical reasoning at each step."',
    grading_mode = 'human_review',
    cognitive_target = 'professional-ethics-and-policy-design',
    prompt = 'A colleague reveals a student''s private struggles publicly. Construct the professional response: the confidentiality obligations, the reporting path, the support for the student, and the school-policy changes that would prevent recurrence � with the ethical reasoning for each step.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'education-and-teaching'
  AND q.skill_code = 'edu-teacher-professionalism'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- agriculture: IMPOSSIBLE tier (agr-sustainability)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer quantifies erosion drivers (wind exposure, bare soil, tillage, residue removal), selects interventions with cost and time horizons (cover crops, conservation tillage, windbreaks, rotation), and specifies monitoring that verifies improvement (soil organic matter, residue cover, yield stability, erosion indicators)."',
    grading_mode = 'human_review',
    cognitive_target = 'systems-design-and-monitoring',
    prompt = 'A farm loses topsoil to wind each year. Design the conservation system: quantify the erosion drivers, choose the interventions (cover crops, tillage change, windbreaks, rotation) with their cost horizons, and specify the monitoring that verifies soil-health improvement.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'agriculture'
  AND q.skill_code = 'agr-sustainability'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- skilled-trades-and-craftsmanship: IMPOSSIBLE tier (trd-site-safety)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer analyses the legal and insurance exposure (licensing law, liability, void coverage), designs the communication approach (firm, documented, respectful refusal), specifies the escalation path, and proposes safety-culture changes (induction, signage, management support) that reduce such requests."',
    grading_mode = 'human_review',
    cognitive_target = 'professional-judgement-and-safety-culture',
    prompt = 'A client asks a worker to do a job beyond their licence. Construct the professional response: the legal and insurance exposure, the communication approach, the escalation path, and the safety-culture changes that make such requests less likely.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'skilled-trades-and-craftsmanship'
  AND q.skill_code = 'trd-site-safety'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- manufacturing-and-industrial-technology: IMPOSSIBLE tier (mfg-industry-4)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer builds an evidence framework tracking productivity, employment and margins over time, performs the causal analysis that separates efficiency gains from automation displacement, and analyses policy levers (retraining, transition support, ownership of gains) with honest conclusions about distribution."',
    grading_mode = 'human_review',
    cognitive_target = 'evidence-framework-and-causal-analysis',
    prompt = 'A factory cuts waste and energy while raising output. Evaluate the claim that sustainability costs jobs: build the evidence framework (productivity, employment, margins over time), the causal analysis separating efficiency gains from automation displacement, and the policy levers that shape the distribution of the gains.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'manufacturing-and-industrial-technology'
  AND q.skill_code = 'mfg-industry-4'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- robotics-and-automation: IMPOSSIBLE tier (rob-design)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer ranks environmental failure modes (dust ingress, vibration-induced resonance, thermal drift, EMI, moisture), redesigns the system (sealed enclosures, vibration isolation, filtering and sensor redundancy, robust control), and specifies an accelerated test protocol (HALT or HASS) with pass criteria tied to field conditions."',
    grading_mode = 'human_review',
    cognitive_target = 'reliability-analysis-and-test-protocol-design',
    prompt = 'A robot works in a clean lab but fails in a dusty, vibrating factory. Produce the reliability engineering analysis: rank the environmental failure modes, redesign sensing, control and mechanics for robustness, and specify the accelerated testing protocol that proves the design before deployment.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'robotics-and-automation'
  AND q.skill_code = 'rob-design'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- culinary-arts-and-food-science: IMPOSSIBLE tier (cul-global-cuisine)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer gives criteria separating appreciation from appropriation (power, consent, context, benefit), specifies the economic and cultural evidence needed, and proposes concrete practices �\u001d attribution, employment, sourcing, education �\u001d that would change the assessment of the case."',
    grading_mode = 'human_review',
    cognitive_target = 'cultural-analysis-and-practice-design',
    prompt = 'A restaurant profits from a cuisine but employs none of its people. Construct the cultural-appropriation analysis: the criteria that separate appreciation from appropriation, the economic and cultural evidence needed, and the concrete practices (attribution, employment, sourcing, education) that would change the assessment.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'culinary-arts-and-food-science'
  AND q.skill_code = 'cul-global-cuisine'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- sports-science-and-physical-performance: IMPOSSIBLE tier (spo-sports-psychology)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"Needs explicit theoretical grounding (e.g. attribution retraining or self-efficacy building), concrete intervention components (imagery, process goals, reframing), measurement (self-efficacy, anxiety, performance indicators) with timelines, and a design that controls for placebo effects and addresses the unique pressure of finals."',
    grading_mode = 'human_review',
    cognitive_target = 'intervention-design-and-measurement',
    prompt = 'A team has lost three finals in a row and morale collapses. Design an evidence-based psychological intervention: specify the theory (attribution, self-efficacy, or another), the delivery format, the outcome measures with timelines, and how you would guard against placebo effects and the pressure of a future final.',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'sports-science-and-physical-performance'
  AND q.skill_code = 'spo-sports-psychology'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- general-knowledge-and-interdisciplinary-studies: IMPOSSIBLE tier (gen-ethics-reasoning)
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = '"A complete answer makes each definition of fairness explicit, separates the empirical claims from the normative ones, designs a resolution procedure both sides could accept (negotiation, adjudication, fair process), and correctly classifies the question type, including where it straddles categories."',
    grading_mode = 'human_review',
    cognitive_target = 'conceptual-analysis-and-argument-reconstruction',
    prompt = 'Two people argue past each other because they define ''fair'' differently. Reconstruct the argument: make each definition explicit, identify the empirical claims each side depends on, and design a resolution procedure that is legitimate to both. State what kind of question this is (normative, empirical, or conceptual).',
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = '{"time_limit_seconds":600,"dimensions":{"reasoning":1,"transfer":1,"independence":1,"curiosity":0.7}}'
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = 'general-knowledge-and-interdisciplinary-studies'
  AND q.skill_code = 'gen-ethics-reasoning'
  AND q.difficulty = 5
  AND q.is_active = TRUE;

-- 5. RLS: staff review updates (verdict + note + reviewer + timestamp only) ---
DROP POLICY IF EXISTS r1_responses_staff_review ON public.r1_assessment_responses;
CREATE POLICY r1_responses_staff_review ON public.r1_assessment_responses
    FOR UPDATE TO authenticated
    USING (public.is_admin() OR public.is_teacher())
    WITH CHECK (
        (public.is_admin() OR public.is_teacher())
        AND review_status IN ('reviewed_correct', 'reviewed_incorrect', 'reviewed_partial')
        AND reviewer_id IS NOT NULL
        AND reviewed_at IS NOT NULL
    );

