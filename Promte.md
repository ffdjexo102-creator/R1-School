# R1 SCHOOL — REAL DIAGNOSTIC, LEARNING STRATEGY AND PERSONALIZED PATH MASTER SPECIFICATION
VERSION: 2.0 — IMPLEMENTATION SPECIFICATION
STATUS: AUTHORITATIVE PRODUCT AND ENGINEERING REQUIREMENT
PURPOSE: Replace prototype-like diagnostic behavior with a real, evidence-driven learning system.
IMPORTANT: Every requirement below describes behavior that must exist in the application, not a comment, mock, placeholder, or future intention.
IMPORTANT: A green build proves software integrity; it does not prove educational completeness.
IMPORTANT: A registry is data infrastructure, not a finished domain.
IMPORTANT: A profile label is not personalization unless it changes actual instructional behavior.
IMPORTANT: A path is not personalized unless its ordering and content decisions are derived from learner state.
IMPORTANT: 'Coming soon' is acceptable only when the product specification explicitly permits an unavailable domain; it is not acceptable as a substitute for required implementation.
IMPORTANT: Do not manufacture evidence merely to make every domain appear complete.
IMPORTANT: Preserve the existing R1 architecture when it is correct; modify it when the current behavior violates this specification.
IMPORTANT: Before editing, inspect the existing engine, schema, routes, Welcome UI, question bank, placement logic, adaptation logic, and tests.
IMPORTANT: Produce a traceable implementation: UI event -> API -> validated state -> deterministic engine -> database -> UI result.

# 1. PRODUCT CONTRACT
The learner enters R1 School and selects a subject or domain to learn.
The Welcome Experience is a mandatory diagnostic gate for accounts that have not completed it.
The diagnostic must determine a defensible starting state from observed performance.
The starting state is domain-specific; a mathematics placement does not imply the same placement in biology.
The system must distinguish knowledge from learning-process evidence.
The system must distinguish measured evidence from inferred hypotheses.
Every strong learner classification must have an evidence threshold.
When evidence is insufficient, the system must explicitly report insufficient evidence rather than inventing a result.
The learner must never be able to improve a diagnostic score by repeatedly guessing until the correct option appears.
A wrong first answer is a valid observation and must remain wrong even if the learner knows the answer afterward.
Timing is part of the evidence model, but speed must never be interpreted without accuracy and difficulty context.
The diagnostic must escalate difficulty deliberately rather than randomly.
The final result must be reproducible from persisted responses and the version of the diagnostic rules used.
The learning strategy must be an executable configuration consumed by lesson/path generation.
The path must be generated from the actual skill graph and learner state.
Continuous progress must update mastery without silently rewriting historical diagnostic evidence.
The LLM may generate instructional content but must not become the authoritative scorer or placement engine.

# 2. NON-NEGOTIABLE ANSWER INTEGRITY
The client must never receive the authoritative correct answer before submitting the response.
The client must never receive a trusted correctness field that it can modify.
The server must resolve the question from the persisted assessment attempt.
The server must verify that the submitted question belongs to the current user's active attempt.
The server must verify that the question has not already been answered.
The server must reject duplicate submissions even under a race condition.
The server must grade the first submitted answer only.
If the first answer is wrong, the response is recorded as wrong and the question closes.
The UI must immediately advance after either a correct or incorrect answer.
The UI must not shake and wait for a second attempt as a grading mechanism.
The UI must not reveal the correct option before the response is committed.
The UI may show correctness after commitment if the diagnostic design permits feedback, but feedback must not create another attempt.
The diagnostic result must use the original response, not a later corrected response.

# 3. TIMER CONTRACT
A timed question receives a timer configuration from trusted question metadata.
The timer starts automatically when the question becomes active.
There is no Start Timer button.
The timer start event must be recorded or reconstructable.
The timer stops when the first answer submission is accepted by the server.
The timer does not stop merely because the browser renders a new component.
The server must calculate or validate response duration using trusted timestamps where feasible.
Client-provided duration may be retained as telemetry but cannot override server timestamps.
Minimum response duration clamps must prevent negative, zero, or obviously impossible values.
Maximum duration clamps must prevent manipulated values from dominating the diagnostic.
Timeout behavior must be explicit: timeout counts as a final response with its own evidence semantics.
A timeout must advance to the next item.
A timeout must never reopen the item.
Timer behavior must be tested with fake timers and API-level tests.

# 4. DIAGNOSTIC DIFFICULTY
Every diagnostic item must have a difficulty value and a difficulty band.
Use the bands Easy, Basic, Intermediate, Advanced, Expert, and Extreme.
Difficulty is a property of the item, not merely a UI label.
The engine must know the difference between an easy recall item and an advanced transfer item.
Difficulty selection must consider current evidence.
The first items should establish a reliable baseline rather than immediately seek maximum difficulty.
Correct performance at a difficulty band should permit escalation when evidence remains reliable.
Incorrect performance should cause controlled adjustment rather than an arbitrary failure.
Difficulty escalation must avoid repeated measurement of the same skill.
The engine should seek information gain: questions should discriminate between plausible learner states.
The system must record the difficulty encountered by the learner.
Future calibration should be possible from historical response data.
Do not claim psychometric calibration until real response data supports it.
Design the schema so item difficulty can later be calibrated with IRT or another validated method.
The diagnostic must remain deterministic when given the same seed, bank version, and learner state.
Randomization may prevent memorization, but randomization must not change the intended measurement construct.

# 5. FORTY DOMAIN IMPLEMENTATION SPECIFICATION
## 5.1 Agriculture
Canonical slug: agriculture
Primary diagnostic skills: soil science, crop production, plant biology, irrigation, livestock, farm economics.
Agriculture must have a real skill graph rather than a single flat list of questions.
Each primary skill in Agriculture must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Agriculture questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Agriculture diagnostic metadata must declare which dimensions an item is permitted to measure.
Agriculture difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Agriculture must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Agriculture path generation must repair blocking prerequisites before recommending dependent advanced skills.
Agriculture must persist domain-specific mastery independently from every other domain.
Agriculture must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Agriculture must expose coverage status based on actual executable data, not a manually chosen boolean.
Agriculture must have at least one integration test proving a complete diagnostic path when marked operational.
Agriculture must have at least one test proving answer keys are not returned to the client.
Agriculture must have at least one test proving a wrong first answer cannot be retried.
Agriculture must have at least one test proving the resulting learner state is persisted.
Agriculture must have at least one test proving path ordering respects prerequisites.
Agriculture must define the instructional strategy modifiers that matter for its disciplinary structure.
Agriculture must not use the same question text for multiple skills merely to increase item count.
Agriculture must not declare mastery solely because the learner answered one item correctly.
Agriculture must not declare incompetence solely because the learner missed one extreme item.
Agriculture must preserve raw response evidence so scoring can be audited.
Agriculture must support versioned question banks so later edits do not invalidate historical diagnostics.
Agriculture must distinguish domain knowledge evidence from general learning-process evidence.
Agriculture must provide learner-readable explanations of why a path item was selected.
Agriculture must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.2 Architecture
Canonical slug: architecture
Primary diagnostic skills: architectural design, structures, materials, building systems, spatial planning, history.
Architecture must have a real skill graph rather than a single flat list of questions.
Each primary skill in Architecture must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Architecture questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Architecture diagnostic metadata must declare which dimensions an item is permitted to measure.
Architecture difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Architecture must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Architecture path generation must repair blocking prerequisites before recommending dependent advanced skills.
Architecture must persist domain-specific mastery independently from every other domain.
Architecture must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Architecture must expose coverage status based on actual executable data, not a manually chosen boolean.
Architecture must have at least one integration test proving a complete diagnostic path when marked operational.
Architecture must have at least one test proving answer keys are not returned to the client.
Architecture must have at least one test proving a wrong first answer cannot be retried.
Architecture must have at least one test proving the resulting learner state is persisted.
Architecture must have at least one test proving path ordering respects prerequisites.
Architecture must define the instructional strategy modifiers that matter for its disciplinary structure.
Architecture must not use the same question text for multiple skills merely to increase item count.
Architecture must not declare mastery solely because the learner answered one item correctly.
Architecture must not declare incompetence solely because the learner missed one extreme item.
Architecture must preserve raw response evidence so scoring can be audited.
Architecture must support versioned question banks so later edits do not invalidate historical diagnostics.
Architecture must distinguish domain knowledge evidence from general learning-process evidence.
Architecture must provide learner-readable explanations of why a path item was selected.
Architecture must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.3 Artificial Intelligence & Machine Learning
Canonical slug: artificial-intelligence-and-machine-learning
Primary diagnostic skills: linear algebra, probability, supervised learning, unsupervised learning, optimization, model evaluation.
Artificial Intelligence & Machine Learning must have a real skill graph rather than a single flat list of questions.
Each primary skill in Artificial Intelligence & Machine Learning must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Artificial Intelligence & Machine Learning questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Artificial Intelligence & Machine Learning diagnostic metadata must declare which dimensions an item is permitted to measure.
Artificial Intelligence & Machine Learning difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Artificial Intelligence & Machine Learning must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Artificial Intelligence & Machine Learning path generation must repair blocking prerequisites before recommending dependent advanced skills.
Artificial Intelligence & Machine Learning must persist domain-specific mastery independently from every other domain.
Artificial Intelligence & Machine Learning must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Artificial Intelligence & Machine Learning must expose coverage status based on actual executable data, not a manually chosen boolean.
Artificial Intelligence & Machine Learning must have at least one integration test proving a complete diagnostic path when marked operational.
Artificial Intelligence & Machine Learning must have at least one test proving answer keys are not returned to the client.
Artificial Intelligence & Machine Learning must have at least one test proving a wrong first answer cannot be retried.
Artificial Intelligence & Machine Learning must have at least one test proving the resulting learner state is persisted.
Artificial Intelligence & Machine Learning must have at least one test proving path ordering respects prerequisites.
Artificial Intelligence & Machine Learning must define the instructional strategy modifiers that matter for its disciplinary structure.
Artificial Intelligence & Machine Learning must not use the same question text for multiple skills merely to increase item count.
Artificial Intelligence & Machine Learning must not declare mastery solely because the learner answered one item correctly.
Artificial Intelligence & Machine Learning must not declare incompetence solely because the learner missed one extreme item.
Artificial Intelligence & Machine Learning must preserve raw response evidence so scoring can be audited.
Artificial Intelligence & Machine Learning must support versioned question banks so later edits do not invalidate historical diagnostics.
Artificial Intelligence & Machine Learning must distinguish domain knowledge evidence from general learning-process evidence.
Artificial Intelligence & Machine Learning must provide learner-readable explanations of why a path item was selected.
Artificial Intelligence & Machine Learning must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.4 Astronomy & Space Science
Canonical slug: astronomy-and-space-science
Primary diagnostic skills: celestial mechanics, stellar physics, planetary science, observation, cosmology, space systems.
Astronomy & Space Science must have a real skill graph rather than a single flat list of questions.
Each primary skill in Astronomy & Space Science must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Astronomy & Space Science questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Astronomy & Space Science diagnostic metadata must declare which dimensions an item is permitted to measure.
Astronomy & Space Science difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Astronomy & Space Science must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Astronomy & Space Science path generation must repair blocking prerequisites before recommending dependent advanced skills.
Astronomy & Space Science must persist domain-specific mastery independently from every other domain.
Astronomy & Space Science must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Astronomy & Space Science must expose coverage status based on actual executable data, not a manually chosen boolean.
Astronomy & Space Science must have at least one integration test proving a complete diagnostic path when marked operational.
Astronomy & Space Science must have at least one test proving answer keys are not returned to the client.
Astronomy & Space Science must have at least one test proving a wrong first answer cannot be retried.
Astronomy & Space Science must have at least one test proving the resulting learner state is persisted.
Astronomy & Space Science must have at least one test proving path ordering respects prerequisites.
Astronomy & Space Science must define the instructional strategy modifiers that matter for its disciplinary structure.
Astronomy & Space Science must not use the same question text for multiple skills merely to increase item count.
Astronomy & Space Science must not declare mastery solely because the learner answered one item correctly.
Astronomy & Space Science must not declare incompetence solely because the learner missed one extreme item.
Astronomy & Space Science must preserve raw response evidence so scoring can be audited.
Astronomy & Space Science must support versioned question banks so later edits do not invalidate historical diagnostics.
Astronomy & Space Science must distinguish domain knowledge evidence from general learning-process evidence.
Astronomy & Space Science must provide learner-readable explanations of why a path item was selected.
Astronomy & Space Science must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.5 Biology
Canonical slug: biology
Primary diagnostic skills: cell biology, genetics, evolution, physiology, ecology, molecular biology.
Biology must have a real skill graph rather than a single flat list of questions.
Each primary skill in Biology must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Biology questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Biology diagnostic metadata must declare which dimensions an item is permitted to measure.
Biology difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Biology must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Biology path generation must repair blocking prerequisites before recommending dependent advanced skills.
Biology must persist domain-specific mastery independently from every other domain.
Biology must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Biology must expose coverage status based on actual executable data, not a manually chosen boolean.
Biology must have at least one integration test proving a complete diagnostic path when marked operational.
Biology must have at least one test proving answer keys are not returned to the client.
Biology must have at least one test proving a wrong first answer cannot be retried.
Biology must have at least one test proving the resulting learner state is persisted.
Biology must have at least one test proving path ordering respects prerequisites.
Biology must define the instructional strategy modifiers that matter for its disciplinary structure.
Biology must not use the same question text for multiple skills merely to increase item count.
Biology must not declare mastery solely because the learner answered one item correctly.
Biology must not declare incompetence solely because the learner missed one extreme item.
Biology must preserve raw response evidence so scoring can be audited.
Biology must support versioned question banks so later edits do not invalidate historical diagnostics.
Biology must distinguish domain knowledge evidence from general learning-process evidence.
Biology must provide learner-readable explanations of why a path item was selected.
Biology must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.6 Business & Entrepreneurship
Canonical slug: business-and-entrepreneurship
Primary diagnostic skills: business models, operations, strategy, entrepreneurship, management, decision analysis.
Business & Entrepreneurship must have a real skill graph rather than a single flat list of questions.
Each primary skill in Business & Entrepreneurship must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Business & Entrepreneurship questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Business & Entrepreneurship diagnostic metadata must declare which dimensions an item is permitted to measure.
Business & Entrepreneurship difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Business & Entrepreneurship must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Business & Entrepreneurship path generation must repair blocking prerequisites before recommending dependent advanced skills.
Business & Entrepreneurship must persist domain-specific mastery independently from every other domain.
Business & Entrepreneurship must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Business & Entrepreneurship must expose coverage status based on actual executable data, not a manually chosen boolean.
Business & Entrepreneurship must have at least one integration test proving a complete diagnostic path when marked operational.
Business & Entrepreneurship must have at least one test proving answer keys are not returned to the client.
Business & Entrepreneurship must have at least one test proving a wrong first answer cannot be retried.
Business & Entrepreneurship must have at least one test proving the resulting learner state is persisted.
Business & Entrepreneurship must have at least one test proving path ordering respects prerequisites.
Business & Entrepreneurship must define the instructional strategy modifiers that matter for its disciplinary structure.
Business & Entrepreneurship must not use the same question text for multiple skills merely to increase item count.
Business & Entrepreneurship must not declare mastery solely because the learner answered one item correctly.
Business & Entrepreneurship must not declare incompetence solely because the learner missed one extreme item.
Business & Entrepreneurship must preserve raw response evidence so scoring can be audited.
Business & Entrepreneurship must support versioned question banks so later edits do not invalidate historical diagnostics.
Business & Entrepreneurship must distinguish domain knowledge evidence from general learning-process evidence.
Business & Entrepreneurship must provide learner-readable explanations of why a path item was selected.
Business & Entrepreneurship must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.7 Chemistry
Canonical slug: chemistry
Primary diagnostic skills: atomic structure, bonding, stoichiometry, thermochemistry, kinetics, equilibrium.
Chemistry must have a real skill graph rather than a single flat list of questions.
Each primary skill in Chemistry must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Chemistry questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Chemistry diagnostic metadata must declare which dimensions an item is permitted to measure.
Chemistry difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Chemistry must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Chemistry path generation must repair blocking prerequisites before recommending dependent advanced skills.
Chemistry must persist domain-specific mastery independently from every other domain.
Chemistry must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Chemistry must expose coverage status based on actual executable data, not a manually chosen boolean.
Chemistry must have at least one integration test proving a complete diagnostic path when marked operational.
Chemistry must have at least one test proving answer keys are not returned to the client.
Chemistry must have at least one test proving a wrong first answer cannot be retried.
Chemistry must have at least one test proving the resulting learner state is persisted.
Chemistry must have at least one test proving path ordering respects prerequisites.
Chemistry must define the instructional strategy modifiers that matter for its disciplinary structure.
Chemistry must not use the same question text for multiple skills merely to increase item count.
Chemistry must not declare mastery solely because the learner answered one item correctly.
Chemistry must not declare incompetence solely because the learner missed one extreme item.
Chemistry must preserve raw response evidence so scoring can be audited.
Chemistry must support versioned question banks so later edits do not invalidate historical diagnostics.
Chemistry must distinguish domain knowledge evidence from general learning-process evidence.
Chemistry must provide learner-readable explanations of why a path item was selected.
Chemistry must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.8 Civil Engineering
Canonical slug: civil-engineering
Primary diagnostic skills: statics, materials, structures, geotechnics, hydraulics, construction.
Civil Engineering must have a real skill graph rather than a single flat list of questions.
Each primary skill in Civil Engineering must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Civil Engineering questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Civil Engineering diagnostic metadata must declare which dimensions an item is permitted to measure.
Civil Engineering difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Civil Engineering must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Civil Engineering path generation must repair blocking prerequisites before recommending dependent advanced skills.
Civil Engineering must persist domain-specific mastery independently from every other domain.
Civil Engineering must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Civil Engineering must expose coverage status based on actual executable data, not a manually chosen boolean.
Civil Engineering must have at least one integration test proving a complete diagnostic path when marked operational.
Civil Engineering must have at least one test proving answer keys are not returned to the client.
Civil Engineering must have at least one test proving a wrong first answer cannot be retried.
Civil Engineering must have at least one test proving the resulting learner state is persisted.
Civil Engineering must have at least one test proving path ordering respects prerequisites.
Civil Engineering must define the instructional strategy modifiers that matter for its disciplinary structure.
Civil Engineering must not use the same question text for multiple skills merely to increase item count.
Civil Engineering must not declare mastery solely because the learner answered one item correctly.
Civil Engineering must not declare incompetence solely because the learner missed one extreme item.
Civil Engineering must preserve raw response evidence so scoring can be audited.
Civil Engineering must support versioned question banks so later edits do not invalidate historical diagnostics.
Civil Engineering must distinguish domain knowledge evidence from general learning-process evidence.
Civil Engineering must provide learner-readable explanations of why a path item was selected.
Civil Engineering must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.9 Computer Science
Canonical slug: computer-science
Primary diagnostic skills: algorithms, data structures, logic, computer architecture, theory, problem solving.
Computer Science must have a real skill graph rather than a single flat list of questions.
Each primary skill in Computer Science must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Computer Science questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Computer Science diagnostic metadata must declare which dimensions an item is permitted to measure.
Computer Science difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Computer Science must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Computer Science path generation must repair blocking prerequisites before recommending dependent advanced skills.
Computer Science must persist domain-specific mastery independently from every other domain.
Computer Science must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Computer Science must expose coverage status based on actual executable data, not a manually chosen boolean.
Computer Science must have at least one integration test proving a complete diagnostic path when marked operational.
Computer Science must have at least one test proving answer keys are not returned to the client.
Computer Science must have at least one test proving a wrong first answer cannot be retried.
Computer Science must have at least one test proving the resulting learner state is persisted.
Computer Science must have at least one test proving path ordering respects prerequisites.
Computer Science must define the instructional strategy modifiers that matter for its disciplinary structure.
Computer Science must not use the same question text for multiple skills merely to increase item count.
Computer Science must not declare mastery solely because the learner answered one item correctly.
Computer Science must not declare incompetence solely because the learner missed one extreme item.
Computer Science must preserve raw response evidence so scoring can be audited.
Computer Science must support versioned question banks so later edits do not invalidate historical diagnostics.
Computer Science must distinguish domain knowledge evidence from general learning-process evidence.
Computer Science must provide learner-readable explanations of why a path item was selected.
Computer Science must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.10 Culinary Arts & Food Science
Canonical slug: culinary-arts-and-food-science
Primary diagnostic skills: food safety, ingredients, techniques, nutrition, sensory science, process control.
Culinary Arts & Food Science must have a real skill graph rather than a single flat list of questions.
Each primary skill in Culinary Arts & Food Science must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Culinary Arts & Food Science questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Culinary Arts & Food Science diagnostic metadata must declare which dimensions an item is permitted to measure.
Culinary Arts & Food Science difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Culinary Arts & Food Science must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Culinary Arts & Food Science path generation must repair blocking prerequisites before recommending dependent advanced skills.
Culinary Arts & Food Science must persist domain-specific mastery independently from every other domain.
Culinary Arts & Food Science must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Culinary Arts & Food Science must expose coverage status based on actual executable data, not a manually chosen boolean.
Culinary Arts & Food Science must have at least one integration test proving a complete diagnostic path when marked operational.
Culinary Arts & Food Science must have at least one test proving answer keys are not returned to the client.
Culinary Arts & Food Science must have at least one test proving a wrong first answer cannot be retried.
Culinary Arts & Food Science must have at least one test proving the resulting learner state is persisted.
Culinary Arts & Food Science must have at least one test proving path ordering respects prerequisites.
Culinary Arts & Food Science must define the instructional strategy modifiers that matter for its disciplinary structure.
Culinary Arts & Food Science must not use the same question text for multiple skills merely to increase item count.
Culinary Arts & Food Science must not declare mastery solely because the learner answered one item correctly.
Culinary Arts & Food Science must not declare incompetence solely because the learner missed one extreme item.
Culinary Arts & Food Science must preserve raw response evidence so scoring can be audited.
Culinary Arts & Food Science must support versioned question banks so later edits do not invalidate historical diagnostics.
Culinary Arts & Food Science must distinguish domain knowledge evidence from general learning-process evidence.
Culinary Arts & Food Science must provide learner-readable explanations of why a path item was selected.
Culinary Arts & Food Science must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.11 Cybersecurity
Canonical slug: cybersecurity
Primary diagnostic skills: networking, threat modeling, cryptography, security operations, application security, incident response.
Cybersecurity must have a real skill graph rather than a single flat list of questions.
Each primary skill in Cybersecurity must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Cybersecurity questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Cybersecurity diagnostic metadata must declare which dimensions an item is permitted to measure.
Cybersecurity difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Cybersecurity must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Cybersecurity path generation must repair blocking prerequisites before recommending dependent advanced skills.
Cybersecurity must persist domain-specific mastery independently from every other domain.
Cybersecurity must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Cybersecurity must expose coverage status based on actual executable data, not a manually chosen boolean.
Cybersecurity must have at least one integration test proving a complete diagnostic path when marked operational.
Cybersecurity must have at least one test proving answer keys are not returned to the client.
Cybersecurity must have at least one test proving a wrong first answer cannot be retried.
Cybersecurity must have at least one test proving the resulting learner state is persisted.
Cybersecurity must have at least one test proving path ordering respects prerequisites.
Cybersecurity must define the instructional strategy modifiers that matter for its disciplinary structure.
Cybersecurity must not use the same question text for multiple skills merely to increase item count.
Cybersecurity must not declare mastery solely because the learner answered one item correctly.
Cybersecurity must not declare incompetence solely because the learner missed one extreme item.
Cybersecurity must preserve raw response evidence so scoring can be audited.
Cybersecurity must support versioned question banks so later edits do not invalidate historical diagnostics.
Cybersecurity must distinguish domain knowledge evidence from general learning-process evidence.
Cybersecurity must provide learner-readable explanations of why a path item was selected.
Cybersecurity must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.12 Data Science & Statistics
Canonical slug: data-science-and-statistics
Primary diagnostic skills: descriptive statistics, probability, inference, regression, data cleaning, model evaluation.
Data Science & Statistics must have a real skill graph rather than a single flat list of questions.
Each primary skill in Data Science & Statistics must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Data Science & Statistics questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Data Science & Statistics diagnostic metadata must declare which dimensions an item is permitted to measure.
Data Science & Statistics difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Data Science & Statistics must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Data Science & Statistics path generation must repair blocking prerequisites before recommending dependent advanced skills.
Data Science & Statistics must persist domain-specific mastery independently from every other domain.
Data Science & Statistics must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Data Science & Statistics must expose coverage status based on actual executable data, not a manually chosen boolean.
Data Science & Statistics must have at least one integration test proving a complete diagnostic path when marked operational.
Data Science & Statistics must have at least one test proving answer keys are not returned to the client.
Data Science & Statistics must have at least one test proving a wrong first answer cannot be retried.
Data Science & Statistics must have at least one test proving the resulting learner state is persisted.
Data Science & Statistics must have at least one test proving path ordering respects prerequisites.
Data Science & Statistics must define the instructional strategy modifiers that matter for its disciplinary structure.
Data Science & Statistics must not use the same question text for multiple skills merely to increase item count.
Data Science & Statistics must not declare mastery solely because the learner answered one item correctly.
Data Science & Statistics must not declare incompetence solely because the learner missed one extreme item.
Data Science & Statistics must preserve raw response evidence so scoring can be audited.
Data Science & Statistics must support versioned question banks so later edits do not invalidate historical diagnostics.
Data Science & Statistics must distinguish domain knowledge evidence from general learning-process evidence.
Data Science & Statistics must provide learner-readable explanations of why a path item was selected.
Data Science & Statistics must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.13 Economics
Canonical slug: economics
Primary diagnostic skills: microeconomics, macroeconomics, markets, incentives, econometrics, policy analysis.
Economics must have a real skill graph rather than a single flat list of questions.
Each primary skill in Economics must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Economics questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Economics diagnostic metadata must declare which dimensions an item is permitted to measure.
Economics difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Economics must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Economics path generation must repair blocking prerequisites before recommending dependent advanced skills.
Economics must persist domain-specific mastery independently from every other domain.
Economics must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Economics must expose coverage status based on actual executable data, not a manually chosen boolean.
Economics must have at least one integration test proving a complete diagnostic path when marked operational.
Economics must have at least one test proving answer keys are not returned to the client.
Economics must have at least one test proving a wrong first answer cannot be retried.
Economics must have at least one test proving the resulting learner state is persisted.
Economics must have at least one test proving path ordering respects prerequisites.
Economics must define the instructional strategy modifiers that matter for its disciplinary structure.
Economics must not use the same question text for multiple skills merely to increase item count.
Economics must not declare mastery solely because the learner answered one item correctly.
Economics must not declare incompetence solely because the learner missed one extreme item.
Economics must preserve raw response evidence so scoring can be audited.
Economics must support versioned question banks so later edits do not invalidate historical diagnostics.
Economics must distinguish domain knowledge evidence from general learning-process evidence.
Economics must provide learner-readable explanations of why a path item was selected.
Economics must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.14 Education & Teaching
Canonical slug: education-and-teaching
Primary diagnostic skills: learning theory, instructional design, assessment, classroom practice, curriculum, feedback.
Education & Teaching must have a real skill graph rather than a single flat list of questions.
Each primary skill in Education & Teaching must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Education & Teaching questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Education & Teaching diagnostic metadata must declare which dimensions an item is permitted to measure.
Education & Teaching difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Education & Teaching must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Education & Teaching path generation must repair blocking prerequisites before recommending dependent advanced skills.
Education & Teaching must persist domain-specific mastery independently from every other domain.
Education & Teaching must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Education & Teaching must expose coverage status based on actual executable data, not a manually chosen boolean.
Education & Teaching must have at least one integration test proving a complete diagnostic path when marked operational.
Education & Teaching must have at least one test proving answer keys are not returned to the client.
Education & Teaching must have at least one test proving a wrong first answer cannot be retried.
Education & Teaching must have at least one test proving the resulting learner state is persisted.
Education & Teaching must have at least one test proving path ordering respects prerequisites.
Education & Teaching must define the instructional strategy modifiers that matter for its disciplinary structure.
Education & Teaching must not use the same question text for multiple skills merely to increase item count.
Education & Teaching must not declare mastery solely because the learner answered one item correctly.
Education & Teaching must not declare incompetence solely because the learner missed one extreme item.
Education & Teaching must preserve raw response evidence so scoring can be audited.
Education & Teaching must support versioned question banks so later edits do not invalidate historical diagnostics.
Education & Teaching must distinguish domain knowledge evidence from general learning-process evidence.
Education & Teaching must provide learner-readable explanations of why a path item was selected.
Education & Teaching must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.15 Electronics & Electrical Engineering
Canonical slug: electronics-and-electrical-engineering
Primary diagnostic skills: circuits, signals, digital logic, electronics, electromagnetism, control.
Electronics & Electrical Engineering must have a real skill graph rather than a single flat list of questions.
Each primary skill in Electronics & Electrical Engineering must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Electronics & Electrical Engineering questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Electronics & Electrical Engineering diagnostic metadata must declare which dimensions an item is permitted to measure.
Electronics & Electrical Engineering difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Electronics & Electrical Engineering must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Electronics & Electrical Engineering path generation must repair blocking prerequisites before recommending dependent advanced skills.
Electronics & Electrical Engineering must persist domain-specific mastery independently from every other domain.
Electronics & Electrical Engineering must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Electronics & Electrical Engineering must expose coverage status based on actual executable data, not a manually chosen boolean.
Electronics & Electrical Engineering must have at least one integration test proving a complete diagnostic path when marked operational.
Electronics & Electrical Engineering must have at least one test proving answer keys are not returned to the client.
Electronics & Electrical Engineering must have at least one test proving a wrong first answer cannot be retried.
Electronics & Electrical Engineering must have at least one test proving the resulting learner state is persisted.
Electronics & Electrical Engineering must have at least one test proving path ordering respects prerequisites.
Electronics & Electrical Engineering must define the instructional strategy modifiers that matter for its disciplinary structure.
Electronics & Electrical Engineering must not use the same question text for multiple skills merely to increase item count.
Electronics & Electrical Engineering must not declare mastery solely because the learner answered one item correctly.
Electronics & Electrical Engineering must not declare incompetence solely because the learner missed one extreme item.
Electronics & Electrical Engineering must preserve raw response evidence so scoring can be audited.
Electronics & Electrical Engineering must support versioned question banks so later edits do not invalidate historical diagnostics.
Electronics & Electrical Engineering must distinguish domain knowledge evidence from general learning-process evidence.
Electronics & Electrical Engineering must provide learner-readable explanations of why a path item was selected.
Electronics & Electrical Engineering must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.16 Environmental Science
Canonical slug: environmental-science
Primary diagnostic skills: ecology, climate, water, pollution, conservation, environmental policy.
Environmental Science must have a real skill graph rather than a single flat list of questions.
Each primary skill in Environmental Science must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Environmental Science questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Environmental Science diagnostic metadata must declare which dimensions an item is permitted to measure.
Environmental Science difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Environmental Science must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Environmental Science path generation must repair blocking prerequisites before recommending dependent advanced skills.
Environmental Science must persist domain-specific mastery independently from every other domain.
Environmental Science must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Environmental Science must expose coverage status based on actual executable data, not a manually chosen boolean.
Environmental Science must have at least one integration test proving a complete diagnostic path when marked operational.
Environmental Science must have at least one test proving answer keys are not returned to the client.
Environmental Science must have at least one test proving a wrong first answer cannot be retried.
Environmental Science must have at least one test proving the resulting learner state is persisted.
Environmental Science must have at least one test proving path ordering respects prerequisites.
Environmental Science must define the instructional strategy modifiers that matter for its disciplinary structure.
Environmental Science must not use the same question text for multiple skills merely to increase item count.
Environmental Science must not declare mastery solely because the learner answered one item correctly.
Environmental Science must not declare incompetence solely because the learner missed one extreme item.
Environmental Science must preserve raw response evidence so scoring can be audited.
Environmental Science must support versioned question banks so later edits do not invalidate historical diagnostics.
Environmental Science must distinguish domain knowledge evidence from general learning-process evidence.
Environmental Science must provide learner-readable explanations of why a path item was selected.
Environmental Science must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.17 Finance & Accounting
Canonical slug: finance-and-accounting
Primary diagnostic skills: financial statements, accounting, valuation, risk, markets, corporate finance.
Finance & Accounting must have a real skill graph rather than a single flat list of questions.
Each primary skill in Finance & Accounting must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Finance & Accounting questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Finance & Accounting diagnostic metadata must declare which dimensions an item is permitted to measure.
Finance & Accounting difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Finance & Accounting must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Finance & Accounting path generation must repair blocking prerequisites before recommending dependent advanced skills.
Finance & Accounting must persist domain-specific mastery independently from every other domain.
Finance & Accounting must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Finance & Accounting must expose coverage status based on actual executable data, not a manually chosen boolean.
Finance & Accounting must have at least one integration test proving a complete diagnostic path when marked operational.
Finance & Accounting must have at least one test proving answer keys are not returned to the client.
Finance & Accounting must have at least one test proving a wrong first answer cannot be retried.
Finance & Accounting must have at least one test proving the resulting learner state is persisted.
Finance & Accounting must have at least one test proving path ordering respects prerequisites.
Finance & Accounting must define the instructional strategy modifiers that matter for its disciplinary structure.
Finance & Accounting must not use the same question text for multiple skills merely to increase item count.
Finance & Accounting must not declare mastery solely because the learner answered one item correctly.
Finance & Accounting must not declare incompetence solely because the learner missed one extreme item.
Finance & Accounting must preserve raw response evidence so scoring can be audited.
Finance & Accounting must support versioned question banks so later edits do not invalidate historical diagnostics.
Finance & Accounting must distinguish domain knowledge evidence from general learning-process evidence.
Finance & Accounting must provide learner-readable explanations of why a path item was selected.
Finance & Accounting must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.18 General Knowledge & Interdisciplinary Studies
Canonical slug: general-knowledge-and-interdisciplinary-studies
Primary diagnostic skills: science, history, society, technology, arts, cross-domain reasoning.
General Knowledge & Interdisciplinary Studies must have a real skill graph rather than a single flat list of questions.
Each primary skill in General Knowledge & Interdisciplinary Studies must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
General Knowledge & Interdisciplinary Studies questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
General Knowledge & Interdisciplinary Studies diagnostic metadata must declare which dimensions an item is permitted to measure.
General Knowledge & Interdisciplinary Studies difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
General Knowledge & Interdisciplinary Studies must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
General Knowledge & Interdisciplinary Studies path generation must repair blocking prerequisites before recommending dependent advanced skills.
General Knowledge & Interdisciplinary Studies must persist domain-specific mastery independently from every other domain.
General Knowledge & Interdisciplinary Studies must support an honest insufficient-evidence state when its bank cannot support a conclusion.
General Knowledge & Interdisciplinary Studies must expose coverage status based on actual executable data, not a manually chosen boolean.
General Knowledge & Interdisciplinary Studies must have at least one integration test proving a complete diagnostic path when marked operational.
General Knowledge & Interdisciplinary Studies must have at least one test proving answer keys are not returned to the client.
General Knowledge & Interdisciplinary Studies must have at least one test proving a wrong first answer cannot be retried.
General Knowledge & Interdisciplinary Studies must have at least one test proving the resulting learner state is persisted.
General Knowledge & Interdisciplinary Studies must have at least one test proving path ordering respects prerequisites.
General Knowledge & Interdisciplinary Studies must define the instructional strategy modifiers that matter for its disciplinary structure.
General Knowledge & Interdisciplinary Studies must not use the same question text for multiple skills merely to increase item count.
General Knowledge & Interdisciplinary Studies must not declare mastery solely because the learner answered one item correctly.
General Knowledge & Interdisciplinary Studies must not declare incompetence solely because the learner missed one extreme item.
General Knowledge & Interdisciplinary Studies must preserve raw response evidence so scoring can be audited.
General Knowledge & Interdisciplinary Studies must support versioned question banks so later edits do not invalidate historical diagnostics.
General Knowledge & Interdisciplinary Studies must distinguish domain knowledge evidence from general learning-process evidence.
General Knowledge & Interdisciplinary Studies must provide learner-readable explanations of why a path item was selected.
General Knowledge & Interdisciplinary Studies must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.19 Geography
Canonical slug: geography
Primary diagnostic skills: physical geography, human geography, cartography, GIS, climate, spatial analysis.
Geography must have a real skill graph rather than a single flat list of questions.
Each primary skill in Geography must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Geography questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Geography diagnostic metadata must declare which dimensions an item is permitted to measure.
Geography difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Geography must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Geography path generation must repair blocking prerequisites before recommending dependent advanced skills.
Geography must persist domain-specific mastery independently from every other domain.
Geography must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Geography must expose coverage status based on actual executable data, not a manually chosen boolean.
Geography must have at least one integration test proving a complete diagnostic path when marked operational.
Geography must have at least one test proving answer keys are not returned to the client.
Geography must have at least one test proving a wrong first answer cannot be retried.
Geography must have at least one test proving the resulting learner state is persisted.
Geography must have at least one test proving path ordering respects prerequisites.
Geography must define the instructional strategy modifiers that matter for its disciplinary structure.
Geography must not use the same question text for multiple skills merely to increase item count.
Geography must not declare mastery solely because the learner answered one item correctly.
Geography must not declare incompetence solely because the learner missed one extreme item.
Geography must preserve raw response evidence so scoring can be audited.
Geography must support versioned question banks so later edits do not invalidate historical diagnostics.
Geography must distinguish domain knowledge evidence from general learning-process evidence.
Geography must provide learner-readable explanations of why a path item was selected.
Geography must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.20 History
Canonical slug: history
Primary diagnostic skills: chronology, causation, source criticism, comparative history, political history, social history.
History must have a real skill graph rather than a single flat list of questions.
Each primary skill in History must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
History questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
History diagnostic metadata must declare which dimensions an item is permitted to measure.
History difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
History must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
History path generation must repair blocking prerequisites before recommending dependent advanced skills.
History must persist domain-specific mastery independently from every other domain.
History must support an honest insufficient-evidence state when its bank cannot support a conclusion.
History must expose coverage status based on actual executable data, not a manually chosen boolean.
History must have at least one integration test proving a complete diagnostic path when marked operational.
History must have at least one test proving answer keys are not returned to the client.
History must have at least one test proving a wrong first answer cannot be retried.
History must have at least one test proving the resulting learner state is persisted.
History must have at least one test proving path ordering respects prerequisites.
History must define the instructional strategy modifiers that matter for its disciplinary structure.
History must not use the same question text for multiple skills merely to increase item count.
History must not declare mastery solely because the learner answered one item correctly.
History must not declare incompetence solely because the learner missed one extreme item.
History must preserve raw response evidence so scoring can be audited.
History must support versioned question banks so later edits do not invalidate historical diagnostics.
History must distinguish domain knowledge evidence from general learning-process evidence.
History must provide learner-readable explanations of why a path item was selected.
History must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.21 Languages & Linguistics
Canonical slug: languages-and-linguistics
Primary diagnostic skills: phonology, morphology, syntax, semantics, pragmatics, language production.
Languages & Linguistics must have a real skill graph rather than a single flat list of questions.
Each primary skill in Languages & Linguistics must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Languages & Linguistics questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Languages & Linguistics diagnostic metadata must declare which dimensions an item is permitted to measure.
Languages & Linguistics difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Languages & Linguistics must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Languages & Linguistics path generation must repair blocking prerequisites before recommending dependent advanced skills.
Languages & Linguistics must persist domain-specific mastery independently from every other domain.
Languages & Linguistics must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Languages & Linguistics must expose coverage status based on actual executable data, not a manually chosen boolean.
Languages & Linguistics must have at least one integration test proving a complete diagnostic path when marked operational.
Languages & Linguistics must have at least one test proving answer keys are not returned to the client.
Languages & Linguistics must have at least one test proving a wrong first answer cannot be retried.
Languages & Linguistics must have at least one test proving the resulting learner state is persisted.
Languages & Linguistics must have at least one test proving path ordering respects prerequisites.
Languages & Linguistics must define the instructional strategy modifiers that matter for its disciplinary structure.
Languages & Linguistics must not use the same question text for multiple skills merely to increase item count.
Languages & Linguistics must not declare mastery solely because the learner answered one item correctly.
Languages & Linguistics must not declare incompetence solely because the learner missed one extreme item.
Languages & Linguistics must preserve raw response evidence so scoring can be audited.
Languages & Linguistics must support versioned question banks so later edits do not invalidate historical diagnostics.
Languages & Linguistics must distinguish domain knowledge evidence from general learning-process evidence.
Languages & Linguistics must provide learner-readable explanations of why a path item was selected.
Languages & Linguistics must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.22 Law
Canonical slug: law
Primary diagnostic skills: legal rules, case analysis, statutory interpretation, evidence, reasoning, argumentation.
Law must have a real skill graph rather than a single flat list of questions.
Each primary skill in Law must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Law questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Law diagnostic metadata must declare which dimensions an item is permitted to measure.
Law difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Law must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Law path generation must repair blocking prerequisites before recommending dependent advanced skills.
Law must persist domain-specific mastery independently from every other domain.
Law must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Law must expose coverage status based on actual executable data, not a manually chosen boolean.
Law must have at least one integration test proving a complete diagnostic path when marked operational.
Law must have at least one test proving answer keys are not returned to the client.
Law must have at least one test proving a wrong first answer cannot be retried.
Law must have at least one test proving the resulting learner state is persisted.
Law must have at least one test proving path ordering respects prerequisites.
Law must define the instructional strategy modifiers that matter for its disciplinary structure.
Law must not use the same question text for multiple skills merely to increase item count.
Law must not declare mastery solely because the learner answered one item correctly.
Law must not declare incompetence solely because the learner missed one extreme item.
Law must preserve raw response evidence so scoring can be audited.
Law must support versioned question banks so later edits do not invalidate historical diagnostics.
Law must distinguish domain knowledge evidence from general learning-process evidence.
Law must provide learner-readable explanations of why a path item was selected.
Law must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.23 Literature & Writing
Canonical slug: literature-and-writing
Primary diagnostic skills: close reading, literary analysis, argumentation, composition, style, revision.
Literature & Writing must have a real skill graph rather than a single flat list of questions.
Each primary skill in Literature & Writing must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Literature & Writing questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Literature & Writing diagnostic metadata must declare which dimensions an item is permitted to measure.
Literature & Writing difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Literature & Writing must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Literature & Writing path generation must repair blocking prerequisites before recommending dependent advanced skills.
Literature & Writing must persist domain-specific mastery independently from every other domain.
Literature & Writing must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Literature & Writing must expose coverage status based on actual executable data, not a manually chosen boolean.
Literature & Writing must have at least one integration test proving a complete diagnostic path when marked operational.
Literature & Writing must have at least one test proving answer keys are not returned to the client.
Literature & Writing must have at least one test proving a wrong first answer cannot be retried.
Literature & Writing must have at least one test proving the resulting learner state is persisted.
Literature & Writing must have at least one test proving path ordering respects prerequisites.
Literature & Writing must define the instructional strategy modifiers that matter for its disciplinary structure.
Literature & Writing must not use the same question text for multiple skills merely to increase item count.
Literature & Writing must not declare mastery solely because the learner answered one item correctly.
Literature & Writing must not declare incompetence solely because the learner missed one extreme item.
Literature & Writing must preserve raw response evidence so scoring can be audited.
Literature & Writing must support versioned question banks so later edits do not invalidate historical diagnostics.
Literature & Writing must distinguish domain knowledge evidence from general learning-process evidence.
Literature & Writing must provide learner-readable explanations of why a path item was selected.
Literature & Writing must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.24 Manufacturing & Industrial Technology
Canonical slug: manufacturing-and-industrial-technology
Primary diagnostic skills: materials, machining, manufacturing processes, quality control, automation, production systems.
Manufacturing & Industrial Technology must have a real skill graph rather than a single flat list of questions.
Each primary skill in Manufacturing & Industrial Technology must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Manufacturing & Industrial Technology questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Manufacturing & Industrial Technology diagnostic metadata must declare which dimensions an item is permitted to measure.
Manufacturing & Industrial Technology difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Manufacturing & Industrial Technology must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Manufacturing & Industrial Technology path generation must repair blocking prerequisites before recommending dependent advanced skills.
Manufacturing & Industrial Technology must persist domain-specific mastery independently from every other domain.
Manufacturing & Industrial Technology must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Manufacturing & Industrial Technology must expose coverage status based on actual executable data, not a manually chosen boolean.
Manufacturing & Industrial Technology must have at least one integration test proving a complete diagnostic path when marked operational.
Manufacturing & Industrial Technology must have at least one test proving answer keys are not returned to the client.
Manufacturing & Industrial Technology must have at least one test proving a wrong first answer cannot be retried.
Manufacturing & Industrial Technology must have at least one test proving the resulting learner state is persisted.
Manufacturing & Industrial Technology must have at least one test proving path ordering respects prerequisites.
Manufacturing & Industrial Technology must define the instructional strategy modifiers that matter for its disciplinary structure.
Manufacturing & Industrial Technology must not use the same question text for multiple skills merely to increase item count.
Manufacturing & Industrial Technology must not declare mastery solely because the learner answered one item correctly.
Manufacturing & Industrial Technology must not declare incompetence solely because the learner missed one extreme item.
Manufacturing & Industrial Technology must preserve raw response evidence so scoring can be audited.
Manufacturing & Industrial Technology must support versioned question banks so later edits do not invalidate historical diagnostics.
Manufacturing & Industrial Technology must distinguish domain knowledge evidence from general learning-process evidence.
Manufacturing & Industrial Technology must provide learner-readable explanations of why a path item was selected.
Manufacturing & Industrial Technology must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.25 Marketing
Canonical slug: marketing
Primary diagnostic skills: consumer behavior, market research, segmentation, positioning, branding, analytics.
Marketing must have a real skill graph rather than a single flat list of questions.
Each primary skill in Marketing must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Marketing questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Marketing diagnostic metadata must declare which dimensions an item is permitted to measure.
Marketing difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Marketing must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Marketing path generation must repair blocking prerequisites before recommending dependent advanced skills.
Marketing must persist domain-specific mastery independently from every other domain.
Marketing must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Marketing must expose coverage status based on actual executable data, not a manually chosen boolean.
Marketing must have at least one integration test proving a complete diagnostic path when marked operational.
Marketing must have at least one test proving answer keys are not returned to the client.
Marketing must have at least one test proving a wrong first answer cannot be retried.
Marketing must have at least one test proving the resulting learner state is persisted.
Marketing must have at least one test proving path ordering respects prerequisites.
Marketing must define the instructional strategy modifiers that matter for its disciplinary structure.
Marketing must not use the same question text for multiple skills merely to increase item count.
Marketing must not declare mastery solely because the learner answered one item correctly.
Marketing must not declare incompetence solely because the learner missed one extreme item.
Marketing must preserve raw response evidence so scoring can be audited.
Marketing must support versioned question banks so later edits do not invalidate historical diagnostics.
Marketing must distinguish domain knowledge evidence from general learning-process evidence.
Marketing must provide learner-readable explanations of why a path item was selected.
Marketing must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.26 Mathematics
Canonical slug: mathematics
Primary diagnostic skills: arithmetic, algebra, geometry, functions, probability, proof and reasoning.
Mathematics must have a real skill graph rather than a single flat list of questions.
Each primary skill in Mathematics must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Mathematics questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Mathematics diagnostic metadata must declare which dimensions an item is permitted to measure.
Mathematics difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Mathematics must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Mathematics path generation must repair blocking prerequisites before recommending dependent advanced skills.
Mathematics must persist domain-specific mastery independently from every other domain.
Mathematics must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Mathematics must expose coverage status based on actual executable data, not a manually chosen boolean.
Mathematics must have at least one integration test proving a complete diagnostic path when marked operational.
Mathematics must have at least one test proving answer keys are not returned to the client.
Mathematics must have at least one test proving a wrong first answer cannot be retried.
Mathematics must have at least one test proving the resulting learner state is persisted.
Mathematics must have at least one test proving path ordering respects prerequisites.
Mathematics must define the instructional strategy modifiers that matter for its disciplinary structure.
Mathematics must not use the same question text for multiple skills merely to increase item count.
Mathematics must not declare mastery solely because the learner answered one item correctly.
Mathematics must not declare incompetence solely because the learner missed one extreme item.
Mathematics must preserve raw response evidence so scoring can be audited.
Mathematics must support versioned question banks so later edits do not invalidate historical diagnostics.
Mathematics must distinguish domain knowledge evidence from general learning-process evidence.
Mathematics must provide learner-readable explanations of why a path item was selected.
Mathematics must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.27 Mechanical Engineering
Canonical slug: mechanical-engineering
Primary diagnostic skills: statics, dynamics, mechanics of materials, thermodynamics, fluids, machine design.
Mechanical Engineering must have a real skill graph rather than a single flat list of questions.
Each primary skill in Mechanical Engineering must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Mechanical Engineering questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Mechanical Engineering diagnostic metadata must declare which dimensions an item is permitted to measure.
Mechanical Engineering difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Mechanical Engineering must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Mechanical Engineering path generation must repair blocking prerequisites before recommending dependent advanced skills.
Mechanical Engineering must persist domain-specific mastery independently from every other domain.
Mechanical Engineering must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Mechanical Engineering must expose coverage status based on actual executable data, not a manually chosen boolean.
Mechanical Engineering must have at least one integration test proving a complete diagnostic path when marked operational.
Mechanical Engineering must have at least one test proving answer keys are not returned to the client.
Mechanical Engineering must have at least one test proving a wrong first answer cannot be retried.
Mechanical Engineering must have at least one test proving the resulting learner state is persisted.
Mechanical Engineering must have at least one test proving path ordering respects prerequisites.
Mechanical Engineering must define the instructional strategy modifiers that matter for its disciplinary structure.
Mechanical Engineering must not use the same question text for multiple skills merely to increase item count.
Mechanical Engineering must not declare mastery solely because the learner answered one item correctly.
Mechanical Engineering must not declare incompetence solely because the learner missed one extreme item.
Mechanical Engineering must preserve raw response evidence so scoring can be audited.
Mechanical Engineering must support versioned question banks so later edits do not invalidate historical diagnostics.
Mechanical Engineering must distinguish domain knowledge evidence from general learning-process evidence.
Mechanical Engineering must provide learner-readable explanations of why a path item was selected.
Mechanical Engineering must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.28 Media & Communication
Canonical slug: media-and-communication
Primary diagnostic skills: communication theory, journalism, media production, audience analysis, digital media, ethics.
Media & Communication must have a real skill graph rather than a single flat list of questions.
Each primary skill in Media & Communication must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Media & Communication questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Media & Communication diagnostic metadata must declare which dimensions an item is permitted to measure.
Media & Communication difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Media & Communication must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Media & Communication path generation must repair blocking prerequisites before recommending dependent advanced skills.
Media & Communication must persist domain-specific mastery independently from every other domain.
Media & Communication must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Media & Communication must expose coverage status based on actual executable data, not a manually chosen boolean.
Media & Communication must have at least one integration test proving a complete diagnostic path when marked operational.
Media & Communication must have at least one test proving answer keys are not returned to the client.
Media & Communication must have at least one test proving a wrong first answer cannot be retried.
Media & Communication must have at least one test proving the resulting learner state is persisted.
Media & Communication must have at least one test proving path ordering respects prerequisites.
Media & Communication must define the instructional strategy modifiers that matter for its disciplinary structure.
Media & Communication must not use the same question text for multiple skills merely to increase item count.
Media & Communication must not declare mastery solely because the learner answered one item correctly.
Media & Communication must not declare incompetence solely because the learner missed one extreme item.
Media & Communication must preserve raw response evidence so scoring can be audited.
Media & Communication must support versioned question banks so later edits do not invalidate historical diagnostics.
Media & Communication must distinguish domain knowledge evidence from general learning-process evidence.
Media & Communication must provide learner-readable explanations of why a path item was selected.
Media & Communication must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.29 Medicine & Health Sciences
Canonical slug: medicine-and-health-sciences
Primary diagnostic skills: anatomy, physiology, pathology, pharmacology, clinical reasoning, public health.
Medicine & Health Sciences must have a real skill graph rather than a single flat list of questions.
Each primary skill in Medicine & Health Sciences must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Medicine & Health Sciences questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Medicine & Health Sciences diagnostic metadata must declare which dimensions an item is permitted to measure.
Medicine & Health Sciences difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Medicine & Health Sciences must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Medicine & Health Sciences path generation must repair blocking prerequisites before recommending dependent advanced skills.
Medicine & Health Sciences must persist domain-specific mastery independently from every other domain.
Medicine & Health Sciences must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Medicine & Health Sciences must expose coverage status based on actual executable data, not a manually chosen boolean.
Medicine & Health Sciences must have at least one integration test proving a complete diagnostic path when marked operational.
Medicine & Health Sciences must have at least one test proving answer keys are not returned to the client.
Medicine & Health Sciences must have at least one test proving a wrong first answer cannot be retried.
Medicine & Health Sciences must have at least one test proving the resulting learner state is persisted.
Medicine & Health Sciences must have at least one test proving path ordering respects prerequisites.
Medicine & Health Sciences must define the instructional strategy modifiers that matter for its disciplinary structure.
Medicine & Health Sciences must not use the same question text for multiple skills merely to increase item count.
Medicine & Health Sciences must not declare mastery solely because the learner answered one item correctly.
Medicine & Health Sciences must not declare incompetence solely because the learner missed one extreme item.
Medicine & Health Sciences must preserve raw response evidence so scoring can be audited.
Medicine & Health Sciences must support versioned question banks so later edits do not invalidate historical diagnostics.
Medicine & Health Sciences must distinguish domain knowledge evidence from general learning-process evidence.
Medicine & Health Sciences must provide learner-readable explanations of why a path item was selected.
Medicine & Health Sciences must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.30 Music
Canonical slug: music
Primary diagnostic skills: rhythm, harmony, melody, ear training, composition, music history.
Music must have a real skill graph rather than a single flat list of questions.
Each primary skill in Music must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Music questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Music diagnostic metadata must declare which dimensions an item is permitted to measure.
Music difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Music must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Music path generation must repair blocking prerequisites before recommending dependent advanced skills.
Music must persist domain-specific mastery independently from every other domain.
Music must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Music must expose coverage status based on actual executable data, not a manually chosen boolean.
Music must have at least one integration test proving a complete diagnostic path when marked operational.
Music must have at least one test proving answer keys are not returned to the client.
Music must have at least one test proving a wrong first answer cannot be retried.
Music must have at least one test proving the resulting learner state is persisted.
Music must have at least one test proving path ordering respects prerequisites.
Music must define the instructional strategy modifiers that matter for its disciplinary structure.
Music must not use the same question text for multiple skills merely to increase item count.
Music must not declare mastery solely because the learner answered one item correctly.
Music must not declare incompetence solely because the learner missed one extreme item.
Music must preserve raw response evidence so scoring can be audited.
Music must support versioned question banks so later edits do not invalidate historical diagnostics.
Music must distinguish domain knowledge evidence from general learning-process evidence.
Music must provide learner-readable explanations of why a path item was selected.
Music must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.31 Philosophy
Canonical slug: philosophy
Primary diagnostic skills: logic, epistemology, ethics, metaphysics, argument analysis, philosophy of mind.
Philosophy must have a real skill graph rather than a single flat list of questions.
Each primary skill in Philosophy must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Philosophy questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Philosophy diagnostic metadata must declare which dimensions an item is permitted to measure.
Philosophy difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Philosophy must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Philosophy path generation must repair blocking prerequisites before recommending dependent advanced skills.
Philosophy must persist domain-specific mastery independently from every other domain.
Philosophy must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Philosophy must expose coverage status based on actual executable data, not a manually chosen boolean.
Philosophy must have at least one integration test proving a complete diagnostic path when marked operational.
Philosophy must have at least one test proving answer keys are not returned to the client.
Philosophy must have at least one test proving a wrong first answer cannot be retried.
Philosophy must have at least one test proving the resulting learner state is persisted.
Philosophy must have at least one test proving path ordering respects prerequisites.
Philosophy must define the instructional strategy modifiers that matter for its disciplinary structure.
Philosophy must not use the same question text for multiple skills merely to increase item count.
Philosophy must not declare mastery solely because the learner answered one item correctly.
Philosophy must not declare incompetence solely because the learner missed one extreme item.
Philosophy must preserve raw response evidence so scoring can be audited.
Philosophy must support versioned question banks so later edits do not invalidate historical diagnostics.
Philosophy must distinguish domain knowledge evidence from general learning-process evidence.
Philosophy must provide learner-readable explanations of why a path item was selected.
Philosophy must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.32 Physics
Canonical slug: physics
Primary diagnostic skills: mechanics, energy, waves, electricity, thermodynamics, modern physics.
Physics must have a real skill graph rather than a single flat list of questions.
Each primary skill in Physics must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Physics questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Physics diagnostic metadata must declare which dimensions an item is permitted to measure.
Physics difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Physics must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Physics path generation must repair blocking prerequisites before recommending dependent advanced skills.
Physics must persist domain-specific mastery independently from every other domain.
Physics must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Physics must expose coverage status based on actual executable data, not a manually chosen boolean.
Physics must have at least one integration test proving a complete diagnostic path when marked operational.
Physics must have at least one test proving answer keys are not returned to the client.
Physics must have at least one test proving a wrong first answer cannot be retried.
Physics must have at least one test proving the resulting learner state is persisted.
Physics must have at least one test proving path ordering respects prerequisites.
Physics must define the instructional strategy modifiers that matter for its disciplinary structure.
Physics must not use the same question text for multiple skills merely to increase item count.
Physics must not declare mastery solely because the learner answered one item correctly.
Physics must not declare incompetence solely because the learner missed one extreme item.
Physics must preserve raw response evidence so scoring can be audited.
Physics must support versioned question banks so later edits do not invalidate historical diagnostics.
Physics must distinguish domain knowledge evidence from general learning-process evidence.
Physics must provide learner-readable explanations of why a path item was selected.
Physics must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.33 Political Science & Civics
Canonical slug: political-science-and-civics
Primary diagnostic skills: institutions, political theory, comparative politics, public policy, citizenship, political economy.
Political Science & Civics must have a real skill graph rather than a single flat list of questions.
Each primary skill in Political Science & Civics must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Political Science & Civics questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Political Science & Civics diagnostic metadata must declare which dimensions an item is permitted to measure.
Political Science & Civics difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Political Science & Civics must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Political Science & Civics path generation must repair blocking prerequisites before recommending dependent advanced skills.
Political Science & Civics must persist domain-specific mastery independently from every other domain.
Political Science & Civics must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Political Science & Civics must expose coverage status based on actual executable data, not a manually chosen boolean.
Political Science & Civics must have at least one integration test proving a complete diagnostic path when marked operational.
Political Science & Civics must have at least one test proving answer keys are not returned to the client.
Political Science & Civics must have at least one test proving a wrong first answer cannot be retried.
Political Science & Civics must have at least one test proving the resulting learner state is persisted.
Political Science & Civics must have at least one test proving path ordering respects prerequisites.
Political Science & Civics must define the instructional strategy modifiers that matter for its disciplinary structure.
Political Science & Civics must not use the same question text for multiple skills merely to increase item count.
Political Science & Civics must not declare mastery solely because the learner answered one item correctly.
Political Science & Civics must not declare incompetence solely because the learner missed one extreme item.
Political Science & Civics must preserve raw response evidence so scoring can be audited.
Political Science & Civics must support versioned question banks so later edits do not invalidate historical diagnostics.
Political Science & Civics must distinguish domain knowledge evidence from general learning-process evidence.
Political Science & Civics must provide learner-readable explanations of why a path item was selected.
Political Science & Civics must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.34 Psychology
Canonical slug: psychology
Primary diagnostic skills: cognition, development, social psychology, behavior, research methods, neuroscience.
Psychology must have a real skill graph rather than a single flat list of questions.
Each primary skill in Psychology must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Psychology questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Psychology diagnostic metadata must declare which dimensions an item is permitted to measure.
Psychology difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Psychology must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Psychology path generation must repair blocking prerequisites before recommending dependent advanced skills.
Psychology must persist domain-specific mastery independently from every other domain.
Psychology must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Psychology must expose coverage status based on actual executable data, not a manually chosen boolean.
Psychology must have at least one integration test proving a complete diagnostic path when marked operational.
Psychology must have at least one test proving answer keys are not returned to the client.
Psychology must have at least one test proving a wrong first answer cannot be retried.
Psychology must have at least one test proving the resulting learner state is persisted.
Psychology must have at least one test proving path ordering respects prerequisites.
Psychology must define the instructional strategy modifiers that matter for its disciplinary structure.
Psychology must not use the same question text for multiple skills merely to increase item count.
Psychology must not declare mastery solely because the learner answered one item correctly.
Psychology must not declare incompetence solely because the learner missed one extreme item.
Psychology must preserve raw response evidence so scoring can be audited.
Psychology must support versioned question banks so later edits do not invalidate historical diagnostics.
Psychology must distinguish domain knowledge evidence from general learning-process evidence.
Psychology must provide learner-readable explanations of why a path item was selected.
Psychology must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.35 Robotics & Automation
Canonical slug: robotics-and-automation
Primary diagnostic skills: mechanics, electronics, control, sensing, programming, robot planning.
Robotics & Automation must have a real skill graph rather than a single flat list of questions.
Each primary skill in Robotics & Automation must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Robotics & Automation questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Robotics & Automation diagnostic metadata must declare which dimensions an item is permitted to measure.
Robotics & Automation difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Robotics & Automation must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Robotics & Automation path generation must repair blocking prerequisites before recommending dependent advanced skills.
Robotics & Automation must persist domain-specific mastery independently from every other domain.
Robotics & Automation must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Robotics & Automation must expose coverage status based on actual executable data, not a manually chosen boolean.
Robotics & Automation must have at least one integration test proving a complete diagnostic path when marked operational.
Robotics & Automation must have at least one test proving answer keys are not returned to the client.
Robotics & Automation must have at least one test proving a wrong first answer cannot be retried.
Robotics & Automation must have at least one test proving the resulting learner state is persisted.
Robotics & Automation must have at least one test proving path ordering respects prerequisites.
Robotics & Automation must define the instructional strategy modifiers that matter for its disciplinary structure.
Robotics & Automation must not use the same question text for multiple skills merely to increase item count.
Robotics & Automation must not declare mastery solely because the learner answered one item correctly.
Robotics & Automation must not declare incompetence solely because the learner missed one extreme item.
Robotics & Automation must preserve raw response evidence so scoring can be audited.
Robotics & Automation must support versioned question banks so later edits do not invalidate historical diagnostics.
Robotics & Automation must distinguish domain knowledge evidence from general learning-process evidence.
Robotics & Automation must provide learner-readable explanations of why a path item was selected.
Robotics & Automation must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.36 Skilled Trades & Craftsmanship
Canonical slug: skilled-trades-and-craftsmanship
Primary diagnostic skills: materials, tools, measurement, process sequencing, safety, quality.
Skilled Trades & Craftsmanship must have a real skill graph rather than a single flat list of questions.
Each primary skill in Skilled Trades & Craftsmanship must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Skilled Trades & Craftsmanship questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Skilled Trades & Craftsmanship diagnostic metadata must declare which dimensions an item is permitted to measure.
Skilled Trades & Craftsmanship difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Skilled Trades & Craftsmanship must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Skilled Trades & Craftsmanship path generation must repair blocking prerequisites before recommending dependent advanced skills.
Skilled Trades & Craftsmanship must persist domain-specific mastery independently from every other domain.
Skilled Trades & Craftsmanship must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Skilled Trades & Craftsmanship must expose coverage status based on actual executable data, not a manually chosen boolean.
Skilled Trades & Craftsmanship must have at least one integration test proving a complete diagnostic path when marked operational.
Skilled Trades & Craftsmanship must have at least one test proving answer keys are not returned to the client.
Skilled Trades & Craftsmanship must have at least one test proving a wrong first answer cannot be retried.
Skilled Trades & Craftsmanship must have at least one test proving the resulting learner state is persisted.
Skilled Trades & Craftsmanship must have at least one test proving path ordering respects prerequisites.
Skilled Trades & Craftsmanship must define the instructional strategy modifiers that matter for its disciplinary structure.
Skilled Trades & Craftsmanship must not use the same question text for multiple skills merely to increase item count.
Skilled Trades & Craftsmanship must not declare mastery solely because the learner answered one item correctly.
Skilled Trades & Craftsmanship must not declare incompetence solely because the learner missed one extreme item.
Skilled Trades & Craftsmanship must preserve raw response evidence so scoring can be audited.
Skilled Trades & Craftsmanship must support versioned question banks so later edits do not invalidate historical diagnostics.
Skilled Trades & Craftsmanship must distinguish domain knowledge evidence from general learning-process evidence.
Skilled Trades & Craftsmanship must provide learner-readable explanations of why a path item was selected.
Skilled Trades & Craftsmanship must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.37 Sociology
Canonical slug: sociology
Primary diagnostic skills: social structure, institutions, culture, inequality, research methods, social interaction.
Sociology must have a real skill graph rather than a single flat list of questions.
Each primary skill in Sociology must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Sociology questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Sociology diagnostic metadata must declare which dimensions an item is permitted to measure.
Sociology difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Sociology must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Sociology path generation must repair blocking prerequisites before recommending dependent advanced skills.
Sociology must persist domain-specific mastery independently from every other domain.
Sociology must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Sociology must expose coverage status based on actual executable data, not a manually chosen boolean.
Sociology must have at least one integration test proving a complete diagnostic path when marked operational.
Sociology must have at least one test proving answer keys are not returned to the client.
Sociology must have at least one test proving a wrong first answer cannot be retried.
Sociology must have at least one test proving the resulting learner state is persisted.
Sociology must have at least one test proving path ordering respects prerequisites.
Sociology must define the instructional strategy modifiers that matter for its disciplinary structure.
Sociology must not use the same question text for multiple skills merely to increase item count.
Sociology must not declare mastery solely because the learner answered one item correctly.
Sociology must not declare incompetence solely because the learner missed one extreme item.
Sociology must preserve raw response evidence so scoring can be audited.
Sociology must support versioned question banks so later edits do not invalidate historical diagnostics.
Sociology must distinguish domain knowledge evidence from general learning-process evidence.
Sociology must provide learner-readable explanations of why a path item was selected.
Sociology must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.38 Software Engineering
Canonical slug: software-engineering
Primary diagnostic skills: requirements, architecture, design, testing, debugging, maintenance.
Software Engineering must have a real skill graph rather than a single flat list of questions.
Each primary skill in Software Engineering must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Software Engineering questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Software Engineering diagnostic metadata must declare which dimensions an item is permitted to measure.
Software Engineering difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Software Engineering must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Software Engineering path generation must repair blocking prerequisites before recommending dependent advanced skills.
Software Engineering must persist domain-specific mastery independently from every other domain.
Software Engineering must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Software Engineering must expose coverage status based on actual executable data, not a manually chosen boolean.
Software Engineering must have at least one integration test proving a complete diagnostic path when marked operational.
Software Engineering must have at least one test proving answer keys are not returned to the client.
Software Engineering must have at least one test proving a wrong first answer cannot be retried.
Software Engineering must have at least one test proving the resulting learner state is persisted.
Software Engineering must have at least one test proving path ordering respects prerequisites.
Software Engineering must define the instructional strategy modifiers that matter for its disciplinary structure.
Software Engineering must not use the same question text for multiple skills merely to increase item count.
Software Engineering must not declare mastery solely because the learner answered one item correctly.
Software Engineering must not declare incompetence solely because the learner missed one extreme item.
Software Engineering must preserve raw response evidence so scoring can be audited.
Software Engineering must support versioned question banks so later edits do not invalidate historical diagnostics.
Software Engineering must distinguish domain knowledge evidence from general learning-process evidence.
Software Engineering must provide learner-readable explanations of why a path item was selected.
Software Engineering must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.39 Sports Science & Physical Performance
Canonical slug: sports-science-and-physical-performance
Primary diagnostic skills: biomechanics, physiology, training, recovery, nutrition, performance analysis.
Sports Science & Physical Performance must have a real skill graph rather than a single flat list of questions.
Each primary skill in Sports Science & Physical Performance must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Sports Science & Physical Performance questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Sports Science & Physical Performance diagnostic metadata must declare which dimensions an item is permitted to measure.
Sports Science & Physical Performance difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Sports Science & Physical Performance must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Sports Science & Physical Performance path generation must repair blocking prerequisites before recommending dependent advanced skills.
Sports Science & Physical Performance must persist domain-specific mastery independently from every other domain.
Sports Science & Physical Performance must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Sports Science & Physical Performance must expose coverage status based on actual executable data, not a manually chosen boolean.
Sports Science & Physical Performance must have at least one integration test proving a complete diagnostic path when marked operational.
Sports Science & Physical Performance must have at least one test proving answer keys are not returned to the client.
Sports Science & Physical Performance must have at least one test proving a wrong first answer cannot be retried.
Sports Science & Physical Performance must have at least one test proving the resulting learner state is persisted.
Sports Science & Physical Performance must have at least one test proving path ordering respects prerequisites.
Sports Science & Physical Performance must define the instructional strategy modifiers that matter for its disciplinary structure.
Sports Science & Physical Performance must not use the same question text for multiple skills merely to increase item count.
Sports Science & Physical Performance must not declare mastery solely because the learner answered one item correctly.
Sports Science & Physical Performance must not declare incompetence solely because the learner missed one extreme item.
Sports Science & Physical Performance must preserve raw response evidence so scoring can be audited.
Sports Science & Physical Performance must support versioned question banks so later edits do not invalidate historical diagnostics.
Sports Science & Physical Performance must distinguish domain knowledge evidence from general learning-process evidence.
Sports Science & Physical Performance must provide learner-readable explanations of why a path item was selected.
Sports Science & Physical Performance must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

## 5.40 Visual Arts & Design
Canonical slug: visual-arts-and-design
Primary diagnostic skills: composition, color, form, visual hierarchy, design process, critique.
Visual Arts & Design must have a real skill graph rather than a single flat list of questions.
Each primary skill in Visual Arts & Design must contain assessable subskills or atomic competencies.
Each skill must define prerequisite relationships where prerequisite knowledge materially affects later performance.
Each skill must map to at least one diagnostic item before that skill can be considered diagnostically covered.
Each skill must map to learning-path nodes before it can be considered instructionally covered.
Visual Arts & Design questions must use authentic concepts and tasks from the domain, not generic placeholder prompts.
Visual Arts & Design diagnostic metadata must declare which dimensions an item is permitted to measure.
Visual Arts & Design difficulty must distinguish recall, application, reasoning, and transfer where those constructs differ.
Visual Arts & Design must contain items that can separate weak prerequisite knowledge from advanced reasoning ability.
Visual Arts & Design path generation must repair blocking prerequisites before recommending dependent advanced skills.
Visual Arts & Design must persist domain-specific mastery independently from every other domain.
Visual Arts & Design must support an honest insufficient-evidence state when its bank cannot support a conclusion.
Visual Arts & Design must expose coverage status based on actual executable data, not a manually chosen boolean.
Visual Arts & Design must have at least one integration test proving a complete diagnostic path when marked operational.
Visual Arts & Design must have at least one test proving answer keys are not returned to the client.
Visual Arts & Design must have at least one test proving a wrong first answer cannot be retried.
Visual Arts & Design must have at least one test proving the resulting learner state is persisted.
Visual Arts & Design must have at least one test proving path ordering respects prerequisites.
Visual Arts & Design must define the instructional strategy modifiers that matter for its disciplinary structure.
Visual Arts & Design must not use the same question text for multiple skills merely to increase item count.
Visual Arts & Design must not declare mastery solely because the learner answered one item correctly.
Visual Arts & Design must not declare incompetence solely because the learner missed one extreme item.
Visual Arts & Design must preserve raw response evidence so scoring can be audited.
Visual Arts & Design must support versioned question banks so later edits do not invalidate historical diagnostics.
Visual Arts & Design must distinguish domain knowledge evidence from general learning-process evidence.
Visual Arts & Design must provide learner-readable explanations of why a path item was selected.
Visual Arts & Design must integrate with the generic R1 engine instead of creating a second domain-specific placement engine.

# 6. TEN R1 INSTRUCTIONAL PROFILES
## 6.1 Foundation Builder
Classification signal: lower demonstrated prerequisite stability with adequate persistence.
Default instructional response: small chunks, prerequisite repair, worked examples, frequent retrieval.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

## 6.2 Deep Processor
Classification signal: strong accuracy and reasoning with slower but consistent responses.
Default instructional response: conceptual depth, fewer simultaneous concepts, deliberate practice.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

## 6.3 Rapid Explorer
Classification signal: high learning speed with sufficient accuracy and adaptability.
Default instructional response: faster progression, varied examples, frequent transfer challenges.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

## 6.4 Practice-Driven Learner
Classification signal: strong improvement after repeated attempts and stable procedural performance.
Default instructional response: practice-heavy sequencing, immediate feedback, spaced repetition.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

## 6.5 Precision Learner
Classification signal: high accuracy and consistency with sensitivity to errors.
Default instructional response: precision checks, error analysis, progressive complexity.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

## 6.6 Conceptual Connector
Classification signal: strong transfer and cross-concept reasoning.
Default instructional response: analogy, concept maps, synthesis tasks, interdisciplinary transfer.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

## 6.7 Persistent Solver
Classification signal: sustained performance during difficult items.
Default instructional response: challenge ladders, productive struggle, delayed hints.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

## 6.8 Guided Progressor
Classification signal: benefits materially from scaffolding and explicit structure.
Default instructional response: stepwise scaffolds, worked examples, gradually fading support.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

## 6.9 Independent Investigator
Classification signal: strong unguided reasoning and self-correction.
Default instructional response: open problems, exploration, minimal scaffolding, reflection.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

## 6.10 Balanced Adaptive Learner
Classification signal: no dominant profile with adequate evidence across dimensions.
Default instructional response: balanced mix with continuous adaptation.
This is an R1 instructional profile, not a clinical, psychological, intelligence, or personality diagnosis.
The profile must be calculated from multiple observed dimensions and must store the evidence used.
The profile must have a minimum evidence threshold and a confidence score.
If the learner matches multiple profiles closely, the engine must preserve the ambiguity instead of inventing certainty.
Profile classification must be deterministic for identical evidence and configuration.
Profile selection must be recalculable after new evidence without deleting the historical observations.
The selected profile must affect at least one measurable strategy parameter.
The selected profile must be visible in the learner context supplied to lesson generation.
A profile must never override a domain-specific mastery fact.
A profile must never claim that a learner is 'smart', 'stupid', 'gifted', or any other identity-level label.
A profile must describe what instructional conditions currently appear productive.

# 7. EVIDENCE DIMENSIONS
## 7.1 knowledge
Definition: correctness on domain-relevant content.
Evidence for knowledge may only come from question metadata that explicitly declares knowledge as a measured dimension.
A question that does not declare knowledge must contribute zero evidence to knowledge.
The scorer must retain evidence count, weighted score, consistency, and confidence for knowledge.
The system must support INSUFFICIENT_EVIDENCE for knowledge.
The threshold for knowledge must be configurable and covered by tests.
Extreme difficulty items must not dominate knowledge unless the diagnostic design explicitly weights them.
Response time for knowledge must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

## 7.2 accuracy
Definition: proportion and consistency of correct responses.
Evidence for accuracy may only come from question metadata that explicitly declares accuracy as a measured dimension.
A question that does not declare accuracy must contribute zero evidence to accuracy.
The scorer must retain evidence count, weighted score, consistency, and confidence for accuracy.
The system must support INSUFFICIENT_EVIDENCE for accuracy.
The threshold for accuracy must be configurable and covered by tests.
Extreme difficulty items must not dominate accuracy unless the diagnostic design explicitly weights them.
Response time for accuracy must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

## 7.3 reasoning
Definition: performance on multi-step or inference-based tasks.
Evidence for reasoning may only come from question metadata that explicitly declares reasoning as a measured dimension.
A question that does not declare reasoning must contribute zero evidence to reasoning.
The scorer must retain evidence count, weighted score, consistency, and confidence for reasoning.
The system must support INSUFFICIENT_EVIDENCE for reasoning.
The threshold for reasoning must be configurable and covered by tests.
Extreme difficulty items must not dominate reasoning unless the diagnostic design explicitly weights them.
Response time for reasoning must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

## 7.4 learning_speed
Definition: speed conditioned on correctness and difficulty.
Evidence for learning_speed may only come from question metadata that explicitly declares learning_speed as a measured dimension.
A question that does not declare learning_speed must contribute zero evidence to learning_speed.
The scorer must retain evidence count, weighted score, consistency, and confidence for learning_speed.
The system must support INSUFFICIENT_EVIDENCE for learning_speed.
The threshold for learning_speed must be configurable and covered by tests.
Extreme difficulty items must not dominate learning_speed unless the diagnostic design explicitly weights them.
Response time for learning_speed must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

## 7.5 focus
Definition: consistency across a sustained diagnostic sequence.
Evidence for focus may only come from question metadata that explicitly declares focus as a measured dimension.
A question that does not declare focus must contribute zero evidence to focus.
The scorer must retain evidence count, weighted score, consistency, and confidence for focus.
The system must support INSUFFICIENT_EVIDENCE for focus.
The threshold for focus must be configurable and covered by tests.
Extreme difficulty items must not dominate focus unless the diagnostic design explicitly weights them.
Response time for focus must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

## 7.6 adaptability
Definition: performance when task representation or strategy changes.
Evidence for adaptability may only come from question metadata that explicitly declares adaptability as a measured dimension.
A question that does not declare adaptability must contribute zero evidence to adaptability.
The scorer must retain evidence count, weighted score, consistency, and confidence for adaptability.
The system must support INSUFFICIENT_EVIDENCE for adaptability.
The threshold for adaptability must be configurable and covered by tests.
Extreme difficulty items must not dominate adaptability unless the diagnostic design explicitly weights them.
Response time for adaptability must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

## 7.7 memory
Definition: retention demonstrated through appropriate repeated or delayed retrieval.
Evidence for memory may only come from question metadata that explicitly declares memory as a measured dimension.
A question that does not declare memory must contribute zero evidence to memory.
The scorer must retain evidence count, weighted score, consistency, and confidence for memory.
The system must support INSUFFICIENT_EVIDENCE for memory.
The threshold for memory must be configurable and covered by tests.
Extreme difficulty items must not dominate memory unless the diagnostic design explicitly weights them.
Response time for memory must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

## 7.8 confidence_calibration
Definition: relationship between stated confidence and actual correctness.
Evidence for confidence_calibration may only come from question metadata that explicitly declares confidence_calibration as a measured dimension.
A question that does not declare confidence_calibration must contribute zero evidence to confidence_calibration.
The scorer must retain evidence count, weighted score, consistency, and confidence for confidence_calibration.
The system must support INSUFFICIENT_EVIDENCE for confidence_calibration.
The threshold for confidence_calibration must be configurable and covered by tests.
Extreme difficulty items must not dominate confidence_calibration unless the diagnostic design explicitly weights them.
Response time for confidence_calibration must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

## 7.9 persistence
Definition: continued engagement and performance under increasing challenge.
Evidence for persistence may only come from question metadata that explicitly declares persistence as a measured dimension.
A question that does not declare persistence must contribute zero evidence to persistence.
The scorer must retain evidence count, weighted score, consistency, and confidence for persistence.
The system must support INSUFFICIENT_EVIDENCE for persistence.
The threshold for persistence must be configurable and covered by tests.
Extreme difficulty items must not dominate persistence unless the diagnostic design explicitly weights them.
Response time for persistence must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

## 7.10 independence
Definition: performance when scaffolding is absent.
Evidence for independence may only come from question metadata that explicitly declares independence as a measured dimension.
A question that does not declare independence must contribute zero evidence to independence.
The scorer must retain evidence count, weighted score, consistency, and confidence for independence.
The system must support INSUFFICIENT_EVIDENCE for independence.
The threshold for independence must be configurable and covered by tests.
Extreme difficulty items must not dominate independence unless the diagnostic design explicitly weights them.
Response time for independence must be interpreted with correctness and item difficulty.
Confidence statements must never substitute for performance evidence.

# 8. SCORING ENGINE
8.1 Calculate item-level evidence from trusted server-side response data.
8.2 Apply question metadata weights only after validating the metadata schema.
8.3 Aggregate evidence by dimension and skill separately.
8.4 Calculate skill mastery from the configured scoring model.
8.5 Calculate dimension confidence from evidence quantity and consistency.
8.6 Return insufficient evidence when the configured minimum evidence is not reached.
8.7 Store the scoring configuration/version with the assessment result.
8.8 Make scoreAttempt a pure deterministic function wherever possible.
8.9 Never use an LLM call inside the authoritative scoring function.
8.10 Never use a random number to decide a score.
8.11 Never use the learner's desired result as an input.
8.12 Never change a wrong response to correct because the learner later learned the answer.
8.13 Preserve raw responses for auditability.
8.14 Expose a machine-readable diagnostic result and a learner-readable explanation separately.
# 9. STAGE AND LEVEL ENGINE
9.1 Stage is a coarse instructional placement representing a meaningful curriculum band.
9.2 Level is a finer-grained mastery position within the selected stage.
9.3 Both are domain-specific.
9.4 Stage is determined by assessment evidence, not by a UI default.
9.5 Level is derived from mastery using the existing deterministic levelFromMastery rule when compatible with this specification.
9.6 Mastery updates after lessons and quizzes must use the existing EMA adaptation mechanism.
9.7 Stage must not drift merely because a single quiz observation is high.
9.8 Level movement must require crossing the configured mastery band.
9.9 Placement must record the rule/configuration version used.
9.10 Results must show insufficient evidence if placement cannot be supported.
# 10. EXECUTABLE LEARNING STRATEGY
10.1 concept_practice_ratio: controls relative conceptual explanation versus active practice.
The value of concept_practice_ratio must be numeric/configurable and consumed by downstream learning logic.
The value of concept_practice_ratio must not be decorative metadata that never changes behavior.
10.2 review_spacing: controls spacing between retrieval opportunities.
The value of review_spacing must be numeric/configurable and consumed by downstream learning logic.
The value of review_spacing must not be decorative metadata that never changes behavior.
10.3 challenge_frequency: controls how often higher-difficulty items are introduced.
The value of challenge_frequency must be numeric/configurable and consumed by downstream learning logic.
The value of challenge_frequency must not be decorative metadata that never changes behavior.
10.4 scaffold_level: controls how much procedural support is shown.
The value of scaffold_level must be numeric/configurable and consumed by downstream learning logic.
The value of scaffold_level must not be decorative metadata that never changes behavior.
10.5 worked_example_frequency: controls frequency of fully worked examples.
The value of worked_example_frequency must be numeric/configurable and consumed by downstream learning logic.
The value of worked_example_frequency must not be decorative metadata that never changes behavior.
10.6 retrieval_frequency: controls deliberate recall opportunities.
The value of retrieval_frequency must be numeric/configurable and consumed by downstream learning logic.
The value of retrieval_frequency must not be decorative metadata that never changes behavior.
10.7 feedback_granularity: controls whether feedback is brief, stepwise, or diagnostic.
The value of feedback_granularity must be numeric/configurable and consumed by downstream learning logic.
The value of feedback_granularity must not be decorative metadata that never changes behavior.
10.8 task_chunk_size: controls how much material is presented before a checkpoint.
The value of task_chunk_size must be numeric/configurable and consumed by downstream learning logic.
The value of task_chunk_size must not be decorative metadata that never changes behavior.
10.9 progression_aggressiveness: controls speed of movement after stable mastery.
The value of progression_aggressiveness must be numeric/configurable and consumed by downstream learning logic.
The value of progression_aggressiveness must not be decorative metadata that never changes behavior.
10.10 consolidation_frequency: controls review of recently mastered material.
The value of consolidation_frequency must be numeric/configurable and consumed by downstream learning logic.
The value of consolidation_frequency must not be decorative metadata that never changes behavior.
10.11 transfer_frequency: controls novel-context application.
The value of transfer_frequency must be numeric/configurable and consumed by downstream learning logic.
The value of transfer_frequency must not be decorative metadata that never changes behavior.
Strategy composition order: base defaults -> profile modifiers -> domain modifiers -> stage modifiers -> level modifiers -> mastery modifiers -> confidence safeguards -> clamp.
Every modifier must have a documented reason.
Strategy composition must be deterministic.
Strategy values must be persisted with the placement or learner strategy record.

# 11. PERSONALIZED PATH ENGINE
11.1 The path generator receives a skill graph and a learner state.
11.2 The learner state includes domain, stage, level, skill mastery, evidence confidence, profile, and strategy.
11.3 First identify prerequisite blockers.
11.4 Then identify weak but learnable skills.
11.5 Then identify unstable skills requiring consolidation.
11.6 Then identify the next progression skills.
11.7 Then insert transfer/challenge opportunities when mastery supports them.
11.8 Never place a dependent skill before an unmet critical prerequisite.
11.9 Never recommend a mastered skill as new learning without an explicit consolidation reason.
11.10 Every path item must carry a machine-readable reason code.
11.11 Every path item must carry a learner-readable explanation.
11.12 Path generation must be deterministic.
11.13 Path generation must be versioned.
11.14 Path generation must be re-runnable after new evidence.
11.15 Path generation must not require an LLM.
11.16 An LLM may explain or enrich a path item after the deterministic engine has chosen it.
# 12. WELCOME EXPERIENCE STATE MACHINE
12.1 NOT_STARTED: account exists but no diagnostic attempt has begun.
12.2 IN_PROGRESS: an assessment attempt exists and has unanswered questions.
12.3 ANSWERING: the active question is visible and its timer is running.
12.4 ANSWERED: the active question has a persisted final response.
12.5 COMPLETED: all required items are answered and finalization succeeds.
12.6 FAILED_FINALIZATION: raw responses exist but placement/result persistence failed; learner remains gated.
12.7 COMPLETED_WITH_INSUFFICIENT_EVIDENCE: diagnostic finished but some dimensions cannot be classified honestly.
The middleware gate must block normal application routes until completion is persisted.
The Welcome route and required assessment APIs remain available to the gated learner.
Refreshing during an active assessment must recover the persisted attempt rather than silently create a new one.
A failed submission must not consume the question twice.
A completed assessment must not be re-run accidentally by refresh unless the product explicitly offers reassessment.

# 13. API CONTRACTS
13.1 /api/r1/me may expose learner state but never question answer keys.
13.2 /api/r1/domains exposes domain metadata and operational coverage.
13.3 /api/r1/domains/[slug] exposes safe diagnostic metadata and safe question payloads.
13.4 /api/r1/assessment creates or resumes a server-owned attempt.
13.5 /api/r1/assessment/submit accepts an answer and server-trusted attempt/question identifiers.
13.6 /api/r1/assessment/submit rejects duplicate question responses.
13.7 /api/r1/assessment/submit returns completion state without revealing future answer keys.
13.8 /api/r1/progress records post-placement observations and applies continuous adaptation.
13.9 AI lesson endpoints require the Welcome gate after placement exists.
13.10 All APIs validate authenticated ownership.
13.11 All APIs validate request schema.
13.12 All APIs reject unknown domains/questions.
13.13 All APIs return explicit error codes for invalid diagnostic state.
# 14. DATABASE CONTRACT
14.1 Profiles store persistent onboarding state.
14.2 Assessment attempts store user, domain, version, state, and timing metadata.
14.3 Assessment responses store one authoritative first response per question per attempt.
14.4 Question banks store answer keys server-side.
14.5 Question metadata stores skill and diagnostic dimensions.
14.6 Placements store stage, level, mastery, strategy, and placement timestamps.
14.7 Diagnostics store profile and dimension evidence/results in a versioned structure.
14.8 Learning paths store ordered path items and reason codes.
14.9 Skill mastery is domain-specific.
14.10 Historical diagnostic evidence is immutable after finalization except through explicit correction tooling.
14.11 Unique constraints must exist for every ON CONFLICT inference target.
14.12 Migrations must be rerunnable according to project conventions.
14.13 Do not add duplicate timestamp columns when an existing placed_at/updated_at field already represents the concept.
# 15. LLM BOUNDARY
15.1 The LLM can generate explanations adapted to the learner's strategy.
15.2 The LLM can generate examples constrained by domain, skill, difficulty, and curriculum position.
15.3 The LLM can generate practice variations after the deterministic engine chooses the skill.
15.4 The LLM can provide natural-language feedback after the deterministic scorer determines correctness.
15.5 The LLM cannot choose authoritative correctness.
15.6 The LLM cannot change Stage.
15.7 The LLM cannot change Level.
15.8 The LLM cannot invent mastery evidence.
15.9 The LLM cannot assign a profile without deterministic evidence.
15.10 The LLM cannot reorder prerequisite constraints.
15.11 The LLM cannot silently persist learner-state changes.
15.12 The LLM receives structured R1 context rather than raw uncontrolled database access.
# 16. TEST PLAN
16.1 TEST: new user is redirected to Welcome.
16.2 TEST: old incomplete user is redirected to Welcome.
16.3 TEST: completed user can access dashboard.
16.4 TEST: Welcome route does not redirect to itself.
16.5 TEST: assessment API is available to incomplete user.
16.6 TEST: question payload contains no correct answer.
16.7 TEST: wrong answer is accepted as final.
16.8 TEST: correct answer is accepted as final.
16.9 TEST: second answer for same question is rejected.
16.10 TEST: client cannot submit trusted correctness.
16.11 TEST: timer starts on question activation.
16.12 TEST: timer stops on first accepted submission.
16.13 TEST: timeout closes the item.
16.14 TEST: negative response times are clamped.
16.15 TEST: excessive response times are clamped.
16.16 TEST: unknown question is rejected.
16.17 TEST: question belonging to another attempt is rejected.
16.18 TEST: attempt belonging to another user is rejected.
16.19 TEST: assessment completion requires all required items.
16.20 TEST: failed finalization leaves onboarding incomplete.
16.21 TEST: successful finalization sets onboarding complete.
16.22 TEST: stage is persisted.
16.23 TEST: level is persisted.
16.24 TEST: mastery is persisted.
16.25 TEST: profile confidence is persisted.
16.26 TEST: insufficient evidence is represented explicitly.
16.27 TEST: strategy parameters are persisted.
16.28 TEST: path reasons are persisted.
16.29 TEST: path respects prerequisites.
16.30 TEST: mastered skills are not falsely scheduled as new learning.
16.31 TEST: continuous adaptation updates mastery.
16.32 TEST: stage remains assessment-controlled.
16.33 TEST: LLM context contains deterministic learner state.
16.34 TEST: all forty registry entries are valid.
16.35 TEST: every operational domain has executable coverage.
# 17. ACCEPTANCE CRITERIA
17.1 Do not report 'complete' if any required domain is only a registry entry.
17.2 Do not report 'complete' if the question bank is placeholder content.
17.3 Do not report 'complete' if results are static text.
17.4 Do not report 'complete' if profile selection is decorative.
17.5 Do not report 'complete' if strategy values do not influence lessons/path generation.
17.6 Do not report 'complete' if path ordering is hardcoded for every learner.
17.7 Do not report 'complete' if answer keys reach the browser.
17.8 Do not report 'complete' if wrong answers can be retried.
17.9 Do not report 'complete' if timing is manually started.
17.10 Do not report 'complete' if evidence is fabricated.
17.11 Do not report 'complete' if insufficient evidence is hidden.
17.12 Do not report 'complete' if migrations required for the feature are unapplied.
17.13 Do not report 'complete' if tests only cover helper functions while the real user flow is broken.
17.14 Do not report 'complete' if a domain says Take the diagnostic but the API cannot actually run it.
# 18. FORTY-DOMAIN ACCEPTANCE MATRIX
18.1.1 Agriculture / soil science: define at least one atomic competency that can be observed independently.
18.1.1.a Agriculture / soil science: map the competency to a prerequisite-aware skill node.
18.1.1.b Agriculture / soil science: create diagnostic items whose metadata explicitly measures the intended construct.
18.1.1.c Agriculture / soil science: cover at least two meaningful difficulty bands.
18.1.1.d Agriculture / soil science: map the competency to at least one learning-path node.
18.1.1.e Agriculture / soil science: verify the competency can influence mastery without fabricating evidence.
18.1.1.f Agriculture / soil science: verify the path generator respects prerequisite ordering.
18.1.1.g Agriculture / soil science: verify the learner result contains a reason when this skill is prioritized.
18.1.1.h Agriculture / soil science: verify historical responses remain auditable.
18.1.1.i Agriculture / soil science: verify insufficient evidence is possible when coverage is inadequate.
18.1.1.j Agriculture / soil science: verify the generic engine, not a duplicate engine, handles execution.
18.1.2 Agriculture / crop production: define at least one atomic competency that can be observed independently.
18.1.2.a Agriculture / crop production: map the competency to a prerequisite-aware skill node.
18.1.2.b Agriculture / crop production: create diagnostic items whose metadata explicitly measures the intended construct.
18.1.2.c Agriculture / crop production: cover at least two meaningful difficulty bands.
18.1.2.d Agriculture / crop production: map the competency to at least one learning-path node.
18.1.2.e Agriculture / crop production: verify the competency can influence mastery without fabricating evidence.
18.1.2.f Agriculture / crop production: verify the path generator respects prerequisite ordering.
18.1.2.g Agriculture / crop production: verify the learner result contains a reason when this skill is prioritized.
18.1.2.h Agriculture / crop production: verify historical responses remain auditable.
18.1.2.i Agriculture / crop production: verify insufficient evidence is possible when coverage is inadequate.
18.1.2.j Agriculture / crop production: verify the generic engine, not a duplicate engine, handles execution.
18.1.3 Agriculture / plant biology: define at least one atomic competency that can be observed independently.
18.1.3.a Agriculture / plant biology: map the competency to a prerequisite-aware skill node.
18.1.3.b Agriculture / plant biology: create diagnostic items whose metadata explicitly measures the intended construct.
18.1.3.c Agriculture / plant biology: cover at least two meaningful difficulty bands.
18.1.3.d Agriculture / plant biology: map the competency to at least one learning-path node.
18.1.3.e Agriculture / plant biology: verify the competency can influence mastery without fabricating evidence.
18.1.3.f Agriculture / plant biology: verify the path generator respects prerequisite ordering.
18.1.3.g Agriculture / plant biology: verify the learner result contains a reason when this skill is prioritized.
18.1.3.h Agriculture / plant biology: verify historical responses remain auditable.
18.1.3.i Agriculture / plant biology: verify insufficient evidence is possible when coverage is inadequate.
18.1.3.j Agriculture / plant biology: verify the generic engine, not a duplicate engine, handles execution.
18.1.4 Agriculture / irrigation: define at least one atomic competency that can be observed independently.
18.1.4.a Agriculture / irrigation: map the competency to a prerequisite-aware skill node.
18.1.4.b Agriculture / irrigation: create diagnostic items whose metadata explicitly measures the intended construct.
18.1.4.c Agriculture / irrigation: cover at least two meaningful difficulty bands.
18.1.4.d Agriculture / irrigation: map the competency to at least one learning-path node.
18.1.4.e Agriculture / irrigation: verify the competency can influence mastery without fabricating evidence.
18.1.4.f Agriculture / irrigation: verify the path generator respects prerequisite ordering.
18.1.4.g Agriculture / irrigation: verify the learner result contains a reason when this skill is prioritized.
18.1.4.h Agriculture / irrigation: verify historical responses remain auditable.
18.1.4.i Agriculture / irrigation: verify insufficient evidence is possible when coverage is inadequate.
18.1.4.j Agriculture / irrigation: verify the generic engine, not a duplicate engine, handles execution.
18.1.5 Agriculture / livestock: define at least one atomic competency that can be observed independently.
18.1.5.a Agriculture / livestock: map the competency to a prerequisite-aware skill node.
18.1.5.b Agriculture / livestock: create diagnostic items whose metadata explicitly measures the intended construct.
18.1.5.c Agriculture / livestock: cover at least two meaningful difficulty bands.
18.1.5.d Agriculture / livestock: map the competency to at least one learning-path node.
18.1.5.e Agriculture / livestock: verify the competency can influence mastery without fabricating evidence.
18.1.5.f Agriculture / livestock: verify the path generator respects prerequisite ordering.
18.1.5.g Agriculture / livestock: verify the learner result contains a reason when this skill is prioritized.
18.1.5.h Agriculture / livestock: verify historical responses remain auditable.
18.1.5.i Agriculture / livestock: verify insufficient evidence is possible when coverage is inadequate.
18.1.5.j Agriculture / livestock: verify the generic engine, not a duplicate engine, handles execution.
18.1.6 Agriculture / farm economics: define at least one atomic competency that can be observed independently.
18.1.6.a Agriculture / farm economics: map the competency to a prerequisite-aware skill node.
18.1.6.b Agriculture / farm economics: create diagnostic items whose metadata explicitly measures the intended construct.
18.1.6.c Agriculture / farm economics: cover at least two meaningful difficulty bands.
18.1.6.d Agriculture / farm economics: map the competency to at least one learning-path node.
18.1.6.e Agriculture / farm economics: verify the competency can influence mastery without fabricating evidence.
18.1.6.f Agriculture / farm economics: verify the path generator respects prerequisite ordering.
18.1.6.g Agriculture / farm economics: verify the learner result contains a reason when this skill is prioritized.
18.1.6.h Agriculture / farm economics: verify historical responses remain auditable.
18.1.6.i Agriculture / farm economics: verify insufficient evidence is possible when coverage is inadequate.
18.1.6.j Agriculture / farm economics: verify the generic engine, not a duplicate engine, handles execution.
18.1.DOMAIN: Agriculture must not be marked operational until its six primary skill areas above are executable end-to-end.
18.1.DOMAIN: Agriculture coverage must be calculated from actual question/skill/path records.
18.1.DOMAIN: Agriculture must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.1.DOMAIN: Agriculture must have a diagnostic version identifier.
18.1.DOMAIN: Agriculture must have at least one end-to-end automated test.
18.2.1 Architecture / architectural design: define at least one atomic competency that can be observed independently.
18.2.1.a Architecture / architectural design: map the competency to a prerequisite-aware skill node.
18.2.1.b Architecture / architectural design: create diagnostic items whose metadata explicitly measures the intended construct.
18.2.1.c Architecture / architectural design: cover at least two meaningful difficulty bands.
18.2.1.d Architecture / architectural design: map the competency to at least one learning-path node.
18.2.1.e Architecture / architectural design: verify the competency can influence mastery without fabricating evidence.
18.2.1.f Architecture / architectural design: verify the path generator respects prerequisite ordering.
18.2.1.g Architecture / architectural design: verify the learner result contains a reason when this skill is prioritized.
18.2.1.h Architecture / architectural design: verify historical responses remain auditable.
18.2.1.i Architecture / architectural design: verify insufficient evidence is possible when coverage is inadequate.
18.2.1.j Architecture / architectural design: verify the generic engine, not a duplicate engine, handles execution.
18.2.2 Architecture / structures: define at least one atomic competency that can be observed independently.
18.2.2.a Architecture / structures: map the competency to a prerequisite-aware skill node.
18.2.2.b Architecture / structures: create diagnostic items whose metadata explicitly measures the intended construct.
18.2.2.c Architecture / structures: cover at least two meaningful difficulty bands.
18.2.2.d Architecture / structures: map the competency to at least one learning-path node.
18.2.2.e Architecture / structures: verify the competency can influence mastery without fabricating evidence.
18.2.2.f Architecture / structures: verify the path generator respects prerequisite ordering.
18.2.2.g Architecture / structures: verify the learner result contains a reason when this skill is prioritized.
18.2.2.h Architecture / structures: verify historical responses remain auditable.
18.2.2.i Architecture / structures: verify insufficient evidence is possible when coverage is inadequate.
18.2.2.j Architecture / structures: verify the generic engine, not a duplicate engine, handles execution.
18.2.3 Architecture / materials: define at least one atomic competency that can be observed independently.
18.2.3.a Architecture / materials: map the competency to a prerequisite-aware skill node.
18.2.3.b Architecture / materials: create diagnostic items whose metadata explicitly measures the intended construct.
18.2.3.c Architecture / materials: cover at least two meaningful difficulty bands.
18.2.3.d Architecture / materials: map the competency to at least one learning-path node.
18.2.3.e Architecture / materials: verify the competency can influence mastery without fabricating evidence.
18.2.3.f Architecture / materials: verify the path generator respects prerequisite ordering.
18.2.3.g Architecture / materials: verify the learner result contains a reason when this skill is prioritized.
18.2.3.h Architecture / materials: verify historical responses remain auditable.
18.2.3.i Architecture / materials: verify insufficient evidence is possible when coverage is inadequate.
18.2.3.j Architecture / materials: verify the generic engine, not a duplicate engine, handles execution.
18.2.4 Architecture / building systems: define at least one atomic competency that can be observed independently.
18.2.4.a Architecture / building systems: map the competency to a prerequisite-aware skill node.
18.2.4.b Architecture / building systems: create diagnostic items whose metadata explicitly measures the intended construct.
18.2.4.c Architecture / building systems: cover at least two meaningful difficulty bands.
18.2.4.d Architecture / building systems: map the competency to at least one learning-path node.
18.2.4.e Architecture / building systems: verify the competency can influence mastery without fabricating evidence.
18.2.4.f Architecture / building systems: verify the path generator respects prerequisite ordering.
18.2.4.g Architecture / building systems: verify the learner result contains a reason when this skill is prioritized.
18.2.4.h Architecture / building systems: verify historical responses remain auditable.
18.2.4.i Architecture / building systems: verify insufficient evidence is possible when coverage is inadequate.
18.2.4.j Architecture / building systems: verify the generic engine, not a duplicate engine, handles execution.
18.2.5 Architecture / spatial planning: define at least one atomic competency that can be observed independently.
18.2.5.a Architecture / spatial planning: map the competency to a prerequisite-aware skill node.
18.2.5.b Architecture / spatial planning: create diagnostic items whose metadata explicitly measures the intended construct.
18.2.5.c Architecture / spatial planning: cover at least two meaningful difficulty bands.
18.2.5.d Architecture / spatial planning: map the competency to at least one learning-path node.
18.2.5.e Architecture / spatial planning: verify the competency can influence mastery without fabricating evidence.
18.2.5.f Architecture / spatial planning: verify the path generator respects prerequisite ordering.
18.2.5.g Architecture / spatial planning: verify the learner result contains a reason when this skill is prioritized.
18.2.5.h Architecture / spatial planning: verify historical responses remain auditable.
18.2.5.i Architecture / spatial planning: verify insufficient evidence is possible when coverage is inadequate.
18.2.5.j Architecture / spatial planning: verify the generic engine, not a duplicate engine, handles execution.
18.2.6 Architecture / history: define at least one atomic competency that can be observed independently.
18.2.6.a Architecture / history: map the competency to a prerequisite-aware skill node.
18.2.6.b Architecture / history: create diagnostic items whose metadata explicitly measures the intended construct.
18.2.6.c Architecture / history: cover at least two meaningful difficulty bands.
18.2.6.d Architecture / history: map the competency to at least one learning-path node.
18.2.6.e Architecture / history: verify the competency can influence mastery without fabricating evidence.
18.2.6.f Architecture / history: verify the path generator respects prerequisite ordering.
18.2.6.g Architecture / history: verify the learner result contains a reason when this skill is prioritized.
18.2.6.h Architecture / history: verify historical responses remain auditable.
18.2.6.i Architecture / history: verify insufficient evidence is possible when coverage is inadequate.
18.2.6.j Architecture / history: verify the generic engine, not a duplicate engine, handles execution.
18.2.DOMAIN: Architecture must not be marked operational until its six primary skill areas above are executable end-to-end.
18.2.DOMAIN: Architecture coverage must be calculated from actual question/skill/path records.
18.2.DOMAIN: Architecture must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.2.DOMAIN: Architecture must have a diagnostic version identifier.
18.2.DOMAIN: Architecture must have at least one end-to-end automated test.
18.3.1 Artificial Intelligence & Machine Learning / linear algebra: define at least one atomic competency that can be observed independently.
18.3.1.a Artificial Intelligence & Machine Learning / linear algebra: map the competency to a prerequisite-aware skill node.
18.3.1.b Artificial Intelligence & Machine Learning / linear algebra: create diagnostic items whose metadata explicitly measures the intended construct.
18.3.1.c Artificial Intelligence & Machine Learning / linear algebra: cover at least two meaningful difficulty bands.
18.3.1.d Artificial Intelligence & Machine Learning / linear algebra: map the competency to at least one learning-path node.
18.3.1.e Artificial Intelligence & Machine Learning / linear algebra: verify the competency can influence mastery without fabricating evidence.
18.3.1.f Artificial Intelligence & Machine Learning / linear algebra: verify the path generator respects prerequisite ordering.
18.3.1.g Artificial Intelligence & Machine Learning / linear algebra: verify the learner result contains a reason when this skill is prioritized.
18.3.1.h Artificial Intelligence & Machine Learning / linear algebra: verify historical responses remain auditable.
18.3.1.i Artificial Intelligence & Machine Learning / linear algebra: verify insufficient evidence is possible when coverage is inadequate.
18.3.1.j Artificial Intelligence & Machine Learning / linear algebra: verify the generic engine, not a duplicate engine, handles execution.
18.3.2 Artificial Intelligence & Machine Learning / probability: define at least one atomic competency that can be observed independently.
18.3.2.a Artificial Intelligence & Machine Learning / probability: map the competency to a prerequisite-aware skill node.
18.3.2.b Artificial Intelligence & Machine Learning / probability: create diagnostic items whose metadata explicitly measures the intended construct.
18.3.2.c Artificial Intelligence & Machine Learning / probability: cover at least two meaningful difficulty bands.
18.3.2.d Artificial Intelligence & Machine Learning / probability: map the competency to at least one learning-path node.
18.3.2.e Artificial Intelligence & Machine Learning / probability: verify the competency can influence mastery without fabricating evidence.
18.3.2.f Artificial Intelligence & Machine Learning / probability: verify the path generator respects prerequisite ordering.
18.3.2.g Artificial Intelligence & Machine Learning / probability: verify the learner result contains a reason when this skill is prioritized.
18.3.2.h Artificial Intelligence & Machine Learning / probability: verify historical responses remain auditable.
18.3.2.i Artificial Intelligence & Machine Learning / probability: verify insufficient evidence is possible when coverage is inadequate.
18.3.2.j Artificial Intelligence & Machine Learning / probability: verify the generic engine, not a duplicate engine, handles execution.
18.3.3 Artificial Intelligence & Machine Learning / supervised learning: define at least one atomic competency that can be observed independently.
18.3.3.a Artificial Intelligence & Machine Learning / supervised learning: map the competency to a prerequisite-aware skill node.
18.3.3.b Artificial Intelligence & Machine Learning / supervised learning: create diagnostic items whose metadata explicitly measures the intended construct.
18.3.3.c Artificial Intelligence & Machine Learning / supervised learning: cover at least two meaningful difficulty bands.
18.3.3.d Artificial Intelligence & Machine Learning / supervised learning: map the competency to at least one learning-path node.
18.3.3.e Artificial Intelligence & Machine Learning / supervised learning: verify the competency can influence mastery without fabricating evidence.
18.3.3.f Artificial Intelligence & Machine Learning / supervised learning: verify the path generator respects prerequisite ordering.
18.3.3.g Artificial Intelligence & Machine Learning / supervised learning: verify the learner result contains a reason when this skill is prioritized.
18.3.3.h Artificial Intelligence & Machine Learning / supervised learning: verify historical responses remain auditable.
18.3.3.i Artificial Intelligence & Machine Learning / supervised learning: verify insufficient evidence is possible when coverage is inadequate.
18.3.3.j Artificial Intelligence & Machine Learning / supervised learning: verify the generic engine, not a duplicate engine, handles execution.
18.3.4 Artificial Intelligence & Machine Learning / unsupervised learning: define at least one atomic competency that can be observed independently.
18.3.4.a Artificial Intelligence & Machine Learning / unsupervised learning: map the competency to a prerequisite-aware skill node.
18.3.4.b Artificial Intelligence & Machine Learning / unsupervised learning: create diagnostic items whose metadata explicitly measures the intended construct.
18.3.4.c Artificial Intelligence & Machine Learning / unsupervised learning: cover at least two meaningful difficulty bands.
18.3.4.d Artificial Intelligence & Machine Learning / unsupervised learning: map the competency to at least one learning-path node.
18.3.4.e Artificial Intelligence & Machine Learning / unsupervised learning: verify the competency can influence mastery without fabricating evidence.
18.3.4.f Artificial Intelligence & Machine Learning / unsupervised learning: verify the path generator respects prerequisite ordering.
18.3.4.g Artificial Intelligence & Machine Learning / unsupervised learning: verify the learner result contains a reason when this skill is prioritized.
18.3.4.h Artificial Intelligence & Machine Learning / unsupervised learning: verify historical responses remain auditable.
18.3.4.i Artificial Intelligence & Machine Learning / unsupervised learning: verify insufficient evidence is possible when coverage is inadequate.
18.3.4.j Artificial Intelligence & Machine Learning / unsupervised learning: verify the generic engine, not a duplicate engine, handles execution.
18.3.5 Artificial Intelligence & Machine Learning / optimization: define at least one atomic competency that can be observed independently.
18.3.5.a Artificial Intelligence & Machine Learning / optimization: map the competency to a prerequisite-aware skill node.
18.3.5.b Artificial Intelligence & Machine Learning / optimization: create diagnostic items whose metadata explicitly measures the intended construct.
18.3.5.c Artificial Intelligence & Machine Learning / optimization: cover at least two meaningful difficulty bands.
18.3.5.d Artificial Intelligence & Machine Learning / optimization: map the competency to at least one learning-path node.
18.3.5.e Artificial Intelligence & Machine Learning / optimization: verify the competency can influence mastery without fabricating evidence.
18.3.5.f Artificial Intelligence & Machine Learning / optimization: verify the path generator respects prerequisite ordering.
18.3.5.g Artificial Intelligence & Machine Learning / optimization: verify the learner result contains a reason when this skill is prioritized.
18.3.5.h Artificial Intelligence & Machine Learning / optimization: verify historical responses remain auditable.
18.3.5.i Artificial Intelligence & Machine Learning / optimization: verify insufficient evidence is possible when coverage is inadequate.
18.3.5.j Artificial Intelligence & Machine Learning / optimization: verify the generic engine, not a duplicate engine, handles execution.
18.3.6 Artificial Intelligence & Machine Learning / model evaluation: define at least one atomic competency that can be observed independently.
18.3.6.a Artificial Intelligence & Machine Learning / model evaluation: map the competency to a prerequisite-aware skill node.
18.3.6.b Artificial Intelligence & Machine Learning / model evaluation: create diagnostic items whose metadata explicitly measures the intended construct.
18.3.6.c Artificial Intelligence & Machine Learning / model evaluation: cover at least two meaningful difficulty bands.
18.3.6.d Artificial Intelligence & Machine Learning / model evaluation: map the competency to at least one learning-path node.
18.3.6.e Artificial Intelligence & Machine Learning / model evaluation: verify the competency can influence mastery without fabricating evidence.
18.3.6.f Artificial Intelligence & Machine Learning / model evaluation: verify the path generator respects prerequisite ordering.
18.3.6.g Artificial Intelligence & Machine Learning / model evaluation: verify the learner result contains a reason when this skill is prioritized.
18.3.6.h Artificial Intelligence & Machine Learning / model evaluation: verify historical responses remain auditable.
18.3.6.i Artificial Intelligence & Machine Learning / model evaluation: verify insufficient evidence is possible when coverage is inadequate.
18.3.6.j Artificial Intelligence & Machine Learning / model evaluation: verify the generic engine, not a duplicate engine, handles execution.
18.3.DOMAIN: Artificial Intelligence & Machine Learning must not be marked operational until its six primary skill areas above are executable end-to-end.
18.3.DOMAIN: Artificial Intelligence & Machine Learning coverage must be calculated from actual question/skill/path records.
18.3.DOMAIN: Artificial Intelligence & Machine Learning must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.3.DOMAIN: Artificial Intelligence & Machine Learning must have a diagnostic version identifier.
18.3.DOMAIN: Artificial Intelligence & Machine Learning must have at least one end-to-end automated test.
18.4.1 Astronomy & Space Science / celestial mechanics: define at least one atomic competency that can be observed independently.
18.4.1.a Astronomy & Space Science / celestial mechanics: map the competency to a prerequisite-aware skill node.
18.4.1.b Astronomy & Space Science / celestial mechanics: create diagnostic items whose metadata explicitly measures the intended construct.
18.4.1.c Astronomy & Space Science / celestial mechanics: cover at least two meaningful difficulty bands.
18.4.1.d Astronomy & Space Science / celestial mechanics: map the competency to at least one learning-path node.
18.4.1.e Astronomy & Space Science / celestial mechanics: verify the competency can influence mastery without fabricating evidence.
18.4.1.f Astronomy & Space Science / celestial mechanics: verify the path generator respects prerequisite ordering.
18.4.1.g Astronomy & Space Science / celestial mechanics: verify the learner result contains a reason when this skill is prioritized.
18.4.1.h Astronomy & Space Science / celestial mechanics: verify historical responses remain auditable.
18.4.1.i Astronomy & Space Science / celestial mechanics: verify insufficient evidence is possible when coverage is inadequate.
18.4.1.j Astronomy & Space Science / celestial mechanics: verify the generic engine, not a duplicate engine, handles execution.
18.4.2 Astronomy & Space Science / stellar physics: define at least one atomic competency that can be observed independently.
18.4.2.a Astronomy & Space Science / stellar physics: map the competency to a prerequisite-aware skill node.
18.4.2.b Astronomy & Space Science / stellar physics: create diagnostic items whose metadata explicitly measures the intended construct.
18.4.2.c Astronomy & Space Science / stellar physics: cover at least two meaningful difficulty bands.
18.4.2.d Astronomy & Space Science / stellar physics: map the competency to at least one learning-path node.
18.4.2.e Astronomy & Space Science / stellar physics: verify the competency can influence mastery without fabricating evidence.
18.4.2.f Astronomy & Space Science / stellar physics: verify the path generator respects prerequisite ordering.
18.4.2.g Astronomy & Space Science / stellar physics: verify the learner result contains a reason when this skill is prioritized.
18.4.2.h Astronomy & Space Science / stellar physics: verify historical responses remain auditable.
18.4.2.i Astronomy & Space Science / stellar physics: verify insufficient evidence is possible when coverage is inadequate.
18.4.2.j Astronomy & Space Science / stellar physics: verify the generic engine, not a duplicate engine, handles execution.
18.4.3 Astronomy & Space Science / planetary science: define at least one atomic competency that can be observed independently.
18.4.3.a Astronomy & Space Science / planetary science: map the competency to a prerequisite-aware skill node.
18.4.3.b Astronomy & Space Science / planetary science: create diagnostic items whose metadata explicitly measures the intended construct.
18.4.3.c Astronomy & Space Science / planetary science: cover at least two meaningful difficulty bands.
18.4.3.d Astronomy & Space Science / planetary science: map the competency to at least one learning-path node.
18.4.3.e Astronomy & Space Science / planetary science: verify the competency can influence mastery without fabricating evidence.
18.4.3.f Astronomy & Space Science / planetary science: verify the path generator respects prerequisite ordering.
18.4.3.g Astronomy & Space Science / planetary science: verify the learner result contains a reason when this skill is prioritized.
18.4.3.h Astronomy & Space Science / planetary science: verify historical responses remain auditable.
18.4.3.i Astronomy & Space Science / planetary science: verify insufficient evidence is possible when coverage is inadequate.
18.4.3.j Astronomy & Space Science / planetary science: verify the generic engine, not a duplicate engine, handles execution.
18.4.4 Astronomy & Space Science / observation: define at least one atomic competency that can be observed independently.
18.4.4.a Astronomy & Space Science / observation: map the competency to a prerequisite-aware skill node.
18.4.4.b Astronomy & Space Science / observation: create diagnostic items whose metadata explicitly measures the intended construct.
18.4.4.c Astronomy & Space Science / observation: cover at least two meaningful difficulty bands.
18.4.4.d Astronomy & Space Science / observation: map the competency to at least one learning-path node.
18.4.4.e Astronomy & Space Science / observation: verify the competency can influence mastery without fabricating evidence.
18.4.4.f Astronomy & Space Science / observation: verify the path generator respects prerequisite ordering.
18.4.4.g Astronomy & Space Science / observation: verify the learner result contains a reason when this skill is prioritized.
18.4.4.h Astronomy & Space Science / observation: verify historical responses remain auditable.
18.4.4.i Astronomy & Space Science / observation: verify insufficient evidence is possible when coverage is inadequate.
18.4.4.j Astronomy & Space Science / observation: verify the generic engine, not a duplicate engine, handles execution.
18.4.5 Astronomy & Space Science / cosmology: define at least one atomic competency that can be observed independently.
18.4.5.a Astronomy & Space Science / cosmology: map the competency to a prerequisite-aware skill node.
18.4.5.b Astronomy & Space Science / cosmology: create diagnostic items whose metadata explicitly measures the intended construct.
18.4.5.c Astronomy & Space Science / cosmology: cover at least two meaningful difficulty bands.
18.4.5.d Astronomy & Space Science / cosmology: map the competency to at least one learning-path node.
18.4.5.e Astronomy & Space Science / cosmology: verify the competency can influence mastery without fabricating evidence.
18.4.5.f Astronomy & Space Science / cosmology: verify the path generator respects prerequisite ordering.
18.4.5.g Astronomy & Space Science / cosmology: verify the learner result contains a reason when this skill is prioritized.
18.4.5.h Astronomy & Space Science / cosmology: verify historical responses remain auditable.
18.4.5.i Astronomy & Space Science / cosmology: verify insufficient evidence is possible when coverage is inadequate.
18.4.5.j Astronomy & Space Science / cosmology: verify the generic engine, not a duplicate engine, handles execution.
18.4.6 Astronomy & Space Science / space systems: define at least one atomic competency that can be observed independently.
18.4.6.a Astronomy & Space Science / space systems: map the competency to a prerequisite-aware skill node.
18.4.6.b Astronomy & Space Science / space systems: create diagnostic items whose metadata explicitly measures the intended construct.
18.4.6.c Astronomy & Space Science / space systems: cover at least two meaningful difficulty bands.
18.4.6.d Astronomy & Space Science / space systems: map the competency to at least one learning-path node.
18.4.6.e Astronomy & Space Science / space systems: verify the competency can influence mastery without fabricating evidence.
18.4.6.f Astronomy & Space Science / space systems: verify the path generator respects prerequisite ordering.
18.4.6.g Astronomy & Space Science / space systems: verify the learner result contains a reason when this skill is prioritized.
18.4.6.h Astronomy & Space Science / space systems: verify historical responses remain auditable.
18.4.6.i Astronomy & Space Science / space systems: verify insufficient evidence is possible when coverage is inadequate.
18.4.6.j Astronomy & Space Science / space systems: verify the generic engine, not a duplicate engine, handles execution.
18.4.DOMAIN: Astronomy & Space Science must not be marked operational until its six primary skill areas above are executable end-to-end.
18.4.DOMAIN: Astronomy & Space Science coverage must be calculated from actual question/skill/path records.
18.4.DOMAIN: Astronomy & Space Science must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.4.DOMAIN: Astronomy & Space Science must have a diagnostic version identifier.
18.4.DOMAIN: Astronomy & Space Science must have at least one end-to-end automated test.
18.5.1 Biology / cell biology: define at least one atomic competency that can be observed independently.
18.5.1.a Biology / cell biology: map the competency to a prerequisite-aware skill node.
18.5.1.b Biology / cell biology: create diagnostic items whose metadata explicitly measures the intended construct.
18.5.1.c Biology / cell biology: cover at least two meaningful difficulty bands.
18.5.1.d Biology / cell biology: map the competency to at least one learning-path node.
18.5.1.e Biology / cell biology: verify the competency can influence mastery without fabricating evidence.
18.5.1.f Biology / cell biology: verify the path generator respects prerequisite ordering.
18.5.1.g Biology / cell biology: verify the learner result contains a reason when this skill is prioritized.
18.5.1.h Biology / cell biology: verify historical responses remain auditable.
18.5.1.i Biology / cell biology: verify insufficient evidence is possible when coverage is inadequate.
18.5.1.j Biology / cell biology: verify the generic engine, not a duplicate engine, handles execution.
18.5.2 Biology / genetics: define at least one atomic competency that can be observed independently.
18.5.2.a Biology / genetics: map the competency to a prerequisite-aware skill node.
18.5.2.b Biology / genetics: create diagnostic items whose metadata explicitly measures the intended construct.
18.5.2.c Biology / genetics: cover at least two meaningful difficulty bands.
18.5.2.d Biology / genetics: map the competency to at least one learning-path node.
18.5.2.e Biology / genetics: verify the competency can influence mastery without fabricating evidence.
18.5.2.f Biology / genetics: verify the path generator respects prerequisite ordering.
18.5.2.g Biology / genetics: verify the learner result contains a reason when this skill is prioritized.
18.5.2.h Biology / genetics: verify historical responses remain auditable.
18.5.2.i Biology / genetics: verify insufficient evidence is possible when coverage is inadequate.
18.5.2.j Biology / genetics: verify the generic engine, not a duplicate engine, handles execution.
18.5.3 Biology / evolution: define at least one atomic competency that can be observed independently.
18.5.3.a Biology / evolution: map the competency to a prerequisite-aware skill node.
18.5.3.b Biology / evolution: create diagnostic items whose metadata explicitly measures the intended construct.
18.5.3.c Biology / evolution: cover at least two meaningful difficulty bands.
18.5.3.d Biology / evolution: map the competency to at least one learning-path node.
18.5.3.e Biology / evolution: verify the competency can influence mastery without fabricating evidence.
18.5.3.f Biology / evolution: verify the path generator respects prerequisite ordering.
18.5.3.g Biology / evolution: verify the learner result contains a reason when this skill is prioritized.
18.5.3.h Biology / evolution: verify historical responses remain auditable.
18.5.3.i Biology / evolution: verify insufficient evidence is possible when coverage is inadequate.
18.5.3.j Biology / evolution: verify the generic engine, not a duplicate engine, handles execution.
18.5.4 Biology / physiology: define at least one atomic competency that can be observed independently.
18.5.4.a Biology / physiology: map the competency to a prerequisite-aware skill node.
18.5.4.b Biology / physiology: create diagnostic items whose metadata explicitly measures the intended construct.
18.5.4.c Biology / physiology: cover at least two meaningful difficulty bands.
18.5.4.d Biology / physiology: map the competency to at least one learning-path node.
18.5.4.e Biology / physiology: verify the competency can influence mastery without fabricating evidence.
18.5.4.f Biology / physiology: verify the path generator respects prerequisite ordering.
18.5.4.g Biology / physiology: verify the learner result contains a reason when this skill is prioritized.
18.5.4.h Biology / physiology: verify historical responses remain auditable.
18.5.4.i Biology / physiology: verify insufficient evidence is possible when coverage is inadequate.
18.5.4.j Biology / physiology: verify the generic engine, not a duplicate engine, handles execution.
18.5.5 Biology / ecology: define at least one atomic competency that can be observed independently.
18.5.5.a Biology / ecology: map the competency to a prerequisite-aware skill node.
18.5.5.b Biology / ecology: create diagnostic items whose metadata explicitly measures the intended construct.
18.5.5.c Biology / ecology: cover at least two meaningful difficulty bands.
18.5.5.d Biology / ecology: map the competency to at least one learning-path node.
18.5.5.e Biology / ecology: verify the competency can influence mastery without fabricating evidence.
18.5.5.f Biology / ecology: verify the path generator respects prerequisite ordering.
18.5.5.g Biology / ecology: verify the learner result contains a reason when this skill is prioritized.
18.5.5.h Biology / ecology: verify historical responses remain auditable.
18.5.5.i Biology / ecology: verify insufficient evidence is possible when coverage is inadequate.
18.5.5.j Biology / ecology: verify the generic engine, not a duplicate engine, handles execution.
18.5.6 Biology / molecular biology: define at least one atomic competency that can be observed independently.
18.5.6.a Biology / molecular biology: map the competency to a prerequisite-aware skill node.
18.5.6.b Biology / molecular biology: create diagnostic items whose metadata explicitly measures the intended construct.
18.5.6.c Biology / molecular biology: cover at least two meaningful difficulty bands.
18.5.6.d Biology / molecular biology: map the competency to at least one learning-path node.
18.5.6.e Biology / molecular biology: verify the competency can influence mastery without fabricating evidence.
18.5.6.f Biology / molecular biology: verify the path generator respects prerequisite ordering.
18.5.6.g Biology / molecular biology: verify the learner result contains a reason when this skill is prioritized.
18.5.6.h Biology / molecular biology: verify historical responses remain auditable.
18.5.6.i Biology / molecular biology: verify insufficient evidence is possible when coverage is inadequate.
18.5.6.j Biology / molecular biology: verify the generic engine, not a duplicate engine, handles execution.
18.5.DOMAIN: Biology must not be marked operational until its six primary skill areas above are executable end-to-end.
18.5.DOMAIN: Biology coverage must be calculated from actual question/skill/path records.
18.5.DOMAIN: Biology must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.5.DOMAIN: Biology must have a diagnostic version identifier.
18.5.DOMAIN: Biology must have at least one end-to-end automated test.
18.6.1 Business & Entrepreneurship / business models: define at least one atomic competency that can be observed independently.
18.6.1.a Business & Entrepreneurship / business models: map the competency to a prerequisite-aware skill node.
18.6.1.b Business & Entrepreneurship / business models: create diagnostic items whose metadata explicitly measures the intended construct.
18.6.1.c Business & Entrepreneurship / business models: cover at least two meaningful difficulty bands.
18.6.1.d Business & Entrepreneurship / business models: map the competency to at least one learning-path node.
18.6.1.e Business & Entrepreneurship / business models: verify the competency can influence mastery without fabricating evidence.
18.6.1.f Business & Entrepreneurship / business models: verify the path generator respects prerequisite ordering.
18.6.1.g Business & Entrepreneurship / business models: verify the learner result contains a reason when this skill is prioritized.
18.6.1.h Business & Entrepreneurship / business models: verify historical responses remain auditable.
18.6.1.i Business & Entrepreneurship / business models: verify insufficient evidence is possible when coverage is inadequate.
18.6.1.j Business & Entrepreneurship / business models: verify the generic engine, not a duplicate engine, handles execution.
18.6.2 Business & Entrepreneurship / operations: define at least one atomic competency that can be observed independently.
18.6.2.a Business & Entrepreneurship / operations: map the competency to a prerequisite-aware skill node.
18.6.2.b Business & Entrepreneurship / operations: create diagnostic items whose metadata explicitly measures the intended construct.
18.6.2.c Business & Entrepreneurship / operations: cover at least two meaningful difficulty bands.
18.6.2.d Business & Entrepreneurship / operations: map the competency to at least one learning-path node.
18.6.2.e Business & Entrepreneurship / operations: verify the competency can influence mastery without fabricating evidence.
18.6.2.f Business & Entrepreneurship / operations: verify the path generator respects prerequisite ordering.
18.6.2.g Business & Entrepreneurship / operations: verify the learner result contains a reason when this skill is prioritized.
18.6.2.h Business & Entrepreneurship / operations: verify historical responses remain auditable.
18.6.2.i Business & Entrepreneurship / operations: verify insufficient evidence is possible when coverage is inadequate.
18.6.2.j Business & Entrepreneurship / operations: verify the generic engine, not a duplicate engine, handles execution.
18.6.3 Business & Entrepreneurship / strategy: define at least one atomic competency that can be observed independently.
18.6.3.a Business & Entrepreneurship / strategy: map the competency to a prerequisite-aware skill node.
18.6.3.b Business & Entrepreneurship / strategy: create diagnostic items whose metadata explicitly measures the intended construct.
18.6.3.c Business & Entrepreneurship / strategy: cover at least two meaningful difficulty bands.
18.6.3.d Business & Entrepreneurship / strategy: map the competency to at least one learning-path node.
18.6.3.e Business & Entrepreneurship / strategy: verify the competency can influence mastery without fabricating evidence.
18.6.3.f Business & Entrepreneurship / strategy: verify the path generator respects prerequisite ordering.
18.6.3.g Business & Entrepreneurship / strategy: verify the learner result contains a reason when this skill is prioritized.
18.6.3.h Business & Entrepreneurship / strategy: verify historical responses remain auditable.
18.6.3.i Business & Entrepreneurship / strategy: verify insufficient evidence is possible when coverage is inadequate.
18.6.3.j Business & Entrepreneurship / strategy: verify the generic engine, not a duplicate engine, handles execution.
18.6.4 Business & Entrepreneurship / entrepreneurship: define at least one atomic competency that can be observed independently.
18.6.4.a Business & Entrepreneurship / entrepreneurship: map the competency to a prerequisite-aware skill node.
18.6.4.b Business & Entrepreneurship / entrepreneurship: create diagnostic items whose metadata explicitly measures the intended construct.
18.6.4.c Business & Entrepreneurship / entrepreneurship: cover at least two meaningful difficulty bands.
18.6.4.d Business & Entrepreneurship / entrepreneurship: map the competency to at least one learning-path node.
18.6.4.e Business & Entrepreneurship / entrepreneurship: verify the competency can influence mastery without fabricating evidence.
18.6.4.f Business & Entrepreneurship / entrepreneurship: verify the path generator respects prerequisite ordering.
18.6.4.g Business & Entrepreneurship / entrepreneurship: verify the learner result contains a reason when this skill is prioritized.
18.6.4.h Business & Entrepreneurship / entrepreneurship: verify historical responses remain auditable.
18.6.4.i Business & Entrepreneurship / entrepreneurship: verify insufficient evidence is possible when coverage is inadequate.
18.6.4.j Business & Entrepreneurship / entrepreneurship: verify the generic engine, not a duplicate engine, handles execution.
18.6.5 Business & Entrepreneurship / management: define at least one atomic competency that can be observed independently.
18.6.5.a Business & Entrepreneurship / management: map the competency to a prerequisite-aware skill node.
18.6.5.b Business & Entrepreneurship / management: create diagnostic items whose metadata explicitly measures the intended construct.
18.6.5.c Business & Entrepreneurship / management: cover at least two meaningful difficulty bands.
18.6.5.d Business & Entrepreneurship / management: map the competency to at least one learning-path node.
18.6.5.e Business & Entrepreneurship / management: verify the competency can influence mastery without fabricating evidence.
18.6.5.f Business & Entrepreneurship / management: verify the path generator respects prerequisite ordering.
18.6.5.g Business & Entrepreneurship / management: verify the learner result contains a reason when this skill is prioritized.
18.6.5.h Business & Entrepreneurship / management: verify historical responses remain auditable.
18.6.5.i Business & Entrepreneurship / management: verify insufficient evidence is possible when coverage is inadequate.
18.6.5.j Business & Entrepreneurship / management: verify the generic engine, not a duplicate engine, handles execution.
18.6.6 Business & Entrepreneurship / decision analysis: define at least one atomic competency that can be observed independently.
18.6.6.a Business & Entrepreneurship / decision analysis: map the competency to a prerequisite-aware skill node.
18.6.6.b Business & Entrepreneurship / decision analysis: create diagnostic items whose metadata explicitly measures the intended construct.
18.6.6.c Business & Entrepreneurship / decision analysis: cover at least two meaningful difficulty bands.
18.6.6.d Business & Entrepreneurship / decision analysis: map the competency to at least one learning-path node.
18.6.6.e Business & Entrepreneurship / decision analysis: verify the competency can influence mastery without fabricating evidence.
18.6.6.f Business & Entrepreneurship / decision analysis: verify the path generator respects prerequisite ordering.
18.6.6.g Business & Entrepreneurship / decision analysis: verify the learner result contains a reason when this skill is prioritized.
18.6.6.h Business & Entrepreneurship / decision analysis: verify historical responses remain auditable.
18.6.6.i Business & Entrepreneurship / decision analysis: verify insufficient evidence is possible when coverage is inadequate.
18.6.6.j Business & Entrepreneurship / decision analysis: verify the generic engine, not a duplicate engine, handles execution.
18.6.DOMAIN: Business & Entrepreneurship must not be marked operational until its six primary skill areas above are executable end-to-end.
18.6.DOMAIN: Business & Entrepreneurship coverage must be calculated from actual question/skill/path records.
18.6.DOMAIN: Business & Entrepreneurship must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.6.DOMAIN: Business & Entrepreneurship must have a diagnostic version identifier.
18.6.DOMAIN: Business & Entrepreneurship must have at least one end-to-end automated test.
18.7.1 Chemistry / atomic structure: define at least one atomic competency that can be observed independently.
18.7.1.a Chemistry / atomic structure: map the competency to a prerequisite-aware skill node.
18.7.1.b Chemistry / atomic structure: create diagnostic items whose metadata explicitly measures the intended construct.
18.7.1.c Chemistry / atomic structure: cover at least two meaningful difficulty bands.
18.7.1.d Chemistry / atomic structure: map the competency to at least one learning-path node.
18.7.1.e Chemistry / atomic structure: verify the competency can influence mastery without fabricating evidence.
18.7.1.f Chemistry / atomic structure: verify the path generator respects prerequisite ordering.
18.7.1.g Chemistry / atomic structure: verify the learner result contains a reason when this skill is prioritized.
18.7.1.h Chemistry / atomic structure: verify historical responses remain auditable.
18.7.1.i Chemistry / atomic structure: verify insufficient evidence is possible when coverage is inadequate.
18.7.1.j Chemistry / atomic structure: verify the generic engine, not a duplicate engine, handles execution.
18.7.2 Chemistry / bonding: define at least one atomic competency that can be observed independently.
18.7.2.a Chemistry / bonding: map the competency to a prerequisite-aware skill node.
18.7.2.b Chemistry / bonding: create diagnostic items whose metadata explicitly measures the intended construct.
18.7.2.c Chemistry / bonding: cover at least two meaningful difficulty bands.
18.7.2.d Chemistry / bonding: map the competency to at least one learning-path node.
18.7.2.e Chemistry / bonding: verify the competency can influence mastery without fabricating evidence.
18.7.2.f Chemistry / bonding: verify the path generator respects prerequisite ordering.
18.7.2.g Chemistry / bonding: verify the learner result contains a reason when this skill is prioritized.
18.7.2.h Chemistry / bonding: verify historical responses remain auditable.
18.7.2.i Chemistry / bonding: verify insufficient evidence is possible when coverage is inadequate.
18.7.2.j Chemistry / bonding: verify the generic engine, not a duplicate engine, handles execution.
18.7.3 Chemistry / stoichiometry: define at least one atomic competency that can be observed independently.
18.7.3.a Chemistry / stoichiometry: map the competency to a prerequisite-aware skill node.
18.7.3.b Chemistry / stoichiometry: create diagnostic items whose metadata explicitly measures the intended construct.
18.7.3.c Chemistry / stoichiometry: cover at least two meaningful difficulty bands.
18.7.3.d Chemistry / stoichiometry: map the competency to at least one learning-path node.
18.7.3.e Chemistry / stoichiometry: verify the competency can influence mastery without fabricating evidence.
18.7.3.f Chemistry / stoichiometry: verify the path generator respects prerequisite ordering.
18.7.3.g Chemistry / stoichiometry: verify the learner result contains a reason when this skill is prioritized.
18.7.3.h Chemistry / stoichiometry: verify historical responses remain auditable.
18.7.3.i Chemistry / stoichiometry: verify insufficient evidence is possible when coverage is inadequate.
18.7.3.j Chemistry / stoichiometry: verify the generic engine, not a duplicate engine, handles execution.
18.7.4 Chemistry / thermochemistry: define at least one atomic competency that can be observed independently.
18.7.4.a Chemistry / thermochemistry: map the competency to a prerequisite-aware skill node.
18.7.4.b Chemistry / thermochemistry: create diagnostic items whose metadata explicitly measures the intended construct.
18.7.4.c Chemistry / thermochemistry: cover at least two meaningful difficulty bands.
18.7.4.d Chemistry / thermochemistry: map the competency to at least one learning-path node.
18.7.4.e Chemistry / thermochemistry: verify the competency can influence mastery without fabricating evidence.
18.7.4.f Chemistry / thermochemistry: verify the path generator respects prerequisite ordering.
18.7.4.g Chemistry / thermochemistry: verify the learner result contains a reason when this skill is prioritized.
18.7.4.h Chemistry / thermochemistry: verify historical responses remain auditable.
18.7.4.i Chemistry / thermochemistry: verify insufficient evidence is possible when coverage is inadequate.
18.7.4.j Chemistry / thermochemistry: verify the generic engine, not a duplicate engine, handles execution.
18.7.5 Chemistry / kinetics: define at least one atomic competency that can be observed independently.
18.7.5.a Chemistry / kinetics: map the competency to a prerequisite-aware skill node.
18.7.5.b Chemistry / kinetics: create diagnostic items whose metadata explicitly measures the intended construct.
18.7.5.c Chemistry / kinetics: cover at least two meaningful difficulty bands.
18.7.5.d Chemistry / kinetics: map the competency to at least one learning-path node.
18.7.5.e Chemistry / kinetics: verify the competency can influence mastery without fabricating evidence.
18.7.5.f Chemistry / kinetics: verify the path generator respects prerequisite ordering.
18.7.5.g Chemistry / kinetics: verify the learner result contains a reason when this skill is prioritized.
18.7.5.h Chemistry / kinetics: verify historical responses remain auditable.
18.7.5.i Chemistry / kinetics: verify insufficient evidence is possible when coverage is inadequate.
18.7.5.j Chemistry / kinetics: verify the generic engine, not a duplicate engine, handles execution.
18.7.6 Chemistry / equilibrium: define at least one atomic competency that can be observed independently.
18.7.6.a Chemistry / equilibrium: map the competency to a prerequisite-aware skill node.
18.7.6.b Chemistry / equilibrium: create diagnostic items whose metadata explicitly measures the intended construct.
18.7.6.c Chemistry / equilibrium: cover at least two meaningful difficulty bands.
18.7.6.d Chemistry / equilibrium: map the competency to at least one learning-path node.
18.7.6.e Chemistry / equilibrium: verify the competency can influence mastery without fabricating evidence.
18.7.6.f Chemistry / equilibrium: verify the path generator respects prerequisite ordering.
18.7.6.g Chemistry / equilibrium: verify the learner result contains a reason when this skill is prioritized.
18.7.6.h Chemistry / equilibrium: verify historical responses remain auditable.
18.7.6.i Chemistry / equilibrium: verify insufficient evidence is possible when coverage is inadequate.
18.7.6.j Chemistry / equilibrium: verify the generic engine, not a duplicate engine, handles execution.
18.7.DOMAIN: Chemistry must not be marked operational until its six primary skill areas above are executable end-to-end.
18.7.DOMAIN: Chemistry coverage must be calculated from actual question/skill/path records.
18.7.DOMAIN: Chemistry must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.7.DOMAIN: Chemistry must have a diagnostic version identifier.
18.7.DOMAIN: Chemistry must have at least one end-to-end automated test.
18.8.1 Civil Engineering / statics: define at least one atomic competency that can be observed independently.
18.8.1.a Civil Engineering / statics: map the competency to a prerequisite-aware skill node.
18.8.1.b Civil Engineering / statics: create diagnostic items whose metadata explicitly measures the intended construct.
18.8.1.c Civil Engineering / statics: cover at least two meaningful difficulty bands.
18.8.1.d Civil Engineering / statics: map the competency to at least one learning-path node.
18.8.1.e Civil Engineering / statics: verify the competency can influence mastery without fabricating evidence.
18.8.1.f Civil Engineering / statics: verify the path generator respects prerequisite ordering.
18.8.1.g Civil Engineering / statics: verify the learner result contains a reason when this skill is prioritized.
18.8.1.h Civil Engineering / statics: verify historical responses remain auditable.
18.8.1.i Civil Engineering / statics: verify insufficient evidence is possible when coverage is inadequate.
18.8.1.j Civil Engineering / statics: verify the generic engine, not a duplicate engine, handles execution.
18.8.2 Civil Engineering / materials: define at least one atomic competency that can be observed independently.
18.8.2.a Civil Engineering / materials: map the competency to a prerequisite-aware skill node.
18.8.2.b Civil Engineering / materials: create diagnostic items whose metadata explicitly measures the intended construct.
18.8.2.c Civil Engineering / materials: cover at least two meaningful difficulty bands.
18.8.2.d Civil Engineering / materials: map the competency to at least one learning-path node.
18.8.2.e Civil Engineering / materials: verify the competency can influence mastery without fabricating evidence.
18.8.2.f Civil Engineering / materials: verify the path generator respects prerequisite ordering.
18.8.2.g Civil Engineering / materials: verify the learner result contains a reason when this skill is prioritized.
18.8.2.h Civil Engineering / materials: verify historical responses remain auditable.
18.8.2.i Civil Engineering / materials: verify insufficient evidence is possible when coverage is inadequate.
18.8.2.j Civil Engineering / materials: verify the generic engine, not a duplicate engine, handles execution.
18.8.3 Civil Engineering / structures: define at least one atomic competency that can be observed independently.
18.8.3.a Civil Engineering / structures: map the competency to a prerequisite-aware skill node.
18.8.3.b Civil Engineering / structures: create diagnostic items whose metadata explicitly measures the intended construct.
18.8.3.c Civil Engineering / structures: cover at least two meaningful difficulty bands.
18.8.3.d Civil Engineering / structures: map the competency to at least one learning-path node.
18.8.3.e Civil Engineering / structures: verify the competency can influence mastery without fabricating evidence.
18.8.3.f Civil Engineering / structures: verify the path generator respects prerequisite ordering.
18.8.3.g Civil Engineering / structures: verify the learner result contains a reason when this skill is prioritized.
18.8.3.h Civil Engineering / structures: verify historical responses remain auditable.
18.8.3.i Civil Engineering / structures: verify insufficient evidence is possible when coverage is inadequate.
18.8.3.j Civil Engineering / structures: verify the generic engine, not a duplicate engine, handles execution.
18.8.4 Civil Engineering / geotechnics: define at least one atomic competency that can be observed independently.
18.8.4.a Civil Engineering / geotechnics: map the competency to a prerequisite-aware skill node.
18.8.4.b Civil Engineering / geotechnics: create diagnostic items whose metadata explicitly measures the intended construct.
18.8.4.c Civil Engineering / geotechnics: cover at least two meaningful difficulty bands.
18.8.4.d Civil Engineering / geotechnics: map the competency to at least one learning-path node.
18.8.4.e Civil Engineering / geotechnics: verify the competency can influence mastery without fabricating evidence.
18.8.4.f Civil Engineering / geotechnics: verify the path generator respects prerequisite ordering.
18.8.4.g Civil Engineering / geotechnics: verify the learner result contains a reason when this skill is prioritized.
18.8.4.h Civil Engineering / geotechnics: verify historical responses remain auditable.
18.8.4.i Civil Engineering / geotechnics: verify insufficient evidence is possible when coverage is inadequate.
18.8.4.j Civil Engineering / geotechnics: verify the generic engine, not a duplicate engine, handles execution.
18.8.5 Civil Engineering / hydraulics: define at least one atomic competency that can be observed independently.
18.8.5.a Civil Engineering / hydraulics: map the competency to a prerequisite-aware skill node.
18.8.5.b Civil Engineering / hydraulics: create diagnostic items whose metadata explicitly measures the intended construct.
18.8.5.c Civil Engineering / hydraulics: cover at least two meaningful difficulty bands.
18.8.5.d Civil Engineering / hydraulics: map the competency to at least one learning-path node.
18.8.5.e Civil Engineering / hydraulics: verify the competency can influence mastery without fabricating evidence.
18.8.5.f Civil Engineering / hydraulics: verify the path generator respects prerequisite ordering.
18.8.5.g Civil Engineering / hydraulics: verify the learner result contains a reason when this skill is prioritized.
18.8.5.h Civil Engineering / hydraulics: verify historical responses remain auditable.
18.8.5.i Civil Engineering / hydraulics: verify insufficient evidence is possible when coverage is inadequate.
18.8.5.j Civil Engineering / hydraulics: verify the generic engine, not a duplicate engine, handles execution.
18.8.6 Civil Engineering / construction: define at least one atomic competency that can be observed independently.
18.8.6.a Civil Engineering / construction: map the competency to a prerequisite-aware skill node.
18.8.6.b Civil Engineering / construction: create diagnostic items whose metadata explicitly measures the intended construct.
18.8.6.c Civil Engineering / construction: cover at least two meaningful difficulty bands.
18.8.6.d Civil Engineering / construction: map the competency to at least one learning-path node.
18.8.6.e Civil Engineering / construction: verify the competency can influence mastery without fabricating evidence.
18.8.6.f Civil Engineering / construction: verify the path generator respects prerequisite ordering.
18.8.6.g Civil Engineering / construction: verify the learner result contains a reason when this skill is prioritized.
18.8.6.h Civil Engineering / construction: verify historical responses remain auditable.
18.8.6.i Civil Engineering / construction: verify insufficient evidence is possible when coverage is inadequate.
18.8.6.j Civil Engineering / construction: verify the generic engine, not a duplicate engine, handles execution.
18.8.DOMAIN: Civil Engineering must not be marked operational until its six primary skill areas above are executable end-to-end.
18.8.DOMAIN: Civil Engineering coverage must be calculated from actual question/skill/path records.
18.8.DOMAIN: Civil Engineering must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.8.DOMAIN: Civil Engineering must have a diagnostic version identifier.
18.8.DOMAIN: Civil Engineering must have at least one end-to-end automated test.
18.9.1 Computer Science / algorithms: define at least one atomic competency that can be observed independently.
18.9.1.a Computer Science / algorithms: map the competency to a prerequisite-aware skill node.
18.9.1.b Computer Science / algorithms: create diagnostic items whose metadata explicitly measures the intended construct.
18.9.1.c Computer Science / algorithms: cover at least two meaningful difficulty bands.
18.9.1.d Computer Science / algorithms: map the competency to at least one learning-path node.
18.9.1.e Computer Science / algorithms: verify the competency can influence mastery without fabricating evidence.
18.9.1.f Computer Science / algorithms: verify the path generator respects prerequisite ordering.
18.9.1.g Computer Science / algorithms: verify the learner result contains a reason when this skill is prioritized.
18.9.1.h Computer Science / algorithms: verify historical responses remain auditable.
18.9.1.i Computer Science / algorithms: verify insufficient evidence is possible when coverage is inadequate.
18.9.1.j Computer Science / algorithms: verify the generic engine, not a duplicate engine, handles execution.
18.9.2 Computer Science / data structures: define at least one atomic competency that can be observed independently.
18.9.2.a Computer Science / data structures: map the competency to a prerequisite-aware skill node.
18.9.2.b Computer Science / data structures: create diagnostic items whose metadata explicitly measures the intended construct.
18.9.2.c Computer Science / data structures: cover at least two meaningful difficulty bands.
18.9.2.d Computer Science / data structures: map the competency to at least one learning-path node.
18.9.2.e Computer Science / data structures: verify the competency can influence mastery without fabricating evidence.
18.9.2.f Computer Science / data structures: verify the path generator respects prerequisite ordering.
18.9.2.g Computer Science / data structures: verify the learner result contains a reason when this skill is prioritized.
18.9.2.h Computer Science / data structures: verify historical responses remain auditable.
18.9.2.i Computer Science / data structures: verify insufficient evidence is possible when coverage is inadequate.
18.9.2.j Computer Science / data structures: verify the generic engine, not a duplicate engine, handles execution.
18.9.3 Computer Science / logic: define at least one atomic competency that can be observed independently.
18.9.3.a Computer Science / logic: map the competency to a prerequisite-aware skill node.
18.9.3.b Computer Science / logic: create diagnostic items whose metadata explicitly measures the intended construct.
18.9.3.c Computer Science / logic: cover at least two meaningful difficulty bands.
18.9.3.d Computer Science / logic: map the competency to at least one learning-path node.
18.9.3.e Computer Science / logic: verify the competency can influence mastery without fabricating evidence.
18.9.3.f Computer Science / logic: verify the path generator respects prerequisite ordering.
18.9.3.g Computer Science / logic: verify the learner result contains a reason when this skill is prioritized.
18.9.3.h Computer Science / logic: verify historical responses remain auditable.
18.9.3.i Computer Science / logic: verify insufficient evidence is possible when coverage is inadequate.
18.9.3.j Computer Science / logic: verify the generic engine, not a duplicate engine, handles execution.
18.9.4 Computer Science / computer architecture: define at least one atomic competency that can be observed independently.
18.9.4.a Computer Science / computer architecture: map the competency to a prerequisite-aware skill node.
18.9.4.b Computer Science / computer architecture: create diagnostic items whose metadata explicitly measures the intended construct.
18.9.4.c Computer Science / computer architecture: cover at least two meaningful difficulty bands.
18.9.4.d Computer Science / computer architecture: map the competency to at least one learning-path node.
18.9.4.e Computer Science / computer architecture: verify the competency can influence mastery without fabricating evidence.
18.9.4.f Computer Science / computer architecture: verify the path generator respects prerequisite ordering.
18.9.4.g Computer Science / computer architecture: verify the learner result contains a reason when this skill is prioritized.
18.9.4.h Computer Science / computer architecture: verify historical responses remain auditable.
18.9.4.i Computer Science / computer architecture: verify insufficient evidence is possible when coverage is inadequate.
18.9.4.j Computer Science / computer architecture: verify the generic engine, not a duplicate engine, handles execution.
18.9.5 Computer Science / theory: define at least one atomic competency that can be observed independently.
18.9.5.a Computer Science / theory: map the competency to a prerequisite-aware skill node.
18.9.5.b Computer Science / theory: create diagnostic items whose metadata explicitly measures the intended construct.
18.9.5.c Computer Science / theory: cover at least two meaningful difficulty bands.
18.9.5.d Computer Science / theory: map the competency to at least one learning-path node.
18.9.5.e Computer Science / theory: verify the competency can influence mastery without fabricating evidence.
18.9.5.f Computer Science / theory: verify the path generator respects prerequisite ordering.
18.9.5.g Computer Science / theory: verify the learner result contains a reason when this skill is prioritized.
18.9.5.h Computer Science / theory: verify historical responses remain auditable.
18.9.5.i Computer Science / theory: verify insufficient evidence is possible when coverage is inadequate.
18.9.5.j Computer Science / theory: verify the generic engine, not a duplicate engine, handles execution.
18.9.6 Computer Science / problem solving: define at least one atomic competency that can be observed independently.
18.9.6.a Computer Science / problem solving: map the competency to a prerequisite-aware skill node.
18.9.6.b Computer Science / problem solving: create diagnostic items whose metadata explicitly measures the intended construct.
18.9.6.c Computer Science / problem solving: cover at least two meaningful difficulty bands.
18.9.6.d Computer Science / problem solving: map the competency to at least one learning-path node.
18.9.6.e Computer Science / problem solving: verify the competency can influence mastery without fabricating evidence.
18.9.6.f Computer Science / problem solving: verify the path generator respects prerequisite ordering.
18.9.6.g Computer Science / problem solving: verify the learner result contains a reason when this skill is prioritized.
18.9.6.h Computer Science / problem solving: verify historical responses remain auditable.
18.9.6.i Computer Science / problem solving: verify insufficient evidence is possible when coverage is inadequate.
18.9.6.j Computer Science / problem solving: verify the generic engine, not a duplicate engine, handles execution.
18.9.DOMAIN: Computer Science must not be marked operational until its six primary skill areas above are executable end-to-end.
18.9.DOMAIN: Computer Science coverage must be calculated from actual question/skill/path records.
18.9.DOMAIN: Computer Science must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.9.DOMAIN: Computer Science must have a diagnostic version identifier.
18.9.DOMAIN: Computer Science must have at least one end-to-end automated test.
18.10.1 Culinary Arts & Food Science / food safety: define at least one atomic competency that can be observed independently.
18.10.1.a Culinary Arts & Food Science / food safety: map the competency to a prerequisite-aware skill node.
18.10.1.b Culinary Arts & Food Science / food safety: create diagnostic items whose metadata explicitly measures the intended construct.
18.10.1.c Culinary Arts & Food Science / food safety: cover at least two meaningful difficulty bands.
18.10.1.d Culinary Arts & Food Science / food safety: map the competency to at least one learning-path node.
18.10.1.e Culinary Arts & Food Science / food safety: verify the competency can influence mastery without fabricating evidence.
18.10.1.f Culinary Arts & Food Science / food safety: verify the path generator respects prerequisite ordering.
18.10.1.g Culinary Arts & Food Science / food safety: verify the learner result contains a reason when this skill is prioritized.
18.10.1.h Culinary Arts & Food Science / food safety: verify historical responses remain auditable.
18.10.1.i Culinary Arts & Food Science / food safety: verify insufficient evidence is possible when coverage is inadequate.
18.10.1.j Culinary Arts & Food Science / food safety: verify the generic engine, not a duplicate engine, handles execution.
18.10.2 Culinary Arts & Food Science / ingredients: define at least one atomic competency that can be observed independently.
18.10.2.a Culinary Arts & Food Science / ingredients: map the competency to a prerequisite-aware skill node.
18.10.2.b Culinary Arts & Food Science / ingredients: create diagnostic items whose metadata explicitly measures the intended construct.
18.10.2.c Culinary Arts & Food Science / ingredients: cover at least two meaningful difficulty bands.
18.10.2.d Culinary Arts & Food Science / ingredients: map the competency to at least one learning-path node.
18.10.2.e Culinary Arts & Food Science / ingredients: verify the competency can influence mastery without fabricating evidence.
18.10.2.f Culinary Arts & Food Science / ingredients: verify the path generator respects prerequisite ordering.
18.10.2.g Culinary Arts & Food Science / ingredients: verify the learner result contains a reason when this skill is prioritized.
18.10.2.h Culinary Arts & Food Science / ingredients: verify historical responses remain auditable.
18.10.2.i Culinary Arts & Food Science / ingredients: verify insufficient evidence is possible when coverage is inadequate.
18.10.2.j Culinary Arts & Food Science / ingredients: verify the generic engine, not a duplicate engine, handles execution.
18.10.3 Culinary Arts & Food Science / techniques: define at least one atomic competency that can be observed independently.
18.10.3.a Culinary Arts & Food Science / techniques: map the competency to a prerequisite-aware skill node.
18.10.3.b Culinary Arts & Food Science / techniques: create diagnostic items whose metadata explicitly measures the intended construct.
18.10.3.c Culinary Arts & Food Science / techniques: cover at least two meaningful difficulty bands.
18.10.3.d Culinary Arts & Food Science / techniques: map the competency to at least one learning-path node.
18.10.3.e Culinary Arts & Food Science / techniques: verify the competency can influence mastery without fabricating evidence.
18.10.3.f Culinary Arts & Food Science / techniques: verify the path generator respects prerequisite ordering.
18.10.3.g Culinary Arts & Food Science / techniques: verify the learner result contains a reason when this skill is prioritized.
18.10.3.h Culinary Arts & Food Science / techniques: verify historical responses remain auditable.
18.10.3.i Culinary Arts & Food Science / techniques: verify insufficient evidence is possible when coverage is inadequate.
18.10.3.j Culinary Arts & Food Science / techniques: verify the generic engine, not a duplicate engine, handles execution.
18.10.4 Culinary Arts & Food Science / nutrition: define at least one atomic competency that can be observed independently.
18.10.4.a Culinary Arts & Food Science / nutrition: map the competency to a prerequisite-aware skill node.
18.10.4.b Culinary Arts & Food Science / nutrition: create diagnostic items whose metadata explicitly measures the intended construct.
18.10.4.c Culinary Arts & Food Science / nutrition: cover at least two meaningful difficulty bands.
18.10.4.d Culinary Arts & Food Science / nutrition: map the competency to at least one learning-path node.
18.10.4.e Culinary Arts & Food Science / nutrition: verify the competency can influence mastery without fabricating evidence.
18.10.4.f Culinary Arts & Food Science / nutrition: verify the path generator respects prerequisite ordering.
18.10.4.g Culinary Arts & Food Science / nutrition: verify the learner result contains a reason when this skill is prioritized.
18.10.4.h Culinary Arts & Food Science / nutrition: verify historical responses remain auditable.
18.10.4.i Culinary Arts & Food Science / nutrition: verify insufficient evidence is possible when coverage is inadequate.
18.10.4.j Culinary Arts & Food Science / nutrition: verify the generic engine, not a duplicate engine, handles execution.
18.10.5 Culinary Arts & Food Science / sensory science: define at least one atomic competency that can be observed independently.
18.10.5.a Culinary Arts & Food Science / sensory science: map the competency to a prerequisite-aware skill node.
18.10.5.b Culinary Arts & Food Science / sensory science: create diagnostic items whose metadata explicitly measures the intended construct.
18.10.5.c Culinary Arts & Food Science / sensory science: cover at least two meaningful difficulty bands.
18.10.5.d Culinary Arts & Food Science / sensory science: map the competency to at least one learning-path node.
18.10.5.e Culinary Arts & Food Science / sensory science: verify the competency can influence mastery without fabricating evidence.
18.10.5.f Culinary Arts & Food Science / sensory science: verify the path generator respects prerequisite ordering.
18.10.5.g Culinary Arts & Food Science / sensory science: verify the learner result contains a reason when this skill is prioritized.
18.10.5.h Culinary Arts & Food Science / sensory science: verify historical responses remain auditable.
18.10.5.i Culinary Arts & Food Science / sensory science: verify insufficient evidence is possible when coverage is inadequate.
18.10.5.j Culinary Arts & Food Science / sensory science: verify the generic engine, not a duplicate engine, handles execution.
18.10.6 Culinary Arts & Food Science / process control: define at least one atomic competency that can be observed independently.
18.10.6.a Culinary Arts & Food Science / process control: map the competency to a prerequisite-aware skill node.
18.10.6.b Culinary Arts & Food Science / process control: create diagnostic items whose metadata explicitly measures the intended construct.
18.10.6.c Culinary Arts & Food Science / process control: cover at least two meaningful difficulty bands.
18.10.6.d Culinary Arts & Food Science / process control: map the competency to at least one learning-path node.
18.10.6.e Culinary Arts & Food Science / process control: verify the competency can influence mastery without fabricating evidence.
18.10.6.f Culinary Arts & Food Science / process control: verify the path generator respects prerequisite ordering.
18.10.6.g Culinary Arts & Food Science / process control: verify the learner result contains a reason when this skill is prioritized.
18.10.6.h Culinary Arts & Food Science / process control: verify historical responses remain auditable.
18.10.6.i Culinary Arts & Food Science / process control: verify insufficient evidence is possible when coverage is inadequate.
18.10.6.j Culinary Arts & Food Science / process control: verify the generic engine, not a duplicate engine, handles execution.
18.10.DOMAIN: Culinary Arts & Food Science must not be marked operational until its six primary skill areas above are executable end-to-end.
18.10.DOMAIN: Culinary Arts & Food Science coverage must be calculated from actual question/skill/path records.
18.10.DOMAIN: Culinary Arts & Food Science must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.10.DOMAIN: Culinary Arts & Food Science must have a diagnostic version identifier.
18.10.DOMAIN: Culinary Arts & Food Science must have at least one end-to-end automated test.
18.11.1 Cybersecurity / networking: define at least one atomic competency that can be observed independently.
18.11.1.a Cybersecurity / networking: map the competency to a prerequisite-aware skill node.
18.11.1.b Cybersecurity / networking: create diagnostic items whose metadata explicitly measures the intended construct.
18.11.1.c Cybersecurity / networking: cover at least two meaningful difficulty bands.
18.11.1.d Cybersecurity / networking: map the competency to at least one learning-path node.
18.11.1.e Cybersecurity / networking: verify the competency can influence mastery without fabricating evidence.
18.11.1.f Cybersecurity / networking: verify the path generator respects prerequisite ordering.
18.11.1.g Cybersecurity / networking: verify the learner result contains a reason when this skill is prioritized.
18.11.1.h Cybersecurity / networking: verify historical responses remain auditable.
18.11.1.i Cybersecurity / networking: verify insufficient evidence is possible when coverage is inadequate.
18.11.1.j Cybersecurity / networking: verify the generic engine, not a duplicate engine, handles execution.
18.11.2 Cybersecurity / threat modeling: define at least one atomic competency that can be observed independently.
18.11.2.a Cybersecurity / threat modeling: map the competency to a prerequisite-aware skill node.
18.11.2.b Cybersecurity / threat modeling: create diagnostic items whose metadata explicitly measures the intended construct.
18.11.2.c Cybersecurity / threat modeling: cover at least two meaningful difficulty bands.
18.11.2.d Cybersecurity / threat modeling: map the competency to at least one learning-path node.
18.11.2.e Cybersecurity / threat modeling: verify the competency can influence mastery without fabricating evidence.
18.11.2.f Cybersecurity / threat modeling: verify the path generator respects prerequisite ordering.
18.11.2.g Cybersecurity / threat modeling: verify the learner result contains a reason when this skill is prioritized.
18.11.2.h Cybersecurity / threat modeling: verify historical responses remain auditable.
18.11.2.i Cybersecurity / threat modeling: verify insufficient evidence is possible when coverage is inadequate.
18.11.2.j Cybersecurity / threat modeling: verify the generic engine, not a duplicate engine, handles execution.
18.11.3 Cybersecurity / cryptography: define at least one atomic competency that can be observed independently.
18.11.3.a Cybersecurity / cryptography: map the competency to a prerequisite-aware skill node.
18.11.3.b Cybersecurity / cryptography: create diagnostic items whose metadata explicitly measures the intended construct.
18.11.3.c Cybersecurity / cryptography: cover at least two meaningful difficulty bands.
18.11.3.d Cybersecurity / cryptography: map the competency to at least one learning-path node.
18.11.3.e Cybersecurity / cryptography: verify the competency can influence mastery without fabricating evidence.
18.11.3.f Cybersecurity / cryptography: verify the path generator respects prerequisite ordering.
18.11.3.g Cybersecurity / cryptography: verify the learner result contains a reason when this skill is prioritized.
18.11.3.h Cybersecurity / cryptography: verify historical responses remain auditable.
18.11.3.i Cybersecurity / cryptography: verify insufficient evidence is possible when coverage is inadequate.
18.11.3.j Cybersecurity / cryptography: verify the generic engine, not a duplicate engine, handles execution.
18.11.4 Cybersecurity / security operations: define at least one atomic competency that can be observed independently.
18.11.4.a Cybersecurity / security operations: map the competency to a prerequisite-aware skill node.
18.11.4.b Cybersecurity / security operations: create diagnostic items whose metadata explicitly measures the intended construct.
18.11.4.c Cybersecurity / security operations: cover at least two meaningful difficulty bands.
18.11.4.d Cybersecurity / security operations: map the competency to at least one learning-path node.
18.11.4.e Cybersecurity / security operations: verify the competency can influence mastery without fabricating evidence.
18.11.4.f Cybersecurity / security operations: verify the path generator respects prerequisite ordering.
18.11.4.g Cybersecurity / security operations: verify the learner result contains a reason when this skill is prioritized.
18.11.4.h Cybersecurity / security operations: verify historical responses remain auditable.
18.11.4.i Cybersecurity / security operations: verify insufficient evidence is possible when coverage is inadequate.
18.11.4.j Cybersecurity / security operations: verify the generic engine, not a duplicate engine, handles execution.
18.11.5 Cybersecurity / application security: define at least one atomic competency that can be observed independently.
18.11.5.a Cybersecurity / application security: map the competency to a prerequisite-aware skill node.
18.11.5.b Cybersecurity / application security: create diagnostic items whose metadata explicitly measures the intended construct.
18.11.5.c Cybersecurity / application security: cover at least two meaningful difficulty bands.
18.11.5.d Cybersecurity / application security: map the competency to at least one learning-path node.
18.11.5.e Cybersecurity / application security: verify the competency can influence mastery without fabricating evidence.
18.11.5.f Cybersecurity / application security: verify the path generator respects prerequisite ordering.
18.11.5.g Cybersecurity / application security: verify the learner result contains a reason when this skill is prioritized.
18.11.5.h Cybersecurity / application security: verify historical responses remain auditable.
18.11.5.i Cybersecurity / application security: verify insufficient evidence is possible when coverage is inadequate.
18.11.5.j Cybersecurity / application security: verify the generic engine, not a duplicate engine, handles execution.
18.11.6 Cybersecurity / incident response: define at least one atomic competency that can be observed independently.
18.11.6.a Cybersecurity / incident response: map the competency to a prerequisite-aware skill node.
18.11.6.b Cybersecurity / incident response: create diagnostic items whose metadata explicitly measures the intended construct.
18.11.6.c Cybersecurity / incident response: cover at least two meaningful difficulty bands.
18.11.6.d Cybersecurity / incident response: map the competency to at least one learning-path node.
18.11.6.e Cybersecurity / incident response: verify the competency can influence mastery without fabricating evidence.
18.11.6.f Cybersecurity / incident response: verify the path generator respects prerequisite ordering.
18.11.6.g Cybersecurity / incident response: verify the learner result contains a reason when this skill is prioritized.
18.11.6.h Cybersecurity / incident response: verify historical responses remain auditable.
18.11.6.i Cybersecurity / incident response: verify insufficient evidence is possible when coverage is inadequate.
18.11.6.j Cybersecurity / incident response: verify the generic engine, not a duplicate engine, handles execution.
18.11.DOMAIN: Cybersecurity must not be marked operational until its six primary skill areas above are executable end-to-end.
18.11.DOMAIN: Cybersecurity coverage must be calculated from actual question/skill/path records.
18.11.DOMAIN: Cybersecurity must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.11.DOMAIN: Cybersecurity must have a diagnostic version identifier.
18.11.DOMAIN: Cybersecurity must have at least one end-to-end automated test.
18.12.1 Data Science & Statistics / descriptive statistics: define at least one atomic competency that can be observed independently.
18.12.1.a Data Science & Statistics / descriptive statistics: map the competency to a prerequisite-aware skill node.
18.12.1.b Data Science & Statistics / descriptive statistics: create diagnostic items whose metadata explicitly measures the intended construct.
18.12.1.c Data Science & Statistics / descriptive statistics: cover at least two meaningful difficulty bands.
18.12.1.d Data Science & Statistics / descriptive statistics: map the competency to at least one learning-path node.
18.12.1.e Data Science & Statistics / descriptive statistics: verify the competency can influence mastery without fabricating evidence.
18.12.1.f Data Science & Statistics / descriptive statistics: verify the path generator respects prerequisite ordering.
18.12.1.g Data Science & Statistics / descriptive statistics: verify the learner result contains a reason when this skill is prioritized.
18.12.1.h Data Science & Statistics / descriptive statistics: verify historical responses remain auditable.
18.12.1.i Data Science & Statistics / descriptive statistics: verify insufficient evidence is possible when coverage is inadequate.
18.12.1.j Data Science & Statistics / descriptive statistics: verify the generic engine, not a duplicate engine, handles execution.
18.12.2 Data Science & Statistics / probability: define at least one atomic competency that can be observed independently.
18.12.2.a Data Science & Statistics / probability: map the competency to a prerequisite-aware skill node.
18.12.2.b Data Science & Statistics / probability: create diagnostic items whose metadata explicitly measures the intended construct.
18.12.2.c Data Science & Statistics / probability: cover at least two meaningful difficulty bands.
18.12.2.d Data Science & Statistics / probability: map the competency to at least one learning-path node.
18.12.2.e Data Science & Statistics / probability: verify the competency can influence mastery without fabricating evidence.
18.12.2.f Data Science & Statistics / probability: verify the path generator respects prerequisite ordering.
18.12.2.g Data Science & Statistics / probability: verify the learner result contains a reason when this skill is prioritized.
18.12.2.h Data Science & Statistics / probability: verify historical responses remain auditable.
18.12.2.i Data Science & Statistics / probability: verify insufficient evidence is possible when coverage is inadequate.
18.12.2.j Data Science & Statistics / probability: verify the generic engine, not a duplicate engine, handles execution.
18.12.3 Data Science & Statistics / inference: define at least one atomic competency that can be observed independently.
18.12.3.a Data Science & Statistics / inference: map the competency to a prerequisite-aware skill node.
18.12.3.b Data Science & Statistics / inference: create diagnostic items whose metadata explicitly measures the intended construct.
18.12.3.c Data Science & Statistics / inference: cover at least two meaningful difficulty bands.
18.12.3.d Data Science & Statistics / inference: map the competency to at least one learning-path node.
18.12.3.e Data Science & Statistics / inference: verify the competency can influence mastery without fabricating evidence.
18.12.3.f Data Science & Statistics / inference: verify the path generator respects prerequisite ordering.
18.12.3.g Data Science & Statistics / inference: verify the learner result contains a reason when this skill is prioritized.
18.12.3.h Data Science & Statistics / inference: verify historical responses remain auditable.
18.12.3.i Data Science & Statistics / inference: verify insufficient evidence is possible when coverage is inadequate.
18.12.3.j Data Science & Statistics / inference: verify the generic engine, not a duplicate engine, handles execution.
18.12.4 Data Science & Statistics / regression: define at least one atomic competency that can be observed independently.
18.12.4.a Data Science & Statistics / regression: map the competency to a prerequisite-aware skill node.
18.12.4.b Data Science & Statistics / regression: create diagnostic items whose metadata explicitly measures the intended construct.
18.12.4.c Data Science & Statistics / regression: cover at least two meaningful difficulty bands.
18.12.4.d Data Science & Statistics / regression: map the competency to at least one learning-path node.
18.12.4.e Data Science & Statistics / regression: verify the competency can influence mastery without fabricating evidence.
18.12.4.f Data Science & Statistics / regression: verify the path generator respects prerequisite ordering.
18.12.4.g Data Science & Statistics / regression: verify the learner result contains a reason when this skill is prioritized.
18.12.4.h Data Science & Statistics / regression: verify historical responses remain auditable.
18.12.4.i Data Science & Statistics / regression: verify insufficient evidence is possible when coverage is inadequate.
18.12.4.j Data Science & Statistics / regression: verify the generic engine, not a duplicate engine, handles execution.
18.12.5 Data Science & Statistics / data cleaning: define at least one atomic competency that can be observed independently.
18.12.5.a Data Science & Statistics / data cleaning: map the competency to a prerequisite-aware skill node.
18.12.5.b Data Science & Statistics / data cleaning: create diagnostic items whose metadata explicitly measures the intended construct.
18.12.5.c Data Science & Statistics / data cleaning: cover at least two meaningful difficulty bands.
18.12.5.d Data Science & Statistics / data cleaning: map the competency to at least one learning-path node.
18.12.5.e Data Science & Statistics / data cleaning: verify the competency can influence mastery without fabricating evidence.
18.12.5.f Data Science & Statistics / data cleaning: verify the path generator respects prerequisite ordering.
18.12.5.g Data Science & Statistics / data cleaning: verify the learner result contains a reason when this skill is prioritized.
18.12.5.h Data Science & Statistics / data cleaning: verify historical responses remain auditable.
18.12.5.i Data Science & Statistics / data cleaning: verify insufficient evidence is possible when coverage is inadequate.
18.12.5.j Data Science & Statistics / data cleaning: verify the generic engine, not a duplicate engine, handles execution.
18.12.6 Data Science & Statistics / model evaluation: define at least one atomic competency that can be observed independently.
18.12.6.a Data Science & Statistics / model evaluation: map the competency to a prerequisite-aware skill node.
18.12.6.b Data Science & Statistics / model evaluation: create diagnostic items whose metadata explicitly measures the intended construct.
18.12.6.c Data Science & Statistics / model evaluation: cover at least two meaningful difficulty bands.
18.12.6.d Data Science & Statistics / model evaluation: map the competency to at least one learning-path node.
18.12.6.e Data Science & Statistics / model evaluation: verify the competency can influence mastery without fabricating evidence.
18.12.6.f Data Science & Statistics / model evaluation: verify the path generator respects prerequisite ordering.
18.12.6.g Data Science & Statistics / model evaluation: verify the learner result contains a reason when this skill is prioritized.
18.12.6.h Data Science & Statistics / model evaluation: verify historical responses remain auditable.
18.12.6.i Data Science & Statistics / model evaluation: verify insufficient evidence is possible when coverage is inadequate.
18.12.6.j Data Science & Statistics / model evaluation: verify the generic engine, not a duplicate engine, handles execution.
18.12.DOMAIN: Data Science & Statistics must not be marked operational until its six primary skill areas above are executable end-to-end.
18.12.DOMAIN: Data Science & Statistics coverage must be calculated from actual question/skill/path records.
18.12.DOMAIN: Data Science & Statistics must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.12.DOMAIN: Data Science & Statistics must have a diagnostic version identifier.
18.12.DOMAIN: Data Science & Statistics must have at least one end-to-end automated test.
18.13.1 Economics / microeconomics: define at least one atomic competency that can be observed independently.
18.13.1.a Economics / microeconomics: map the competency to a prerequisite-aware skill node.
18.13.1.b Economics / microeconomics: create diagnostic items whose metadata explicitly measures the intended construct.
18.13.1.c Economics / microeconomics: cover at least two meaningful difficulty bands.
18.13.1.d Economics / microeconomics: map the competency to at least one learning-path node.
18.13.1.e Economics / microeconomics: verify the competency can influence mastery without fabricating evidence.
18.13.1.f Economics / microeconomics: verify the path generator respects prerequisite ordering.
18.13.1.g Economics / microeconomics: verify the learner result contains a reason when this skill is prioritized.
18.13.1.h Economics / microeconomics: verify historical responses remain auditable.
18.13.1.i Economics / microeconomics: verify insufficient evidence is possible when coverage is inadequate.
18.13.1.j Economics / microeconomics: verify the generic engine, not a duplicate engine, handles execution.
18.13.2 Economics / macroeconomics: define at least one atomic competency that can be observed independently.
18.13.2.a Economics / macroeconomics: map the competency to a prerequisite-aware skill node.
18.13.2.b Economics / macroeconomics: create diagnostic items whose metadata explicitly measures the intended construct.
18.13.2.c Economics / macroeconomics: cover at least two meaningful difficulty bands.
18.13.2.d Economics / macroeconomics: map the competency to at least one learning-path node.
18.13.2.e Economics / macroeconomics: verify the competency can influence mastery without fabricating evidence.
18.13.2.f Economics / macroeconomics: verify the path generator respects prerequisite ordering.
18.13.2.g Economics / macroeconomics: verify the learner result contains a reason when this skill is prioritized.
18.13.2.h Economics / macroeconomics: verify historical responses remain auditable.
18.13.2.i Economics / macroeconomics: verify insufficient evidence is possible when coverage is inadequate.
18.13.2.j Economics / macroeconomics: verify the generic engine, not a duplicate engine, handles execution.
18.13.3 Economics / markets: define at least one atomic competency that can be observed independently.
18.13.3.a Economics / markets: map the competency to a prerequisite-aware skill node.
18.13.3.b Economics / markets: create diagnostic items whose metadata explicitly measures the intended construct.
18.13.3.c Economics / markets: cover at least two meaningful difficulty bands.
18.13.3.d Economics / markets: map the competency to at least one learning-path node.
18.13.3.e Economics / markets: verify the competency can influence mastery without fabricating evidence.
18.13.3.f Economics / markets: verify the path generator respects prerequisite ordering.
18.13.3.g Economics / markets: verify the learner result contains a reason when this skill is prioritized.
18.13.3.h Economics / markets: verify historical responses remain auditable.
18.13.3.i Economics / markets: verify insufficient evidence is possible when coverage is inadequate.
18.13.3.j Economics / markets: verify the generic engine, not a duplicate engine, handles execution.
18.13.4 Economics / incentives: define at least one atomic competency that can be observed independently.
18.13.4.a Economics / incentives: map the competency to a prerequisite-aware skill node.
18.13.4.b Economics / incentives: create diagnostic items whose metadata explicitly measures the intended construct.
18.13.4.c Economics / incentives: cover at least two meaningful difficulty bands.
18.13.4.d Economics / incentives: map the competency to at least one learning-path node.
18.13.4.e Economics / incentives: verify the competency can influence mastery without fabricating evidence.
18.13.4.f Economics / incentives: verify the path generator respects prerequisite ordering.
18.13.4.g Economics / incentives: verify the learner result contains a reason when this skill is prioritized.
18.13.4.h Economics / incentives: verify historical responses remain auditable.
18.13.4.i Economics / incentives: verify insufficient evidence is possible when coverage is inadequate.
18.13.4.j Economics / incentives: verify the generic engine, not a duplicate engine, handles execution.
18.13.5 Economics / econometrics: define at least one atomic competency that can be observed independently.
18.13.5.a Economics / econometrics: map the competency to a prerequisite-aware skill node.
18.13.5.b Economics / econometrics: create diagnostic items whose metadata explicitly measures the intended construct.
18.13.5.c Economics / econometrics: cover at least two meaningful difficulty bands.
18.13.5.d Economics / econometrics: map the competency to at least one learning-path node.
18.13.5.e Economics / econometrics: verify the competency can influence mastery without fabricating evidence.
18.13.5.f Economics / econometrics: verify the path generator respects prerequisite ordering.
18.13.5.g Economics / econometrics: verify the learner result contains a reason when this skill is prioritized.
18.13.5.h Economics / econometrics: verify historical responses remain auditable.
18.13.5.i Economics / econometrics: verify insufficient evidence is possible when coverage is inadequate.
18.13.5.j Economics / econometrics: verify the generic engine, not a duplicate engine, handles execution.
18.13.6 Economics / policy analysis: define at least one atomic competency that can be observed independently.
18.13.6.a Economics / policy analysis: map the competency to a prerequisite-aware skill node.
18.13.6.b Economics / policy analysis: create diagnostic items whose metadata explicitly measures the intended construct.
18.13.6.c Economics / policy analysis: cover at least two meaningful difficulty bands.
18.13.6.d Economics / policy analysis: map the competency to at least one learning-path node.
18.13.6.e Economics / policy analysis: verify the competency can influence mastery without fabricating evidence.
18.13.6.f Economics / policy analysis: verify the path generator respects prerequisite ordering.
18.13.6.g Economics / policy analysis: verify the learner result contains a reason when this skill is prioritized.
18.13.6.h Economics / policy analysis: verify historical responses remain auditable.
18.13.6.i Economics / policy analysis: verify insufficient evidence is possible when coverage is inadequate.
18.13.6.j Economics / policy analysis: verify the generic engine, not a duplicate engine, handles execution.
18.13.DOMAIN: Economics must not be marked operational until its six primary skill areas above are executable end-to-end.
18.13.DOMAIN: Economics coverage must be calculated from actual question/skill/path records.
18.13.DOMAIN: Economics must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.13.DOMAIN: Economics must have a diagnostic version identifier.
18.13.DOMAIN: Economics must have at least one end-to-end automated test.
18.14.1 Education & Teaching / learning theory: define at least one atomic competency that can be observed independently.
18.14.1.a Education & Teaching / learning theory: map the competency to a prerequisite-aware skill node.
18.14.1.b Education & Teaching / learning theory: create diagnostic items whose metadata explicitly measures the intended construct.
18.14.1.c Education & Teaching / learning theory: cover at least two meaningful difficulty bands.
18.14.1.d Education & Teaching / learning theory: map the competency to at least one learning-path node.
18.14.1.e Education & Teaching / learning theory: verify the competency can influence mastery without fabricating evidence.
18.14.1.f Education & Teaching / learning theory: verify the path generator respects prerequisite ordering.
18.14.1.g Education & Teaching / learning theory: verify the learner result contains a reason when this skill is prioritized.
18.14.1.h Education & Teaching / learning theory: verify historical responses remain auditable.
18.14.1.i Education & Teaching / learning theory: verify insufficient evidence is possible when coverage is inadequate.
18.14.1.j Education & Teaching / learning theory: verify the generic engine, not a duplicate engine, handles execution.
18.14.2 Education & Teaching / instructional design: define at least one atomic competency that can be observed independently.
18.14.2.a Education & Teaching / instructional design: map the competency to a prerequisite-aware skill node.
18.14.2.b Education & Teaching / instructional design: create diagnostic items whose metadata explicitly measures the intended construct.
18.14.2.c Education & Teaching / instructional design: cover at least two meaningful difficulty bands.
18.14.2.d Education & Teaching / instructional design: map the competency to at least one learning-path node.
18.14.2.e Education & Teaching / instructional design: verify the competency can influence mastery without fabricating evidence.
18.14.2.f Education & Teaching / instructional design: verify the path generator respects prerequisite ordering.
18.14.2.g Education & Teaching / instructional design: verify the learner result contains a reason when this skill is prioritized.
18.14.2.h Education & Teaching / instructional design: verify historical responses remain auditable.
18.14.2.i Education & Teaching / instructional design: verify insufficient evidence is possible when coverage is inadequate.
18.14.2.j Education & Teaching / instructional design: verify the generic engine, not a duplicate engine, handles execution.
18.14.3 Education & Teaching / assessment: define at least one atomic competency that can be observed independently.
18.14.3.a Education & Teaching / assessment: map the competency to a prerequisite-aware skill node.
18.14.3.b Education & Teaching / assessment: create diagnostic items whose metadata explicitly measures the intended construct.
18.14.3.c Education & Teaching / assessment: cover at least two meaningful difficulty bands.
18.14.3.d Education & Teaching / assessment: map the competency to at least one learning-path node.
18.14.3.e Education & Teaching / assessment: verify the competency can influence mastery without fabricating evidence.
18.14.3.f Education & Teaching / assessment: verify the path generator respects prerequisite ordering.
18.14.3.g Education & Teaching / assessment: verify the learner result contains a reason when this skill is prioritized.
18.14.3.h Education & Teaching / assessment: verify historical responses remain auditable.
18.14.3.i Education & Teaching / assessment: verify insufficient evidence is possible when coverage is inadequate.
18.14.3.j Education & Teaching / assessment: verify the generic engine, not a duplicate engine, handles execution.
18.14.4 Education & Teaching / classroom practice: define at least one atomic competency that can be observed independently.
18.14.4.a Education & Teaching / classroom practice: map the competency to a prerequisite-aware skill node.
18.14.4.b Education & Teaching / classroom practice: create diagnostic items whose metadata explicitly measures the intended construct.
18.14.4.c Education & Teaching / classroom practice: cover at least two meaningful difficulty bands.
18.14.4.d Education & Teaching / classroom practice: map the competency to at least one learning-path node.
18.14.4.e Education & Teaching / classroom practice: verify the competency can influence mastery without fabricating evidence.
18.14.4.f Education & Teaching / classroom practice: verify the path generator respects prerequisite ordering.
18.14.4.g Education & Teaching / classroom practice: verify the learner result contains a reason when this skill is prioritized.
18.14.4.h Education & Teaching / classroom practice: verify historical responses remain auditable.
18.14.4.i Education & Teaching / classroom practice: verify insufficient evidence is possible when coverage is inadequate.
18.14.4.j Education & Teaching / classroom practice: verify the generic engine, not a duplicate engine, handles execution.
18.14.5 Education & Teaching / curriculum: define at least one atomic competency that can be observed independently.
18.14.5.a Education & Teaching / curriculum: map the competency to a prerequisite-aware skill node.
18.14.5.b Education & Teaching / curriculum: create diagnostic items whose metadata explicitly measures the intended construct.
18.14.5.c Education & Teaching / curriculum: cover at least two meaningful difficulty bands.
18.14.5.d Education & Teaching / curriculum: map the competency to at least one learning-path node.
18.14.5.e Education & Teaching / curriculum: verify the competency can influence mastery without fabricating evidence.
18.14.5.f Education & Teaching / curriculum: verify the path generator respects prerequisite ordering.
18.14.5.g Education & Teaching / curriculum: verify the learner result contains a reason when this skill is prioritized.
18.14.5.h Education & Teaching / curriculum: verify historical responses remain auditable.
18.14.5.i Education & Teaching / curriculum: verify insufficient evidence is possible when coverage is inadequate.
18.14.5.j Education & Teaching / curriculum: verify the generic engine, not a duplicate engine, handles execution.
18.14.6 Education & Teaching / feedback: define at least one atomic competency that can be observed independently.
18.14.6.a Education & Teaching / feedback: map the competency to a prerequisite-aware skill node.
18.14.6.b Education & Teaching / feedback: create diagnostic items whose metadata explicitly measures the intended construct.
18.14.6.c Education & Teaching / feedback: cover at least two meaningful difficulty bands.
18.14.6.d Education & Teaching / feedback: map the competency to at least one learning-path node.
18.14.6.e Education & Teaching / feedback: verify the competency can influence mastery without fabricating evidence.
18.14.6.f Education & Teaching / feedback: verify the path generator respects prerequisite ordering.
18.14.6.g Education & Teaching / feedback: verify the learner result contains a reason when this skill is prioritized.
18.14.6.h Education & Teaching / feedback: verify historical responses remain auditable.
18.14.6.i Education & Teaching / feedback: verify insufficient evidence is possible when coverage is inadequate.
18.14.6.j Education & Teaching / feedback: verify the generic engine, not a duplicate engine, handles execution.
18.14.DOMAIN: Education & Teaching must not be marked operational until its six primary skill areas above are executable end-to-end.
18.14.DOMAIN: Education & Teaching coverage must be calculated from actual question/skill/path records.
18.14.DOMAIN: Education & Teaching must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.14.DOMAIN: Education & Teaching must have a diagnostic version identifier.
18.14.DOMAIN: Education & Teaching must have at least one end-to-end automated test.
18.15.1 Electronics & Electrical Engineering / circuits: define at least one atomic competency that can be observed independently.
18.15.1.a Electronics & Electrical Engineering / circuits: map the competency to a prerequisite-aware skill node.
18.15.1.b Electronics & Electrical Engineering / circuits: create diagnostic items whose metadata explicitly measures the intended construct.
18.15.1.c Electronics & Electrical Engineering / circuits: cover at least two meaningful difficulty bands.
18.15.1.d Electronics & Electrical Engineering / circuits: map the competency to at least one learning-path node.
18.15.1.e Electronics & Electrical Engineering / circuits: verify the competency can influence mastery without fabricating evidence.
18.15.1.f Electronics & Electrical Engineering / circuits: verify the path generator respects prerequisite ordering.
18.15.1.g Electronics & Electrical Engineering / circuits: verify the learner result contains a reason when this skill is prioritized.
18.15.1.h Electronics & Electrical Engineering / circuits: verify historical responses remain auditable.
18.15.1.i Electronics & Electrical Engineering / circuits: verify insufficient evidence is possible when coverage is inadequate.
18.15.1.j Electronics & Electrical Engineering / circuits: verify the generic engine, not a duplicate engine, handles execution.
18.15.2 Electronics & Electrical Engineering / signals: define at least one atomic competency that can be observed independently.
18.15.2.a Electronics & Electrical Engineering / signals: map the competency to a prerequisite-aware skill node.
18.15.2.b Electronics & Electrical Engineering / signals: create diagnostic items whose metadata explicitly measures the intended construct.
18.15.2.c Electronics & Electrical Engineering / signals: cover at least two meaningful difficulty bands.
18.15.2.d Electronics & Electrical Engineering / signals: map the competency to at least one learning-path node.
18.15.2.e Electronics & Electrical Engineering / signals: verify the competency can influence mastery without fabricating evidence.
18.15.2.f Electronics & Electrical Engineering / signals: verify the path generator respects prerequisite ordering.
18.15.2.g Electronics & Electrical Engineering / signals: verify the learner result contains a reason when this skill is prioritized.
18.15.2.h Electronics & Electrical Engineering / signals: verify historical responses remain auditable.
18.15.2.i Electronics & Electrical Engineering / signals: verify insufficient evidence is possible when coverage is inadequate.
18.15.2.j Electronics & Electrical Engineering / signals: verify the generic engine, not a duplicate engine, handles execution.
18.15.3 Electronics & Electrical Engineering / digital logic: define at least one atomic competency that can be observed independently.
18.15.3.a Electronics & Electrical Engineering / digital logic: map the competency to a prerequisite-aware skill node.
18.15.3.b Electronics & Electrical Engineering / digital logic: create diagnostic items whose metadata explicitly measures the intended construct.
18.15.3.c Electronics & Electrical Engineering / digital logic: cover at least two meaningful difficulty bands.
18.15.3.d Electronics & Electrical Engineering / digital logic: map the competency to at least one learning-path node.
18.15.3.e Electronics & Electrical Engineering / digital logic: verify the competency can influence mastery without fabricating evidence.
18.15.3.f Electronics & Electrical Engineering / digital logic: verify the path generator respects prerequisite ordering.
18.15.3.g Electronics & Electrical Engineering / digital logic: verify the learner result contains a reason when this skill is prioritized.
18.15.3.h Electronics & Electrical Engineering / digital logic: verify historical responses remain auditable.
18.15.3.i Electronics & Electrical Engineering / digital logic: verify insufficient evidence is possible when coverage is inadequate.
18.15.3.j Electronics & Electrical Engineering / digital logic: verify the generic engine, not a duplicate engine, handles execution.
18.15.4 Electronics & Electrical Engineering / electronics: define at least one atomic competency that can be observed independently.
18.15.4.a Electronics & Electrical Engineering / electronics: map the competency to a prerequisite-aware skill node.
18.15.4.b Electronics & Electrical Engineering / electronics: create diagnostic items whose metadata explicitly measures the intended construct.
18.15.4.c Electronics & Electrical Engineering / electronics: cover at least two meaningful difficulty bands.
18.15.4.d Electronics & Electrical Engineering / electronics: map the competency to at least one learning-path node.
18.15.4.e Electronics & Electrical Engineering / electronics: verify the competency can influence mastery without fabricating evidence.
18.15.4.f Electronics & Electrical Engineering / electronics: verify the path generator respects prerequisite ordering.
18.15.4.g Electronics & Electrical Engineering / electronics: verify the learner result contains a reason when this skill is prioritized.
18.15.4.h Electronics & Electrical Engineering / electronics: verify historical responses remain auditable.
18.15.4.i Electronics & Electrical Engineering / electronics: verify insufficient evidence is possible when coverage is inadequate.
18.15.4.j Electronics & Electrical Engineering / electronics: verify the generic engine, not a duplicate engine, handles execution.
18.15.5 Electronics & Electrical Engineering / electromagnetism: define at least one atomic competency that can be observed independently.
18.15.5.a Electronics & Electrical Engineering / electromagnetism: map the competency to a prerequisite-aware skill node.
18.15.5.b Electronics & Electrical Engineering / electromagnetism: create diagnostic items whose metadata explicitly measures the intended construct.
18.15.5.c Electronics & Electrical Engineering / electromagnetism: cover at least two meaningful difficulty bands.
18.15.5.d Electronics & Electrical Engineering / electromagnetism: map the competency to at least one learning-path node.
18.15.5.e Electronics & Electrical Engineering / electromagnetism: verify the competency can influence mastery without fabricating evidence.
18.15.5.f Electronics & Electrical Engineering / electromagnetism: verify the path generator respects prerequisite ordering.
18.15.5.g Electronics & Electrical Engineering / electromagnetism: verify the learner result contains a reason when this skill is prioritized.
18.15.5.h Electronics & Electrical Engineering / electromagnetism: verify historical responses remain auditable.
18.15.5.i Electronics & Electrical Engineering / electromagnetism: verify insufficient evidence is possible when coverage is inadequate.
18.15.5.j Electronics & Electrical Engineering / electromagnetism: verify the generic engine, not a duplicate engine, handles execution.
18.15.6 Electronics & Electrical Engineering / control: define at least one atomic competency that can be observed independently.
18.15.6.a Electronics & Electrical Engineering / control: map the competency to a prerequisite-aware skill node.
18.15.6.b Electronics & Electrical Engineering / control: create diagnostic items whose metadata explicitly measures the intended construct.
18.15.6.c Electronics & Electrical Engineering / control: cover at least two meaningful difficulty bands.
18.15.6.d Electronics & Electrical Engineering / control: map the competency to at least one learning-path node.
18.15.6.e Electronics & Electrical Engineering / control: verify the competency can influence mastery without fabricating evidence.
18.15.6.f Electronics & Electrical Engineering / control: verify the path generator respects prerequisite ordering.
18.15.6.g Electronics & Electrical Engineering / control: verify the learner result contains a reason when this skill is prioritized.
18.15.6.h Electronics & Electrical Engineering / control: verify historical responses remain auditable.
18.15.6.i Electronics & Electrical Engineering / control: verify insufficient evidence is possible when coverage is inadequate.
18.15.6.j Electronics & Electrical Engineering / control: verify the generic engine, not a duplicate engine, handles execution.
18.15.DOMAIN: Electronics & Electrical Engineering must not be marked operational until its six primary skill areas above are executable end-to-end.
18.15.DOMAIN: Electronics & Electrical Engineering coverage must be calculated from actual question/skill/path records.
18.15.DOMAIN: Electronics & Electrical Engineering must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.15.DOMAIN: Electronics & Electrical Engineering must have a diagnostic version identifier.
18.15.DOMAIN: Electronics & Electrical Engineering must have at least one end-to-end automated test.
18.16.1 Environmental Science / ecology: define at least one atomic competency that can be observed independently.
18.16.1.a Environmental Science / ecology: map the competency to a prerequisite-aware skill node.
18.16.1.b Environmental Science / ecology: create diagnostic items whose metadata explicitly measures the intended construct.
18.16.1.c Environmental Science / ecology: cover at least two meaningful difficulty bands.
18.16.1.d Environmental Science / ecology: map the competency to at least one learning-path node.
18.16.1.e Environmental Science / ecology: verify the competency can influence mastery without fabricating evidence.
18.16.1.f Environmental Science / ecology: verify the path generator respects prerequisite ordering.
18.16.1.g Environmental Science / ecology: verify the learner result contains a reason when this skill is prioritized.
18.16.1.h Environmental Science / ecology: verify historical responses remain auditable.
18.16.1.i Environmental Science / ecology: verify insufficient evidence is possible when coverage is inadequate.
18.16.1.j Environmental Science / ecology: verify the generic engine, not a duplicate engine, handles execution.
18.16.2 Environmental Science / climate: define at least one atomic competency that can be observed independently.
18.16.2.a Environmental Science / climate: map the competency to a prerequisite-aware skill node.
18.16.2.b Environmental Science / climate: create diagnostic items whose metadata explicitly measures the intended construct.
18.16.2.c Environmental Science / climate: cover at least two meaningful difficulty bands.
18.16.2.d Environmental Science / climate: map the competency to at least one learning-path node.
18.16.2.e Environmental Science / climate: verify the competency can influence mastery without fabricating evidence.
18.16.2.f Environmental Science / climate: verify the path generator respects prerequisite ordering.
18.16.2.g Environmental Science / climate: verify the learner result contains a reason when this skill is prioritized.
18.16.2.h Environmental Science / climate: verify historical responses remain auditable.
18.16.2.i Environmental Science / climate: verify insufficient evidence is possible when coverage is inadequate.
18.16.2.j Environmental Science / climate: verify the generic engine, not a duplicate engine, handles execution.
18.16.3 Environmental Science / water: define at least one atomic competency that can be observed independently.
18.16.3.a Environmental Science / water: map the competency to a prerequisite-aware skill node.
18.16.3.b Environmental Science / water: create diagnostic items whose metadata explicitly measures the intended construct.
18.16.3.c Environmental Science / water: cover at least two meaningful difficulty bands.
18.16.3.d Environmental Science / water: map the competency to at least one learning-path node.
18.16.3.e Environmental Science / water: verify the competency can influence mastery without fabricating evidence.
18.16.3.f Environmental Science / water: verify the path generator respects prerequisite ordering.
18.16.3.g Environmental Science / water: verify the learner result contains a reason when this skill is prioritized.
18.16.3.h Environmental Science / water: verify historical responses remain auditable.
18.16.3.i Environmental Science / water: verify insufficient evidence is possible when coverage is inadequate.
18.16.3.j Environmental Science / water: verify the generic engine, not a duplicate engine, handles execution.
18.16.4 Environmental Science / pollution: define at least one atomic competency that can be observed independently.
18.16.4.a Environmental Science / pollution: map the competency to a prerequisite-aware skill node.
18.16.4.b Environmental Science / pollution: create diagnostic items whose metadata explicitly measures the intended construct.
18.16.4.c Environmental Science / pollution: cover at least two meaningful difficulty bands.
18.16.4.d Environmental Science / pollution: map the competency to at least one learning-path node.
18.16.4.e Environmental Science / pollution: verify the competency can influence mastery without fabricating evidence.
18.16.4.f Environmental Science / pollution: verify the path generator respects prerequisite ordering.
18.16.4.g Environmental Science / pollution: verify the learner result contains a reason when this skill is prioritized.
18.16.4.h Environmental Science / pollution: verify historical responses remain auditable.
18.16.4.i Environmental Science / pollution: verify insufficient evidence is possible when coverage is inadequate.
18.16.4.j Environmental Science / pollution: verify the generic engine, not a duplicate engine, handles execution.
18.16.5 Environmental Science / conservation: define at least one atomic competency that can be observed independently.
18.16.5.a Environmental Science / conservation: map the competency to a prerequisite-aware skill node.
18.16.5.b Environmental Science / conservation: create diagnostic items whose metadata explicitly measures the intended construct.
18.16.5.c Environmental Science / conservation: cover at least two meaningful difficulty bands.
18.16.5.d Environmental Science / conservation: map the competency to at least one learning-path node.
18.16.5.e Environmental Science / conservation: verify the competency can influence mastery without fabricating evidence.
18.16.5.f Environmental Science / conservation: verify the path generator respects prerequisite ordering.
18.16.5.g Environmental Science / conservation: verify the learner result contains a reason when this skill is prioritized.
18.16.5.h Environmental Science / conservation: verify historical responses remain auditable.
18.16.5.i Environmental Science / conservation: verify insufficient evidence is possible when coverage is inadequate.
18.16.5.j Environmental Science / conservation: verify the generic engine, not a duplicate engine, handles execution.
18.16.6 Environmental Science / environmental policy: define at least one atomic competency that can be observed independently.
18.16.6.a Environmental Science / environmental policy: map the competency to a prerequisite-aware skill node.
18.16.6.b Environmental Science / environmental policy: create diagnostic items whose metadata explicitly measures the intended construct.
18.16.6.c Environmental Science / environmental policy: cover at least two meaningful difficulty bands.
18.16.6.d Environmental Science / environmental policy: map the competency to at least one learning-path node.
18.16.6.e Environmental Science / environmental policy: verify the competency can influence mastery without fabricating evidence.
18.16.6.f Environmental Science / environmental policy: verify the path generator respects prerequisite ordering.
18.16.6.g Environmental Science / environmental policy: verify the learner result contains a reason when this skill is prioritized.
18.16.6.h Environmental Science / environmental policy: verify historical responses remain auditable.
18.16.6.i Environmental Science / environmental policy: verify insufficient evidence is possible when coverage is inadequate.
18.16.6.j Environmental Science / environmental policy: verify the generic engine, not a duplicate engine, handles execution.
18.16.DOMAIN: Environmental Science must not be marked operational until its six primary skill areas above are executable end-to-end.
18.16.DOMAIN: Environmental Science coverage must be calculated from actual question/skill/path records.
18.16.DOMAIN: Environmental Science must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.16.DOMAIN: Environmental Science must have a diagnostic version identifier.
18.16.DOMAIN: Environmental Science must have at least one end-to-end automated test.
18.17.1 Finance & Accounting / financial statements: define at least one atomic competency that can be observed independently.
18.17.1.a Finance & Accounting / financial statements: map the competency to a prerequisite-aware skill node.
18.17.1.b Finance & Accounting / financial statements: create diagnostic items whose metadata explicitly measures the intended construct.
18.17.1.c Finance & Accounting / financial statements: cover at least two meaningful difficulty bands.
18.17.1.d Finance & Accounting / financial statements: map the competency to at least one learning-path node.
18.17.1.e Finance & Accounting / financial statements: verify the competency can influence mastery without fabricating evidence.
18.17.1.f Finance & Accounting / financial statements: verify the path generator respects prerequisite ordering.
18.17.1.g Finance & Accounting / financial statements: verify the learner result contains a reason when this skill is prioritized.
18.17.1.h Finance & Accounting / financial statements: verify historical responses remain auditable.
18.17.1.i Finance & Accounting / financial statements: verify insufficient evidence is possible when coverage is inadequate.
18.17.1.j Finance & Accounting / financial statements: verify the generic engine, not a duplicate engine, handles execution.
18.17.2 Finance & Accounting / accounting: define at least one atomic competency that can be observed independently.
18.17.2.a Finance & Accounting / accounting: map the competency to a prerequisite-aware skill node.
18.17.2.b Finance & Accounting / accounting: create diagnostic items whose metadata explicitly measures the intended construct.
18.17.2.c Finance & Accounting / accounting: cover at least two meaningful difficulty bands.
18.17.2.d Finance & Accounting / accounting: map the competency to at least one learning-path node.
18.17.2.e Finance & Accounting / accounting: verify the competency can influence mastery without fabricating evidence.
18.17.2.f Finance & Accounting / accounting: verify the path generator respects prerequisite ordering.
18.17.2.g Finance & Accounting / accounting: verify the learner result contains a reason when this skill is prioritized.
18.17.2.h Finance & Accounting / accounting: verify historical responses remain auditable.
18.17.2.i Finance & Accounting / accounting: verify insufficient evidence is possible when coverage is inadequate.
18.17.2.j Finance & Accounting / accounting: verify the generic engine, not a duplicate engine, handles execution.
18.17.3 Finance & Accounting / valuation: define at least one atomic competency that can be observed independently.
18.17.3.a Finance & Accounting / valuation: map the competency to a prerequisite-aware skill node.
18.17.3.b Finance & Accounting / valuation: create diagnostic items whose metadata explicitly measures the intended construct.
18.17.3.c Finance & Accounting / valuation: cover at least two meaningful difficulty bands.
18.17.3.d Finance & Accounting / valuation: map the competency to at least one learning-path node.
18.17.3.e Finance & Accounting / valuation: verify the competency can influence mastery without fabricating evidence.
18.17.3.f Finance & Accounting / valuation: verify the path generator respects prerequisite ordering.
18.17.3.g Finance & Accounting / valuation: verify the learner result contains a reason when this skill is prioritized.
18.17.3.h Finance & Accounting / valuation: verify historical responses remain auditable.
18.17.3.i Finance & Accounting / valuation: verify insufficient evidence is possible when coverage is inadequate.
18.17.3.j Finance & Accounting / valuation: verify the generic engine, not a duplicate engine, handles execution.
18.17.4 Finance & Accounting / risk: define at least one atomic competency that can be observed independently.
18.17.4.a Finance & Accounting / risk: map the competency to a prerequisite-aware skill node.
18.17.4.b Finance & Accounting / risk: create diagnostic items whose metadata explicitly measures the intended construct.
18.17.4.c Finance & Accounting / risk: cover at least two meaningful difficulty bands.
18.17.4.d Finance & Accounting / risk: map the competency to at least one learning-path node.
18.17.4.e Finance & Accounting / risk: verify the competency can influence mastery without fabricating evidence.
18.17.4.f Finance & Accounting / risk: verify the path generator respects prerequisite ordering.
18.17.4.g Finance & Accounting / risk: verify the learner result contains a reason when this skill is prioritized.
18.17.4.h Finance & Accounting / risk: verify historical responses remain auditable.
18.17.4.i Finance & Accounting / risk: verify insufficient evidence is possible when coverage is inadequate.
18.17.4.j Finance & Accounting / risk: verify the generic engine, not a duplicate engine, handles execution.
18.17.5 Finance & Accounting / markets: define at least one atomic competency that can be observed independently.
18.17.5.a Finance & Accounting / markets: map the competency to a prerequisite-aware skill node.
18.17.5.b Finance & Accounting / markets: create diagnostic items whose metadata explicitly measures the intended construct.
18.17.5.c Finance & Accounting / markets: cover at least two meaningful difficulty bands.
18.17.5.d Finance & Accounting / markets: map the competency to at least one learning-path node.
18.17.5.e Finance & Accounting / markets: verify the competency can influence mastery without fabricating evidence.
18.17.5.f Finance & Accounting / markets: verify the path generator respects prerequisite ordering.
18.17.5.g Finance & Accounting / markets: verify the learner result contains a reason when this skill is prioritized.
18.17.5.h Finance & Accounting / markets: verify historical responses remain auditable.
18.17.5.i Finance & Accounting / markets: verify insufficient evidence is possible when coverage is inadequate.
18.17.5.j Finance & Accounting / markets: verify the generic engine, not a duplicate engine, handles execution.
18.17.6 Finance & Accounting / corporate finance: define at least one atomic competency that can be observed independently.
18.17.6.a Finance & Accounting / corporate finance: map the competency to a prerequisite-aware skill node.
18.17.6.b Finance & Accounting / corporate finance: create diagnostic items whose metadata explicitly measures the intended construct.
18.17.6.c Finance & Accounting / corporate finance: cover at least two meaningful difficulty bands.
18.17.6.d Finance & Accounting / corporate finance: map the competency to at least one learning-path node.
18.17.6.e Finance & Accounting / corporate finance: verify the competency can influence mastery without fabricating evidence.
18.17.6.f Finance & Accounting / corporate finance: verify the path generator respects prerequisite ordering.
18.17.6.g Finance & Accounting / corporate finance: verify the learner result contains a reason when this skill is prioritized.
18.17.6.h Finance & Accounting / corporate finance: verify historical responses remain auditable.
18.17.6.i Finance & Accounting / corporate finance: verify insufficient evidence is possible when coverage is inadequate.
18.17.6.j Finance & Accounting / corporate finance: verify the generic engine, not a duplicate engine, handles execution.
18.17.DOMAIN: Finance & Accounting must not be marked operational until its six primary skill areas above are executable end-to-end.
18.17.DOMAIN: Finance & Accounting coverage must be calculated from actual question/skill/path records.
18.17.DOMAIN: Finance & Accounting must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.17.DOMAIN: Finance & Accounting must have a diagnostic version identifier.
18.17.DOMAIN: Finance & Accounting must have at least one end-to-end automated test.
18.18.1 General Knowledge & Interdisciplinary Studies / science: define at least one atomic competency that can be observed independently.
18.18.1.a General Knowledge & Interdisciplinary Studies / science: map the competency to a prerequisite-aware skill node.
18.18.1.b General Knowledge & Interdisciplinary Studies / science: create diagnostic items whose metadata explicitly measures the intended construct.
18.18.1.c General Knowledge & Interdisciplinary Studies / science: cover at least two meaningful difficulty bands.
18.18.1.d General Knowledge & Interdisciplinary Studies / science: map the competency to at least one learning-path node.
18.18.1.e General Knowledge & Interdisciplinary Studies / science: verify the competency can influence mastery without fabricating evidence.
18.18.1.f General Knowledge & Interdisciplinary Studies / science: verify the path generator respects prerequisite ordering.
18.18.1.g General Knowledge & Interdisciplinary Studies / science: verify the learner result contains a reason when this skill is prioritized.
18.18.1.h General Knowledge & Interdisciplinary Studies / science: verify historical responses remain auditable.
18.18.1.i General Knowledge & Interdisciplinary Studies / science: verify insufficient evidence is possible when coverage is inadequate.
18.18.1.j General Knowledge & Interdisciplinary Studies / science: verify the generic engine, not a duplicate engine, handles execution.
18.18.2 General Knowledge & Interdisciplinary Studies / history: define at least one atomic competency that can be observed independently.
18.18.2.a General Knowledge & Interdisciplinary Studies / history: map the competency to a prerequisite-aware skill node.
18.18.2.b General Knowledge & Interdisciplinary Studies / history: create diagnostic items whose metadata explicitly measures the intended construct.
18.18.2.c General Knowledge & Interdisciplinary Studies / history: cover at least two meaningful difficulty bands.
18.18.2.d General Knowledge & Interdisciplinary Studies / history: map the competency to at least one learning-path node.
18.18.2.e General Knowledge & Interdisciplinary Studies / history: verify the competency can influence mastery without fabricating evidence.
18.18.2.f General Knowledge & Interdisciplinary Studies / history: verify the path generator respects prerequisite ordering.
18.18.2.g General Knowledge & Interdisciplinary Studies / history: verify the learner result contains a reason when this skill is prioritized.
18.18.2.h General Knowledge & Interdisciplinary Studies / history: verify historical responses remain auditable.
18.18.2.i General Knowledge & Interdisciplinary Studies / history: verify insufficient evidence is possible when coverage is inadequate.
18.18.2.j General Knowledge & Interdisciplinary Studies / history: verify the generic engine, not a duplicate engine, handles execution.
18.18.3 General Knowledge & Interdisciplinary Studies / society: define at least one atomic competency that can be observed independently.
18.18.3.a General Knowledge & Interdisciplinary Studies / society: map the competency to a prerequisite-aware skill node.
18.18.3.b General Knowledge & Interdisciplinary Studies / society: create diagnostic items whose metadata explicitly measures the intended construct.
18.18.3.c General Knowledge & Interdisciplinary Studies / society: cover at least two meaningful difficulty bands.
18.18.3.d General Knowledge & Interdisciplinary Studies / society: map the competency to at least one learning-path node.
18.18.3.e General Knowledge & Interdisciplinary Studies / society: verify the competency can influence mastery without fabricating evidence.
18.18.3.f General Knowledge & Interdisciplinary Studies / society: verify the path generator respects prerequisite ordering.
18.18.3.g General Knowledge & Interdisciplinary Studies / society: verify the learner result contains a reason when this skill is prioritized.
18.18.3.h General Knowledge & Interdisciplinary Studies / society: verify historical responses remain auditable.
18.18.3.i General Knowledge & Interdisciplinary Studies / society: verify insufficient evidence is possible when coverage is inadequate.
18.18.3.j General Knowledge & Interdisciplinary Studies / society: verify the generic engine, not a duplicate engine, handles execution.
18.18.4 General Knowledge & Interdisciplinary Studies / technology: define at least one atomic competency that can be observed independently.
18.18.4.a General Knowledge & Interdisciplinary Studies / technology: map the competency to a prerequisite-aware skill node.
18.18.4.b General Knowledge & Interdisciplinary Studies / technology: create diagnostic items whose metadata explicitly measures the intended construct.
18.18.4.c General Knowledge & Interdisciplinary Studies / technology: cover at least two meaningful difficulty bands.
18.18.4.d General Knowledge & Interdisciplinary Studies / technology: map the competency to at least one learning-path node.
18.18.4.e General Knowledge & Interdisciplinary Studies / technology: verify the competency can influence mastery without fabricating evidence.
18.18.4.f General Knowledge & Interdisciplinary Studies / technology: verify the path generator respects prerequisite ordering.
18.18.4.g General Knowledge & Interdisciplinary Studies / technology: verify the learner result contains a reason when this skill is prioritized.
18.18.4.h General Knowledge & Interdisciplinary Studies / technology: verify historical responses remain auditable.
18.18.4.i General Knowledge & Interdisciplinary Studies / technology: verify insufficient evidence is possible when coverage is inadequate.
18.18.4.j General Knowledge & Interdisciplinary Studies / technology: verify the generic engine, not a duplicate engine, handles execution.
18.18.5 General Knowledge & Interdisciplinary Studies / arts: define at least one atomic competency that can be observed independently.
18.18.5.a General Knowledge & Interdisciplinary Studies / arts: map the competency to a prerequisite-aware skill node.
18.18.5.b General Knowledge & Interdisciplinary Studies / arts: create diagnostic items whose metadata explicitly measures the intended construct.
18.18.5.c General Knowledge & Interdisciplinary Studies / arts: cover at least two meaningful difficulty bands.
18.18.5.d General Knowledge & Interdisciplinary Studies / arts: map the competency to at least one learning-path node.
18.18.5.e General Knowledge & Interdisciplinary Studies / arts: verify the competency can influence mastery without fabricating evidence.
18.18.5.f General Knowledge & Interdisciplinary Studies / arts: verify the path generator respects prerequisite ordering.
18.18.5.g General Knowledge & Interdisciplinary Studies / arts: verify the learner result contains a reason when this skill is prioritized.
18.18.5.h General Knowledge & Interdisciplinary Studies / arts: verify historical responses remain auditable.
18.18.5.i General Knowledge & Interdisciplinary Studies / arts: verify insufficient evidence is possible when coverage is inadequate.
18.18.5.j General Knowledge & Interdisciplinary Studies / arts: verify the generic engine, not a duplicate engine, handles execution.
18.18.6 General Knowledge & Interdisciplinary Studies / cross-domain reasoning: define at least one atomic competency that can be observed independently.
18.18.6.a General Knowledge & Interdisciplinary Studies / cross-domain reasoning: map the competency to a prerequisite-aware skill node.
18.18.6.b General Knowledge & Interdisciplinary Studies / cross-domain reasoning: create diagnostic items whose metadata explicitly measures the intended construct.
18.18.6.c General Knowledge & Interdisciplinary Studies / cross-domain reasoning: cover at least two meaningful difficulty bands.
18.18.6.d General Knowledge & Interdisciplinary Studies / cross-domain reasoning: map the competency to at least one learning-path node.
18.18.6.e General Knowledge & Interdisciplinary Studies / cross-domain reasoning: verify the competency can influence mastery without fabricating evidence.
18.18.6.f General Knowledge & Interdisciplinary Studies / cross-domain reasoning: verify the path generator respects prerequisite ordering.
18.18.6.g General Knowledge & Interdisciplinary Studies / cross-domain reasoning: verify the learner result contains a reason when this skill is prioritized.
18.18.6.h General Knowledge & Interdisciplinary Studies / cross-domain reasoning: verify historical responses remain auditable.
18.18.6.i General Knowledge & Interdisciplinary Studies / cross-domain reasoning: verify insufficient evidence is possible when coverage is inadequate.
18.18.6.j General Knowledge & Interdisciplinary Studies / cross-domain reasoning: verify the generic engine, not a duplicate engine, handles execution.
18.18.DOMAIN: General Knowledge & Interdisciplinary Studies must not be marked operational until its six primary skill areas above are executable end-to-end.
18.18.DOMAIN: General Knowledge & Interdisciplinary Studies coverage must be calculated from actual question/skill/path records.
18.18.DOMAIN: General Knowledge & Interdisciplinary Studies must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.18.DOMAIN: General Knowledge & Interdisciplinary Studies must have a diagnostic version identifier.
18.18.DOMAIN: General Knowledge & Interdisciplinary Studies must have at least one end-to-end automated test.
18.19.1 Geography / physical geography: define at least one atomic competency that can be observed independently.
18.19.1.a Geography / physical geography: map the competency to a prerequisite-aware skill node.
18.19.1.b Geography / physical geography: create diagnostic items whose metadata explicitly measures the intended construct.
18.19.1.c Geography / physical geography: cover at least two meaningful difficulty bands.
18.19.1.d Geography / physical geography: map the competency to at least one learning-path node.
18.19.1.e Geography / physical geography: verify the competency can influence mastery without fabricating evidence.
18.19.1.f Geography / physical geography: verify the path generator respects prerequisite ordering.
18.19.1.g Geography / physical geography: verify the learner result contains a reason when this skill is prioritized.
18.19.1.h Geography / physical geography: verify historical responses remain auditable.
18.19.1.i Geography / physical geography: verify insufficient evidence is possible when coverage is inadequate.
18.19.1.j Geography / physical geography: verify the generic engine, not a duplicate engine, handles execution.
18.19.2 Geography / human geography: define at least one atomic competency that can be observed independently.
18.19.2.a Geography / human geography: map the competency to a prerequisite-aware skill node.
18.19.2.b Geography / human geography: create diagnostic items whose metadata explicitly measures the intended construct.
18.19.2.c Geography / human geography: cover at least two meaningful difficulty bands.
18.19.2.d Geography / human geography: map the competency to at least one learning-path node.
18.19.2.e Geography / human geography: verify the competency can influence mastery without fabricating evidence.
18.19.2.f Geography / human geography: verify the path generator respects prerequisite ordering.
18.19.2.g Geography / human geography: verify the learner result contains a reason when this skill is prioritized.
18.19.2.h Geography / human geography: verify historical responses remain auditable.
18.19.2.i Geography / human geography: verify insufficient evidence is possible when coverage is inadequate.
18.19.2.j Geography / human geography: verify the generic engine, not a duplicate engine, handles execution.
18.19.3 Geography / cartography: define at least one atomic competency that can be observed independently.
18.19.3.a Geography / cartography: map the competency to a prerequisite-aware skill node.
18.19.3.b Geography / cartography: create diagnostic items whose metadata explicitly measures the intended construct.
18.19.3.c Geography / cartography: cover at least two meaningful difficulty bands.
18.19.3.d Geography / cartography: map the competency to at least one learning-path node.
18.19.3.e Geography / cartography: verify the competency can influence mastery without fabricating evidence.
18.19.3.f Geography / cartography: verify the path generator respects prerequisite ordering.
18.19.3.g Geography / cartography: verify the learner result contains a reason when this skill is prioritized.
18.19.3.h Geography / cartography: verify historical responses remain auditable.
18.19.3.i Geography / cartography: verify insufficient evidence is possible when coverage is inadequate.
18.19.3.j Geography / cartography: verify the generic engine, not a duplicate engine, handles execution.
18.19.4 Geography / GIS: define at least one atomic competency that can be observed independently.
18.19.4.a Geography / GIS: map the competency to a prerequisite-aware skill node.
18.19.4.b Geography / GIS: create diagnostic items whose metadata explicitly measures the intended construct.
18.19.4.c Geography / GIS: cover at least two meaningful difficulty bands.
18.19.4.d Geography / GIS: map the competency to at least one learning-path node.
18.19.4.e Geography / GIS: verify the competency can influence mastery without fabricating evidence.
18.19.4.f Geography / GIS: verify the path generator respects prerequisite ordering.
18.19.4.g Geography / GIS: verify the learner result contains a reason when this skill is prioritized.
18.19.4.h Geography / GIS: verify historical responses remain auditable.
18.19.4.i Geography / GIS: verify insufficient evidence is possible when coverage is inadequate.
18.19.4.j Geography / GIS: verify the generic engine, not a duplicate engine, handles execution.
18.19.5 Geography / climate: define at least one atomic competency that can be observed independently.
18.19.5.a Geography / climate: map the competency to a prerequisite-aware skill node.
18.19.5.b Geography / climate: create diagnostic items whose metadata explicitly measures the intended construct.
18.19.5.c Geography / climate: cover at least two meaningful difficulty bands.
18.19.5.d Geography / climate: map the competency to at least one learning-path node.
18.19.5.e Geography / climate: verify the competency can influence mastery without fabricating evidence.
18.19.5.f Geography / climate: verify the path generator respects prerequisite ordering.
18.19.5.g Geography / climate: verify the learner result contains a reason when this skill is prioritized.
18.19.5.h Geography / climate: verify historical responses remain auditable.
18.19.5.i Geography / climate: verify insufficient evidence is possible when coverage is inadequate.
18.19.5.j Geography / climate: verify the generic engine, not a duplicate engine, handles execution.
18.19.6 Geography / spatial analysis: define at least one atomic competency that can be observed independently.
18.19.6.a Geography / spatial analysis: map the competency to a prerequisite-aware skill node.
18.19.6.b Geography / spatial analysis: create diagnostic items whose metadata explicitly measures the intended construct.
18.19.6.c Geography / spatial analysis: cover at least two meaningful difficulty bands.
18.19.6.d Geography / spatial analysis: map the competency to at least one learning-path node.
18.19.6.e Geography / spatial analysis: verify the competency can influence mastery without fabricating evidence.
18.19.6.f Geography / spatial analysis: verify the path generator respects prerequisite ordering.
18.19.6.g Geography / spatial analysis: verify the learner result contains a reason when this skill is prioritized.
18.19.6.h Geography / spatial analysis: verify historical responses remain auditable.
18.19.6.i Geography / spatial analysis: verify insufficient evidence is possible when coverage is inadequate.
18.19.6.j Geography / spatial analysis: verify the generic engine, not a duplicate engine, handles execution.
18.19.DOMAIN: Geography must not be marked operational until its six primary skill areas above are executable end-to-end.
18.19.DOMAIN: Geography coverage must be calculated from actual question/skill/path records.
18.19.DOMAIN: Geography must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.19.DOMAIN: Geography must have a diagnostic version identifier.
18.19.DOMAIN: Geography must have at least one end-to-end automated test.
18.20.1 History / chronology: define at least one atomic competency that can be observed independently.
18.20.1.a History / chronology: map the competency to a prerequisite-aware skill node.
18.20.1.b History / chronology: create diagnostic items whose metadata explicitly measures the intended construct.
18.20.1.c History / chronology: cover at least two meaningful difficulty bands.
18.20.1.d History / chronology: map the competency to at least one learning-path node.
18.20.1.e History / chronology: verify the competency can influence mastery without fabricating evidence.
18.20.1.f History / chronology: verify the path generator respects prerequisite ordering.
18.20.1.g History / chronology: verify the learner result contains a reason when this skill is prioritized.
18.20.1.h History / chronology: verify historical responses remain auditable.
18.20.1.i History / chronology: verify insufficient evidence is possible when coverage is inadequate.
18.20.1.j History / chronology: verify the generic engine, not a duplicate engine, handles execution.
18.20.2 History / causation: define at least one atomic competency that can be observed independently.
18.20.2.a History / causation: map the competency to a prerequisite-aware skill node.
18.20.2.b History / causation: create diagnostic items whose metadata explicitly measures the intended construct.
18.20.2.c History / causation: cover at least two meaningful difficulty bands.
18.20.2.d History / causation: map the competency to at least one learning-path node.
18.20.2.e History / causation: verify the competency can influence mastery without fabricating evidence.
18.20.2.f History / causation: verify the path generator respects prerequisite ordering.
18.20.2.g History / causation: verify the learner result contains a reason when this skill is prioritized.
18.20.2.h History / causation: verify historical responses remain auditable.
18.20.2.i History / causation: verify insufficient evidence is possible when coverage is inadequate.
18.20.2.j History / causation: verify the generic engine, not a duplicate engine, handles execution.
18.20.3 History / source criticism: define at least one atomic competency that can be observed independently.
18.20.3.a History / source criticism: map the competency to a prerequisite-aware skill node.
18.20.3.b History / source criticism: create diagnostic items whose metadata explicitly measures the intended construct.
18.20.3.c History / source criticism: cover at least two meaningful difficulty bands.
18.20.3.d History / source criticism: map the competency to at least one learning-path node.
18.20.3.e History / source criticism: verify the competency can influence mastery without fabricating evidence.
18.20.3.f History / source criticism: verify the path generator respects prerequisite ordering.
18.20.3.g History / source criticism: verify the learner result contains a reason when this skill is prioritized.
18.20.3.h History / source criticism: verify historical responses remain auditable.
18.20.3.i History / source criticism: verify insufficient evidence is possible when coverage is inadequate.
18.20.3.j History / source criticism: verify the generic engine, not a duplicate engine, handles execution.
18.20.4 History / comparative history: define at least one atomic competency that can be observed independently.
18.20.4.a History / comparative history: map the competency to a prerequisite-aware skill node.
18.20.4.b History / comparative history: create diagnostic items whose metadata explicitly measures the intended construct.
18.20.4.c History / comparative history: cover at least two meaningful difficulty bands.
18.20.4.d History / comparative history: map the competency to at least one learning-path node.
18.20.4.e History / comparative history: verify the competency can influence mastery without fabricating evidence.
18.20.4.f History / comparative history: verify the path generator respects prerequisite ordering.
18.20.4.g History / comparative history: verify the learner result contains a reason when this skill is prioritized.
18.20.4.h History / comparative history: verify historical responses remain auditable.
18.20.4.i History / comparative history: verify insufficient evidence is possible when coverage is inadequate.
18.20.4.j History / comparative history: verify the generic engine, not a duplicate engine, handles execution.
18.20.5 History / political history: define at least one atomic competency that can be observed independently.
18.20.5.a History / political history: map the competency to a prerequisite-aware skill node.
18.20.5.b History / political history: create diagnostic items whose metadata explicitly measures the intended construct.
18.20.5.c History / political history: cover at least two meaningful difficulty bands.
18.20.5.d History / political history: map the competency to at least one learning-path node.
18.20.5.e History / political history: verify the competency can influence mastery without fabricating evidence.
18.20.5.f History / political history: verify the path generator respects prerequisite ordering.
18.20.5.g History / political history: verify the learner result contains a reason when this skill is prioritized.
18.20.5.h History / political history: verify historical responses remain auditable.
18.20.5.i History / political history: verify insufficient evidence is possible when coverage is inadequate.
18.20.5.j History / political history: verify the generic engine, not a duplicate engine, handles execution.
18.20.6 History / social history: define at least one atomic competency that can be observed independently.
18.20.6.a History / social history: map the competency to a prerequisite-aware skill node.
18.20.6.b History / social history: create diagnostic items whose metadata explicitly measures the intended construct.
18.20.6.c History / social history: cover at least two meaningful difficulty bands.
18.20.6.d History / social history: map the competency to at least one learning-path node.
18.20.6.e History / social history: verify the competency can influence mastery without fabricating evidence.
18.20.6.f History / social history: verify the path generator respects prerequisite ordering.
18.20.6.g History / social history: verify the learner result contains a reason when this skill is prioritized.
18.20.6.h History / social history: verify historical responses remain auditable.
18.20.6.i History / social history: verify insufficient evidence is possible when coverage is inadequate.
18.20.6.j History / social history: verify the generic engine, not a duplicate engine, handles execution.
18.20.DOMAIN: History must not be marked operational until its six primary skill areas above are executable end-to-end.
18.20.DOMAIN: History coverage must be calculated from actual question/skill/path records.
18.20.DOMAIN: History must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.20.DOMAIN: History must have a diagnostic version identifier.
18.20.DOMAIN: History must have at least one end-to-end automated test.
18.21.1 Languages & Linguistics / phonology: define at least one atomic competency that can be observed independently.
18.21.1.a Languages & Linguistics / phonology: map the competency to a prerequisite-aware skill node.
18.21.1.b Languages & Linguistics / phonology: create diagnostic items whose metadata explicitly measures the intended construct.
18.21.1.c Languages & Linguistics / phonology: cover at least two meaningful difficulty bands.
18.21.1.d Languages & Linguistics / phonology: map the competency to at least one learning-path node.
18.21.1.e Languages & Linguistics / phonology: verify the competency can influence mastery without fabricating evidence.
18.21.1.f Languages & Linguistics / phonology: verify the path generator respects prerequisite ordering.
18.21.1.g Languages & Linguistics / phonology: verify the learner result contains a reason when this skill is prioritized.
18.21.1.h Languages & Linguistics / phonology: verify historical responses remain auditable.
18.21.1.i Languages & Linguistics / phonology: verify insufficient evidence is possible when coverage is inadequate.
18.21.1.j Languages & Linguistics / phonology: verify the generic engine, not a duplicate engine, handles execution.
18.21.2 Languages & Linguistics / morphology: define at least one atomic competency that can be observed independently.
18.21.2.a Languages & Linguistics / morphology: map the competency to a prerequisite-aware skill node.
18.21.2.b Languages & Linguistics / morphology: create diagnostic items whose metadata explicitly measures the intended construct.
18.21.2.c Languages & Linguistics / morphology: cover at least two meaningful difficulty bands.
18.21.2.d Languages & Linguistics / morphology: map the competency to at least one learning-path node.
18.21.2.e Languages & Linguistics / morphology: verify the competency can influence mastery without fabricating evidence.
18.21.2.f Languages & Linguistics / morphology: verify the path generator respects prerequisite ordering.
18.21.2.g Languages & Linguistics / morphology: verify the learner result contains a reason when this skill is prioritized.
18.21.2.h Languages & Linguistics / morphology: verify historical responses remain auditable.
18.21.2.i Languages & Linguistics / morphology: verify insufficient evidence is possible when coverage is inadequate.
18.21.2.j Languages & Linguistics / morphology: verify the generic engine, not a duplicate engine, handles execution.
18.21.3 Languages & Linguistics / syntax: define at least one atomic competency that can be observed independently.
18.21.3.a Languages & Linguistics / syntax: map the competency to a prerequisite-aware skill node.
18.21.3.b Languages & Linguistics / syntax: create diagnostic items whose metadata explicitly measures the intended construct.
18.21.3.c Languages & Linguistics / syntax: cover at least two meaningful difficulty bands.
18.21.3.d Languages & Linguistics / syntax: map the competency to at least one learning-path node.
18.21.3.e Languages & Linguistics / syntax: verify the competency can influence mastery without fabricating evidence.
18.21.3.f Languages & Linguistics / syntax: verify the path generator respects prerequisite ordering.
18.21.3.g Languages & Linguistics / syntax: verify the learner result contains a reason when this skill is prioritized.
18.21.3.h Languages & Linguistics / syntax: verify historical responses remain auditable.
18.21.3.i Languages & Linguistics / syntax: verify insufficient evidence is possible when coverage is inadequate.
18.21.3.j Languages & Linguistics / syntax: verify the generic engine, not a duplicate engine, handles execution.
18.21.4 Languages & Linguistics / semantics: define at least one atomic competency that can be observed independently.
18.21.4.a Languages & Linguistics / semantics: map the competency to a prerequisite-aware skill node.
18.21.4.b Languages & Linguistics / semantics: create diagnostic items whose metadata explicitly measures the intended construct.
18.21.4.c Languages & Linguistics / semantics: cover at least two meaningful difficulty bands.
18.21.4.d Languages & Linguistics / semantics: map the competency to at least one learning-path node.
18.21.4.e Languages & Linguistics / semantics: verify the competency can influence mastery without fabricating evidence.
18.21.4.f Languages & Linguistics / semantics: verify the path generator respects prerequisite ordering.
18.21.4.g Languages & Linguistics / semantics: verify the learner result contains a reason when this skill is prioritized.
18.21.4.h Languages & Linguistics / semantics: verify historical responses remain auditable.
18.21.4.i Languages & Linguistics / semantics: verify insufficient evidence is possible when coverage is inadequate.
18.21.4.j Languages & Linguistics / semantics: verify the generic engine, not a duplicate engine, handles execution.
18.21.5 Languages & Linguistics / pragmatics: define at least one atomic competency that can be observed independently.
18.21.5.a Languages & Linguistics / pragmatics: map the competency to a prerequisite-aware skill node.
18.21.5.b Languages & Linguistics / pragmatics: create diagnostic items whose metadata explicitly measures the intended construct.
18.21.5.c Languages & Linguistics / pragmatics: cover at least two meaningful difficulty bands.
18.21.5.d Languages & Linguistics / pragmatics: map the competency to at least one learning-path node.
18.21.5.e Languages & Linguistics / pragmatics: verify the competency can influence mastery without fabricating evidence.
18.21.5.f Languages & Linguistics / pragmatics: verify the path generator respects prerequisite ordering.
18.21.5.g Languages & Linguistics / pragmatics: verify the learner result contains a reason when this skill is prioritized.
18.21.5.h Languages & Linguistics / pragmatics: verify historical responses remain auditable.
18.21.5.i Languages & Linguistics / pragmatics: verify insufficient evidence is possible when coverage is inadequate.
18.21.5.j Languages & Linguistics / pragmatics: verify the generic engine, not a duplicate engine, handles execution.
18.21.6 Languages & Linguistics / language production: define at least one atomic competency that can be observed independently.
18.21.6.a Languages & Linguistics / language production: map the competency to a prerequisite-aware skill node.
18.21.6.b Languages & Linguistics / language production: create diagnostic items whose metadata explicitly measures the intended construct.
18.21.6.c Languages & Linguistics / language production: cover at least two meaningful difficulty bands.
18.21.6.d Languages & Linguistics / language production: map the competency to at least one learning-path node.
18.21.6.e Languages & Linguistics / language production: verify the competency can influence mastery without fabricating evidence.
18.21.6.f Languages & Linguistics / language production: verify the path generator respects prerequisite ordering.
18.21.6.g Languages & Linguistics / language production: verify the learner result contains a reason when this skill is prioritized.
18.21.6.h Languages & Linguistics / language production: verify historical responses remain auditable.
18.21.6.i Languages & Linguistics / language production: verify insufficient evidence is possible when coverage is inadequate.
18.21.6.j Languages & Linguistics / language production: verify the generic engine, not a duplicate engine, handles execution.
18.21.DOMAIN: Languages & Linguistics must not be marked operational until its six primary skill areas above are executable end-to-end.
18.21.DOMAIN: Languages & Linguistics coverage must be calculated from actual question/skill/path records.
18.21.DOMAIN: Languages & Linguistics must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.21.DOMAIN: Languages & Linguistics must have a diagnostic version identifier.
18.21.DOMAIN: Languages & Linguistics must have at least one end-to-end automated test.
18.22.1 Law / legal rules: define at least one atomic competency that can be observed independently.
18.22.1.a Law / legal rules: map the competency to a prerequisite-aware skill node.
18.22.1.b Law / legal rules: create diagnostic items whose metadata explicitly measures the intended construct.
18.22.1.c Law / legal rules: cover at least two meaningful difficulty bands.
18.22.1.d Law / legal rules: map the competency to at least one learning-path node.
18.22.1.e Law / legal rules: verify the competency can influence mastery without fabricating evidence.
18.22.1.f Law / legal rules: verify the path generator respects prerequisite ordering.
18.22.1.g Law / legal rules: verify the learner result contains a reason when this skill is prioritized.
18.22.1.h Law / legal rules: verify historical responses remain auditable.
18.22.1.i Law / legal rules: verify insufficient evidence is possible when coverage is inadequate.
18.22.1.j Law / legal rules: verify the generic engine, not a duplicate engine, handles execution.
18.22.2 Law / case analysis: define at least one atomic competency that can be observed independently.
18.22.2.a Law / case analysis: map the competency to a prerequisite-aware skill node.
18.22.2.b Law / case analysis: create diagnostic items whose metadata explicitly measures the intended construct.
18.22.2.c Law / case analysis: cover at least two meaningful difficulty bands.
18.22.2.d Law / case analysis: map the competency to at least one learning-path node.
18.22.2.e Law / case analysis: verify the competency can influence mastery without fabricating evidence.
18.22.2.f Law / case analysis: verify the path generator respects prerequisite ordering.
18.22.2.g Law / case analysis: verify the learner result contains a reason when this skill is prioritized.
18.22.2.h Law / case analysis: verify historical responses remain auditable.
18.22.2.i Law / case analysis: verify insufficient evidence is possible when coverage is inadequate.
18.22.2.j Law / case analysis: verify the generic engine, not a duplicate engine, handles execution.
18.22.3 Law / statutory interpretation: define at least one atomic competency that can be observed independently.
18.22.3.a Law / statutory interpretation: map the competency to a prerequisite-aware skill node.
18.22.3.b Law / statutory interpretation: create diagnostic items whose metadata explicitly measures the intended construct.
18.22.3.c Law / statutory interpretation: cover at least two meaningful difficulty bands.
18.22.3.d Law / statutory interpretation: map the competency to at least one learning-path node.
18.22.3.e Law / statutory interpretation: verify the competency can influence mastery without fabricating evidence.
18.22.3.f Law / statutory interpretation: verify the path generator respects prerequisite ordering.
18.22.3.g Law / statutory interpretation: verify the learner result contains a reason when this skill is prioritized.
18.22.3.h Law / statutory interpretation: verify historical responses remain auditable.
18.22.3.i Law / statutory interpretation: verify insufficient evidence is possible when coverage is inadequate.
18.22.3.j Law / statutory interpretation: verify the generic engine, not a duplicate engine, handles execution.
18.22.4 Law / evidence: define at least one atomic competency that can be observed independently.
18.22.4.a Law / evidence: map the competency to a prerequisite-aware skill node.
18.22.4.b Law / evidence: create diagnostic items whose metadata explicitly measures the intended construct.
18.22.4.c Law / evidence: cover at least two meaningful difficulty bands.
18.22.4.d Law / evidence: map the competency to at least one learning-path node.
18.22.4.e Law / evidence: verify the competency can influence mastery without fabricating evidence.
18.22.4.f Law / evidence: verify the path generator respects prerequisite ordering.
18.22.4.g Law / evidence: verify the learner result contains a reason when this skill is prioritized.
18.22.4.h Law / evidence: verify historical responses remain auditable.
18.22.4.i Law / evidence: verify insufficient evidence is possible when coverage is inadequate.
18.22.4.j Law / evidence: verify the generic engine, not a duplicate engine, handles execution.
18.22.5 Law / reasoning: define at least one atomic competency that can be observed independently.
18.22.5.a Law / reasoning: map the competency to a prerequisite-aware skill node.
18.22.5.b Law / reasoning: create diagnostic items whose metadata explicitly measures the intended construct.
18.22.5.c Law / reasoning: cover at least two meaningful difficulty bands.
18.22.5.d Law / reasoning: map the competency to at least one learning-path node.
18.22.5.e Law / reasoning: verify the competency can influence mastery without fabricating evidence.
18.22.5.f Law / reasoning: verify the path generator respects prerequisite ordering.
18.22.5.g Law / reasoning: verify the learner result contains a reason when this skill is prioritized.
18.22.5.h Law / reasoning: verify historical responses remain auditable.
18.22.5.i Law / reasoning: verify insufficient evidence is possible when coverage is inadequate.
18.22.5.j Law / reasoning: verify the generic engine, not a duplicate engine, handles execution.
18.22.6 Law / argumentation: define at least one atomic competency that can be observed independently.
18.22.6.a Law / argumentation: map the competency to a prerequisite-aware skill node.
18.22.6.b Law / argumentation: create diagnostic items whose metadata explicitly measures the intended construct.
18.22.6.c Law / argumentation: cover at least two meaningful difficulty bands.
18.22.6.d Law / argumentation: map the competency to at least one learning-path node.
18.22.6.e Law / argumentation: verify the competency can influence mastery without fabricating evidence.
18.22.6.f Law / argumentation: verify the path generator respects prerequisite ordering.
18.22.6.g Law / argumentation: verify the learner result contains a reason when this skill is prioritized.
18.22.6.h Law / argumentation: verify historical responses remain auditable.
18.22.6.i Law / argumentation: verify insufficient evidence is possible when coverage is inadequate.
18.22.6.j Law / argumentation: verify the generic engine, not a duplicate engine, handles execution.
18.22.DOMAIN: Law must not be marked operational until its six primary skill areas above are executable end-to-end.
18.22.DOMAIN: Law coverage must be calculated from actual question/skill/path records.
18.22.DOMAIN: Law must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.22.DOMAIN: Law must have a diagnostic version identifier.
18.22.DOMAIN: Law must have at least one end-to-end automated test.
18.23.1 Literature & Writing / close reading: define at least one atomic competency that can be observed independently.
18.23.1.a Literature & Writing / close reading: map the competency to a prerequisite-aware skill node.
18.23.1.b Literature & Writing / close reading: create diagnostic items whose metadata explicitly measures the intended construct.
18.23.1.c Literature & Writing / close reading: cover at least two meaningful difficulty bands.
18.23.1.d Literature & Writing / close reading: map the competency to at least one learning-path node.
18.23.1.e Literature & Writing / close reading: verify the competency can influence mastery without fabricating evidence.
18.23.1.f Literature & Writing / close reading: verify the path generator respects prerequisite ordering.
18.23.1.g Literature & Writing / close reading: verify the learner result contains a reason when this skill is prioritized.
18.23.1.h Literature & Writing / close reading: verify historical responses remain auditable.
18.23.1.i Literature & Writing / close reading: verify insufficient evidence is possible when coverage is inadequate.
18.23.1.j Literature & Writing / close reading: verify the generic engine, not a duplicate engine, handles execution.
18.23.2 Literature & Writing / literary analysis: define at least one atomic competency that can be observed independently.
18.23.2.a Literature & Writing / literary analysis: map the competency to a prerequisite-aware skill node.
18.23.2.b Literature & Writing / literary analysis: create diagnostic items whose metadata explicitly measures the intended construct.
18.23.2.c Literature & Writing / literary analysis: cover at least two meaningful difficulty bands.
18.23.2.d Literature & Writing / literary analysis: map the competency to at least one learning-path node.
18.23.2.e Literature & Writing / literary analysis: verify the competency can influence mastery without fabricating evidence.
18.23.2.f Literature & Writing / literary analysis: verify the path generator respects prerequisite ordering.
18.23.2.g Literature & Writing / literary analysis: verify the learner result contains a reason when this skill is prioritized.
18.23.2.h Literature & Writing / literary analysis: verify historical responses remain auditable.
18.23.2.i Literature & Writing / literary analysis: verify insufficient evidence is possible when coverage is inadequate.
18.23.2.j Literature & Writing / literary analysis: verify the generic engine, not a duplicate engine, handles execution.
18.23.3 Literature & Writing / argumentation: define at least one atomic competency that can be observed independently.
18.23.3.a Literature & Writing / argumentation: map the competency to a prerequisite-aware skill node.
18.23.3.b Literature & Writing / argumentation: create diagnostic items whose metadata explicitly measures the intended construct.
18.23.3.c Literature & Writing / argumentation: cover at least two meaningful difficulty bands.
18.23.3.d Literature & Writing / argumentation: map the competency to at least one learning-path node.
18.23.3.e Literature & Writing / argumentation: verify the competency can influence mastery without fabricating evidence.
18.23.3.f Literature & Writing / argumentation: verify the path generator respects prerequisite ordering.
18.23.3.g Literature & Writing / argumentation: verify the learner result contains a reason when this skill is prioritized.
18.23.3.h Literature & Writing / argumentation: verify historical responses remain auditable.
18.23.3.i Literature & Writing / argumentation: verify insufficient evidence is possible when coverage is inadequate.
18.23.3.j Literature & Writing / argumentation: verify the generic engine, not a duplicate engine, handles execution.
18.23.4 Literature & Writing / composition: define at least one atomic competency that can be observed independently.
18.23.4.a Literature & Writing / composition: map the competency to a prerequisite-aware skill node.
18.23.4.b Literature & Writing / composition: create diagnostic items whose metadata explicitly measures the intended construct.
18.23.4.c Literature & Writing / composition: cover at least two meaningful difficulty bands.
18.23.4.d Literature & Writing / composition: map the competency to at least one learning-path node.
18.23.4.e Literature & Writing / composition: verify the competency can influence mastery without fabricating evidence.
18.23.4.f Literature & Writing / composition: verify the path generator respects prerequisite ordering.
18.23.4.g Literature & Writing / composition: verify the learner result contains a reason when this skill is prioritized.
18.23.4.h Literature & Writing / composition: verify historical responses remain auditable.
18.23.4.i Literature & Writing / composition: verify insufficient evidence is possible when coverage is inadequate.
18.23.4.j Literature & Writing / composition: verify the generic engine, not a duplicate engine, handles execution.
18.23.5 Literature & Writing / style: define at least one atomic competency that can be observed independently.
18.23.5.a Literature & Writing / style: map the competency to a prerequisite-aware skill node.
18.23.5.b Literature & Writing / style: create diagnostic items whose metadata explicitly measures the intended construct.
18.23.5.c Literature & Writing / style: cover at least two meaningful difficulty bands.
18.23.5.d Literature & Writing / style: map the competency to at least one learning-path node.
18.23.5.e Literature & Writing / style: verify the competency can influence mastery without fabricating evidence.
18.23.5.f Literature & Writing / style: verify the path generator respects prerequisite ordering.
18.23.5.g Literature & Writing / style: verify the learner result contains a reason when this skill is prioritized.
18.23.5.h Literature & Writing / style: verify historical responses remain auditable.
18.23.5.i Literature & Writing / style: verify insufficient evidence is possible when coverage is inadequate.
18.23.5.j Literature & Writing / style: verify the generic engine, not a duplicate engine, handles execution.
18.23.6 Literature & Writing / revision: define at least one atomic competency that can be observed independently.
18.23.6.a Literature & Writing / revision: map the competency to a prerequisite-aware skill node.
18.23.6.b Literature & Writing / revision: create diagnostic items whose metadata explicitly measures the intended construct.
18.23.6.c Literature & Writing / revision: cover at least two meaningful difficulty bands.
18.23.6.d Literature & Writing / revision: map the competency to at least one learning-path node.
18.23.6.e Literature & Writing / revision: verify the competency can influence mastery without fabricating evidence.
18.23.6.f Literature & Writing / revision: verify the path generator respects prerequisite ordering.
18.23.6.g Literature & Writing / revision: verify the learner result contains a reason when this skill is prioritized.
18.23.6.h Literature & Writing / revision: verify historical responses remain auditable.
18.23.6.i Literature & Writing / revision: verify insufficient evidence is possible when coverage is inadequate.
18.23.6.j Literature & Writing / revision: verify the generic engine, not a duplicate engine, handles execution.
18.23.DOMAIN: Literature & Writing must not be marked operational until its six primary skill areas above are executable end-to-end.
18.23.DOMAIN: Literature & Writing coverage must be calculated from actual question/skill/path records.
18.23.DOMAIN: Literature & Writing must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.23.DOMAIN: Literature & Writing must have a diagnostic version identifier.
18.23.DOMAIN: Literature & Writing must have at least one end-to-end automated test.
18.24.1 Manufacturing & Industrial Technology / materials: define at least one atomic competency that can be observed independently.
18.24.1.a Manufacturing & Industrial Technology / materials: map the competency to a prerequisite-aware skill node.
18.24.1.b Manufacturing & Industrial Technology / materials: create diagnostic items whose metadata explicitly measures the intended construct.
18.24.1.c Manufacturing & Industrial Technology / materials: cover at least two meaningful difficulty bands.
18.24.1.d Manufacturing & Industrial Technology / materials: map the competency to at least one learning-path node.
18.24.1.e Manufacturing & Industrial Technology / materials: verify the competency can influence mastery without fabricating evidence.
18.24.1.f Manufacturing & Industrial Technology / materials: verify the path generator respects prerequisite ordering.
18.24.1.g Manufacturing & Industrial Technology / materials: verify the learner result contains a reason when this skill is prioritized.
18.24.1.h Manufacturing & Industrial Technology / materials: verify historical responses remain auditable.
18.24.1.i Manufacturing & Industrial Technology / materials: verify insufficient evidence is possible when coverage is inadequate.
18.24.1.j Manufacturing & Industrial Technology / materials: verify the generic engine, not a duplicate engine, handles execution.
18.24.2 Manufacturing & Industrial Technology / machining: define at least one atomic competency that can be observed independently.
18.24.2.a Manufacturing & Industrial Technology / machining: map the competency to a prerequisite-aware skill node.
18.24.2.b Manufacturing & Industrial Technology / machining: create diagnostic items whose metadata explicitly measures the intended construct.
18.24.2.c Manufacturing & Industrial Technology / machining: cover at least two meaningful difficulty bands.
18.24.2.d Manufacturing & Industrial Technology / machining: map the competency to at least one learning-path node.
18.24.2.e Manufacturing & Industrial Technology / machining: verify the competency can influence mastery without fabricating evidence.
18.24.2.f Manufacturing & Industrial Technology / machining: verify the path generator respects prerequisite ordering.
18.24.2.g Manufacturing & Industrial Technology / machining: verify the learner result contains a reason when this skill is prioritized.
18.24.2.h Manufacturing & Industrial Technology / machining: verify historical responses remain auditable.
18.24.2.i Manufacturing & Industrial Technology / machining: verify insufficient evidence is possible when coverage is inadequate.
18.24.2.j Manufacturing & Industrial Technology / machining: verify the generic engine, not a duplicate engine, handles execution.
18.24.3 Manufacturing & Industrial Technology / manufacturing processes: define at least one atomic competency that can be observed independently.
18.24.3.a Manufacturing & Industrial Technology / manufacturing processes: map the competency to a prerequisite-aware skill node.
18.24.3.b Manufacturing & Industrial Technology / manufacturing processes: create diagnostic items whose metadata explicitly measures the intended construct.
18.24.3.c Manufacturing & Industrial Technology / manufacturing processes: cover at least two meaningful difficulty bands.
18.24.3.d Manufacturing & Industrial Technology / manufacturing processes: map the competency to at least one learning-path node.
18.24.3.e Manufacturing & Industrial Technology / manufacturing processes: verify the competency can influence mastery without fabricating evidence.
18.24.3.f Manufacturing & Industrial Technology / manufacturing processes: verify the path generator respects prerequisite ordering.
18.24.3.g Manufacturing & Industrial Technology / manufacturing processes: verify the learner result contains a reason when this skill is prioritized.
18.24.3.h Manufacturing & Industrial Technology / manufacturing processes: verify historical responses remain auditable.
18.24.3.i Manufacturing & Industrial Technology / manufacturing processes: verify insufficient evidence is possible when coverage is inadequate.
18.24.3.j Manufacturing & Industrial Technology / manufacturing processes: verify the generic engine, not a duplicate engine, handles execution.
18.24.4 Manufacturing & Industrial Technology / quality control: define at least one atomic competency that can be observed independently.
18.24.4.a Manufacturing & Industrial Technology / quality control: map the competency to a prerequisite-aware skill node.
18.24.4.b Manufacturing & Industrial Technology / quality control: create diagnostic items whose metadata explicitly measures the intended construct.
18.24.4.c Manufacturing & Industrial Technology / quality control: cover at least two meaningful difficulty bands.
18.24.4.d Manufacturing & Industrial Technology / quality control: map the competency to at least one learning-path node.
18.24.4.e Manufacturing & Industrial Technology / quality control: verify the competency can influence mastery without fabricating evidence.
18.24.4.f Manufacturing & Industrial Technology / quality control: verify the path generator respects prerequisite ordering.
18.24.4.g Manufacturing & Industrial Technology / quality control: verify the learner result contains a reason when this skill is prioritized.
18.24.4.h Manufacturing & Industrial Technology / quality control: verify historical responses remain auditable.
18.24.4.i Manufacturing & Industrial Technology / quality control: verify insufficient evidence is possible when coverage is inadequate.
18.24.4.j Manufacturing & Industrial Technology / quality control: verify the generic engine, not a duplicate engine, handles execution.
18.24.5 Manufacturing & Industrial Technology / automation: define at least one atomic competency that can be observed independently.
18.24.5.a Manufacturing & Industrial Technology / automation: map the competency to a prerequisite-aware skill node.
18.24.5.b Manufacturing & Industrial Technology / automation: create diagnostic items whose metadata explicitly measures the intended construct.
18.24.5.c Manufacturing & Industrial Technology / automation: cover at least two meaningful difficulty bands.
18.24.5.d Manufacturing & Industrial Technology / automation: map the competency to at least one learning-path node.
18.24.5.e Manufacturing & Industrial Technology / automation: verify the competency can influence mastery without fabricating evidence.
18.24.5.f Manufacturing & Industrial Technology / automation: verify the path generator respects prerequisite ordering.
18.24.5.g Manufacturing & Industrial Technology / automation: verify the learner result contains a reason when this skill is prioritized.
18.24.5.h Manufacturing & Industrial Technology / automation: verify historical responses remain auditable.
18.24.5.i Manufacturing & Industrial Technology / automation: verify insufficient evidence is possible when coverage is inadequate.
18.24.5.j Manufacturing & Industrial Technology / automation: verify the generic engine, not a duplicate engine, handles execution.
18.24.6 Manufacturing & Industrial Technology / production systems: define at least one atomic competency that can be observed independently.
18.24.6.a Manufacturing & Industrial Technology / production systems: map the competency to a prerequisite-aware skill node.
18.24.6.b Manufacturing & Industrial Technology / production systems: create diagnostic items whose metadata explicitly measures the intended construct.
18.24.6.c Manufacturing & Industrial Technology / production systems: cover at least two meaningful difficulty bands.
18.24.6.d Manufacturing & Industrial Technology / production systems: map the competency to at least one learning-path node.
18.24.6.e Manufacturing & Industrial Technology / production systems: verify the competency can influence mastery without fabricating evidence.
18.24.6.f Manufacturing & Industrial Technology / production systems: verify the path generator respects prerequisite ordering.
18.24.6.g Manufacturing & Industrial Technology / production systems: verify the learner result contains a reason when this skill is prioritized.
18.24.6.h Manufacturing & Industrial Technology / production systems: verify historical responses remain auditable.
18.24.6.i Manufacturing & Industrial Technology / production systems: verify insufficient evidence is possible when coverage is inadequate.
18.24.6.j Manufacturing & Industrial Technology / production systems: verify the generic engine, not a duplicate engine, handles execution.
18.24.DOMAIN: Manufacturing & Industrial Technology must not be marked operational until its six primary skill areas above are executable end-to-end.
18.24.DOMAIN: Manufacturing & Industrial Technology coverage must be calculated from actual question/skill/path records.
18.24.DOMAIN: Manufacturing & Industrial Technology must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.24.DOMAIN: Manufacturing & Industrial Technology must have a diagnostic version identifier.
18.24.DOMAIN: Manufacturing & Industrial Technology must have at least one end-to-end automated test.
18.25.1 Marketing / consumer behavior: define at least one atomic competency that can be observed independently.
18.25.1.a Marketing / consumer behavior: map the competency to a prerequisite-aware skill node.
18.25.1.b Marketing / consumer behavior: create diagnostic items whose metadata explicitly measures the intended construct.
18.25.1.c Marketing / consumer behavior: cover at least two meaningful difficulty bands.
18.25.1.d Marketing / consumer behavior: map the competency to at least one learning-path node.
18.25.1.e Marketing / consumer behavior: verify the competency can influence mastery without fabricating evidence.
18.25.1.f Marketing / consumer behavior: verify the path generator respects prerequisite ordering.
18.25.1.g Marketing / consumer behavior: verify the learner result contains a reason when this skill is prioritized.
18.25.1.h Marketing / consumer behavior: verify historical responses remain auditable.
18.25.1.i Marketing / consumer behavior: verify insufficient evidence is possible when coverage is inadequate.
18.25.1.j Marketing / consumer behavior: verify the generic engine, not a duplicate engine, handles execution.
18.25.2 Marketing / market research: define at least one atomic competency that can be observed independently.
18.25.2.a Marketing / market research: map the competency to a prerequisite-aware skill node.
18.25.2.b Marketing / market research: create diagnostic items whose metadata explicitly measures the intended construct.
18.25.2.c Marketing / market research: cover at least two meaningful difficulty bands.
18.25.2.d Marketing / market research: map the competency to at least one learning-path node.
18.25.2.e Marketing / market research: verify the competency can influence mastery without fabricating evidence.
18.25.2.f Marketing / market research: verify the path generator respects prerequisite ordering.
18.25.2.g Marketing / market research: verify the learner result contains a reason when this skill is prioritized.
18.25.2.h Marketing / market research: verify historical responses remain auditable.
18.25.2.i Marketing / market research: verify insufficient evidence is possible when coverage is inadequate.
18.25.2.j Marketing / market research: verify the generic engine, not a duplicate engine, handles execution.
18.25.3 Marketing / segmentation: define at least one atomic competency that can be observed independently.
18.25.3.a Marketing / segmentation: map the competency to a prerequisite-aware skill node.
18.25.3.b Marketing / segmentation: create diagnostic items whose metadata explicitly measures the intended construct.
18.25.3.c Marketing / segmentation: cover at least two meaningful difficulty bands.
18.25.3.d Marketing / segmentation: map the competency to at least one learning-path node.
18.25.3.e Marketing / segmentation: verify the competency can influence mastery without fabricating evidence.
18.25.3.f Marketing / segmentation: verify the path generator respects prerequisite ordering.
18.25.3.g Marketing / segmentation: verify the learner result contains a reason when this skill is prioritized.
18.25.3.h Marketing / segmentation: verify historical responses remain auditable.
18.25.3.i Marketing / segmentation: verify insufficient evidence is possible when coverage is inadequate.
18.25.3.j Marketing / segmentation: verify the generic engine, not a duplicate engine, handles execution.
18.25.4 Marketing / positioning: define at least one atomic competency that can be observed independently.
18.25.4.a Marketing / positioning: map the competency to a prerequisite-aware skill node.
18.25.4.b Marketing / positioning: create diagnostic items whose metadata explicitly measures the intended construct.
18.25.4.c Marketing / positioning: cover at least two meaningful difficulty bands.
18.25.4.d Marketing / positioning: map the competency to at least one learning-path node.
18.25.4.e Marketing / positioning: verify the competency can influence mastery without fabricating evidence.
18.25.4.f Marketing / positioning: verify the path generator respects prerequisite ordering.
18.25.4.g Marketing / positioning: verify the learner result contains a reason when this skill is prioritized.
18.25.4.h Marketing / positioning: verify historical responses remain auditable.
18.25.4.i Marketing / positioning: verify insufficient evidence is possible when coverage is inadequate.
18.25.4.j Marketing / positioning: verify the generic engine, not a duplicate engine, handles execution.
18.25.5 Marketing / branding: define at least one atomic competency that can be observed independently.
18.25.5.a Marketing / branding: map the competency to a prerequisite-aware skill node.
18.25.5.b Marketing / branding: create diagnostic items whose metadata explicitly measures the intended construct.
18.25.5.c Marketing / branding: cover at least two meaningful difficulty bands.
18.25.5.d Marketing / branding: map the competency to at least one learning-path node.
18.25.5.e Marketing / branding: verify the competency can influence mastery without fabricating evidence.
18.25.5.f Marketing / branding: verify the path generator respects prerequisite ordering.
18.25.5.g Marketing / branding: verify the learner result contains a reason when this skill is prioritized.
18.25.5.h Marketing / branding: verify historical responses remain auditable.
18.25.5.i Marketing / branding: verify insufficient evidence is possible when coverage is inadequate.
18.25.5.j Marketing / branding: verify the generic engine, not a duplicate engine, handles execution.
18.25.6 Marketing / analytics: define at least one atomic competency that can be observed independently.
18.25.6.a Marketing / analytics: map the competency to a prerequisite-aware skill node.
18.25.6.b Marketing / analytics: create diagnostic items whose metadata explicitly measures the intended construct.
18.25.6.c Marketing / analytics: cover at least two meaningful difficulty bands.
18.25.6.d Marketing / analytics: map the competency to at least one learning-path node.
18.25.6.e Marketing / analytics: verify the competency can influence mastery without fabricating evidence.
18.25.6.f Marketing / analytics: verify the path generator respects prerequisite ordering.
18.25.6.g Marketing / analytics: verify the learner result contains a reason when this skill is prioritized.
18.25.6.h Marketing / analytics: verify historical responses remain auditable.
18.25.6.i Marketing / analytics: verify insufficient evidence is possible when coverage is inadequate.
18.25.6.j Marketing / analytics: verify the generic engine, not a duplicate engine, handles execution.
18.25.DOMAIN: Marketing must not be marked operational until its six primary skill areas above are executable end-to-end.
18.25.DOMAIN: Marketing coverage must be calculated from actual question/skill/path records.
18.25.DOMAIN: Marketing must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.25.DOMAIN: Marketing must have a diagnostic version identifier.
18.25.DOMAIN: Marketing must have at least one end-to-end automated test.
18.26.1 Mathematics / arithmetic: define at least one atomic competency that can be observed independently.
18.26.1.a Mathematics / arithmetic: map the competency to a prerequisite-aware skill node.
18.26.1.b Mathematics / arithmetic: create diagnostic items whose metadata explicitly measures the intended construct.
18.26.1.c Mathematics / arithmetic: cover at least two meaningful difficulty bands.
18.26.1.d Mathematics / arithmetic: map the competency to at least one learning-path node.
18.26.1.e Mathematics / arithmetic: verify the competency can influence mastery without fabricating evidence.
18.26.1.f Mathematics / arithmetic: verify the path generator respects prerequisite ordering.
18.26.1.g Mathematics / arithmetic: verify the learner result contains a reason when this skill is prioritized.
18.26.1.h Mathematics / arithmetic: verify historical responses remain auditable.
18.26.1.i Mathematics / arithmetic: verify insufficient evidence is possible when coverage is inadequate.
18.26.1.j Mathematics / arithmetic: verify the generic engine, not a duplicate engine, handles execution.
18.26.2 Mathematics / algebra: define at least one atomic competency that can be observed independently.
18.26.2.a Mathematics / algebra: map the competency to a prerequisite-aware skill node.
18.26.2.b Mathematics / algebra: create diagnostic items whose metadata explicitly measures the intended construct.
18.26.2.c Mathematics / algebra: cover at least two meaningful difficulty bands.
18.26.2.d Mathematics / algebra: map the competency to at least one learning-path node.
18.26.2.e Mathematics / algebra: verify the competency can influence mastery without fabricating evidence.
18.26.2.f Mathematics / algebra: verify the path generator respects prerequisite ordering.
18.26.2.g Mathematics / algebra: verify the learner result contains a reason when this skill is prioritized.
18.26.2.h Mathematics / algebra: verify historical responses remain auditable.
18.26.2.i Mathematics / algebra: verify insufficient evidence is possible when coverage is inadequate.
18.26.2.j Mathematics / algebra: verify the generic engine, not a duplicate engine, handles execution.
18.26.3 Mathematics / geometry: define at least one atomic competency that can be observed independently.
18.26.3.a Mathematics / geometry: map the competency to a prerequisite-aware skill node.
18.26.3.b Mathematics / geometry: create diagnostic items whose metadata explicitly measures the intended construct.
18.26.3.c Mathematics / geometry: cover at least two meaningful difficulty bands.
18.26.3.d Mathematics / geometry: map the competency to at least one learning-path node.
18.26.3.e Mathematics / geometry: verify the competency can influence mastery without fabricating evidence.
18.26.3.f Mathematics / geometry: verify the path generator respects prerequisite ordering.
18.26.3.g Mathematics / geometry: verify the learner result contains a reason when this skill is prioritized.
18.26.3.h Mathematics / geometry: verify historical responses remain auditable.
18.26.3.i Mathematics / geometry: verify insufficient evidence is possible when coverage is inadequate.
18.26.3.j Mathematics / geometry: verify the generic engine, not a duplicate engine, handles execution.
18.26.4 Mathematics / functions: define at least one atomic competency that can be observed independently.
18.26.4.a Mathematics / functions: map the competency to a prerequisite-aware skill node.
18.26.4.b Mathematics / functions: create diagnostic items whose metadata explicitly measures the intended construct.
18.26.4.c Mathematics / functions: cover at least two meaningful difficulty bands.
18.26.4.d Mathematics / functions: map the competency to at least one learning-path node.
18.26.4.e Mathematics / functions: verify the competency can influence mastery without fabricating evidence.
18.26.4.f Mathematics / functions: verify the path generator respects prerequisite ordering.
18.26.4.g Mathematics / functions: verify the learner result contains a reason when this skill is prioritized.
18.26.4.h Mathematics / functions: verify historical responses remain auditable.
18.26.4.i Mathematics / functions: verify insufficient evidence is possible when coverage is inadequate.
18.26.4.j Mathematics / functions: verify the generic engine, not a duplicate engine, handles execution.
18.26.5 Mathematics / probability: define at least one atomic competency that can be observed independently.
18.26.5.a Mathematics / probability: map the competency to a prerequisite-aware skill node.
18.26.5.b Mathematics / probability: create diagnostic items whose metadata explicitly measures the intended construct.
18.26.5.c Mathematics / probability: cover at least two meaningful difficulty bands.
18.26.5.d Mathematics / probability: map the competency to at least one learning-path node.
18.26.5.e Mathematics / probability: verify the competency can influence mastery without fabricating evidence.
18.26.5.f Mathematics / probability: verify the path generator respects prerequisite ordering.
18.26.5.g Mathematics / probability: verify the learner result contains a reason when this skill is prioritized.
18.26.5.h Mathematics / probability: verify historical responses remain auditable.
18.26.5.i Mathematics / probability: verify insufficient evidence is possible when coverage is inadequate.
18.26.5.j Mathematics / probability: verify the generic engine, not a duplicate engine, handles execution.
18.26.6 Mathematics / proof and reasoning: define at least one atomic competency that can be observed independently.
18.26.6.a Mathematics / proof and reasoning: map the competency to a prerequisite-aware skill node.
18.26.6.b Mathematics / proof and reasoning: create diagnostic items whose metadata explicitly measures the intended construct.
18.26.6.c Mathematics / proof and reasoning: cover at least two meaningful difficulty bands.
18.26.6.d Mathematics / proof and reasoning: map the competency to at least one learning-path node.
18.26.6.e Mathematics / proof and reasoning: verify the competency can influence mastery without fabricating evidence.
18.26.6.f Mathematics / proof and reasoning: verify the path generator respects prerequisite ordering.
18.26.6.g Mathematics / proof and reasoning: verify the learner result contains a reason when this skill is prioritized.
18.26.6.h Mathematics / proof and reasoning: verify historical responses remain auditable.
18.26.6.i Mathematics / proof and reasoning: verify insufficient evidence is possible when coverage is inadequate.
18.26.6.j Mathematics / proof and reasoning: verify the generic engine, not a duplicate engine, handles execution.
18.26.DOMAIN: Mathematics must not be marked operational until its six primary skill areas above are executable end-to-end.
18.26.DOMAIN: Mathematics coverage must be calculated from actual question/skill/path records.
18.26.DOMAIN: Mathematics must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.26.DOMAIN: Mathematics must have a diagnostic version identifier.
18.26.DOMAIN: Mathematics must have at least one end-to-end automated test.
18.27.1 Mechanical Engineering / statics: define at least one atomic competency that can be observed independently.
18.27.1.a Mechanical Engineering / statics: map the competency to a prerequisite-aware skill node.
18.27.1.b Mechanical Engineering / statics: create diagnostic items whose metadata explicitly measures the intended construct.
18.27.1.c Mechanical Engineering / statics: cover at least two meaningful difficulty bands.
18.27.1.d Mechanical Engineering / statics: map the competency to at least one learning-path node.
18.27.1.e Mechanical Engineering / statics: verify the competency can influence mastery without fabricating evidence.
18.27.1.f Mechanical Engineering / statics: verify the path generator respects prerequisite ordering.
18.27.1.g Mechanical Engineering / statics: verify the learner result contains a reason when this skill is prioritized.
18.27.1.h Mechanical Engineering / statics: verify historical responses remain auditable.
18.27.1.i Mechanical Engineering / statics: verify insufficient evidence is possible when coverage is inadequate.
18.27.1.j Mechanical Engineering / statics: verify the generic engine, not a duplicate engine, handles execution.
18.27.2 Mechanical Engineering / dynamics: define at least one atomic competency that can be observed independently.
18.27.2.a Mechanical Engineering / dynamics: map the competency to a prerequisite-aware skill node.
18.27.2.b Mechanical Engineering / dynamics: create diagnostic items whose metadata explicitly measures the intended construct.
18.27.2.c Mechanical Engineering / dynamics: cover at least two meaningful difficulty bands.
18.27.2.d Mechanical Engineering / dynamics: map the competency to at least one learning-path node.
18.27.2.e Mechanical Engineering / dynamics: verify the competency can influence mastery without fabricating evidence.
18.27.2.f Mechanical Engineering / dynamics: verify the path generator respects prerequisite ordering.
18.27.2.g Mechanical Engineering / dynamics: verify the learner result contains a reason when this skill is prioritized.
18.27.2.h Mechanical Engineering / dynamics: verify historical responses remain auditable.
18.27.2.i Mechanical Engineering / dynamics: verify insufficient evidence is possible when coverage is inadequate.
18.27.2.j Mechanical Engineering / dynamics: verify the generic engine, not a duplicate engine, handles execution.
18.27.3 Mechanical Engineering / mechanics of materials: define at least one atomic competency that can be observed independently.
18.27.3.a Mechanical Engineering / mechanics of materials: map the competency to a prerequisite-aware skill node.
18.27.3.b Mechanical Engineering / mechanics of materials: create diagnostic items whose metadata explicitly measures the intended construct.
18.27.3.c Mechanical Engineering / mechanics of materials: cover at least two meaningful difficulty bands.
18.27.3.d Mechanical Engineering / mechanics of materials: map the competency to at least one learning-path node.
18.27.3.e Mechanical Engineering / mechanics of materials: verify the competency can influence mastery without fabricating evidence.
18.27.3.f Mechanical Engineering / mechanics of materials: verify the path generator respects prerequisite ordering.
18.27.3.g Mechanical Engineering / mechanics of materials: verify the learner result contains a reason when this skill is prioritized.
18.27.3.h Mechanical Engineering / mechanics of materials: verify historical responses remain auditable.
18.27.3.i Mechanical Engineering / mechanics of materials: verify insufficient evidence is possible when coverage is inadequate.
18.27.3.j Mechanical Engineering / mechanics of materials: verify the generic engine, not a duplicate engine, handles execution.
18.27.4 Mechanical Engineering / thermodynamics: define at least one atomic competency that can be observed independently.
18.27.4.a Mechanical Engineering / thermodynamics: map the competency to a prerequisite-aware skill node.
18.27.4.b Mechanical Engineering / thermodynamics: create diagnostic items whose metadata explicitly measures the intended construct.
18.27.4.c Mechanical Engineering / thermodynamics: cover at least two meaningful difficulty bands.
18.27.4.d Mechanical Engineering / thermodynamics: map the competency to at least one learning-path node.
18.27.4.e Mechanical Engineering / thermodynamics: verify the competency can influence mastery without fabricating evidence.
18.27.4.f Mechanical Engineering / thermodynamics: verify the path generator respects prerequisite ordering.
18.27.4.g Mechanical Engineering / thermodynamics: verify the learner result contains a reason when this skill is prioritized.
18.27.4.h Mechanical Engineering / thermodynamics: verify historical responses remain auditable.
18.27.4.i Mechanical Engineering / thermodynamics: verify insufficient evidence is possible when coverage is inadequate.
18.27.4.j Mechanical Engineering / thermodynamics: verify the generic engine, not a duplicate engine, handles execution.
18.27.5 Mechanical Engineering / fluids: define at least one atomic competency that can be observed independently.
18.27.5.a Mechanical Engineering / fluids: map the competency to a prerequisite-aware skill node.
18.27.5.b Mechanical Engineering / fluids: create diagnostic items whose metadata explicitly measures the intended construct.
18.27.5.c Mechanical Engineering / fluids: cover at least two meaningful difficulty bands.
18.27.5.d Mechanical Engineering / fluids: map the competency to at least one learning-path node.
18.27.5.e Mechanical Engineering / fluids: verify the competency can influence mastery without fabricating evidence.
18.27.5.f Mechanical Engineering / fluids: verify the path generator respects prerequisite ordering.
18.27.5.g Mechanical Engineering / fluids: verify the learner result contains a reason when this skill is prioritized.
18.27.5.h Mechanical Engineering / fluids: verify historical responses remain auditable.
18.27.5.i Mechanical Engineering / fluids: verify insufficient evidence is possible when coverage is inadequate.
18.27.5.j Mechanical Engineering / fluids: verify the generic engine, not a duplicate engine, handles execution.
18.27.6 Mechanical Engineering / machine design: define at least one atomic competency that can be observed independently.
18.27.6.a Mechanical Engineering / machine design: map the competency to a prerequisite-aware skill node.
18.27.6.b Mechanical Engineering / machine design: create diagnostic items whose metadata explicitly measures the intended construct.
18.27.6.c Mechanical Engineering / machine design: cover at least two meaningful difficulty bands.
18.27.6.d Mechanical Engineering / machine design: map the competency to at least one learning-path node.
18.27.6.e Mechanical Engineering / machine design: verify the competency can influence mastery without fabricating evidence.
18.27.6.f Mechanical Engineering / machine design: verify the path generator respects prerequisite ordering.
18.27.6.g Mechanical Engineering / machine design: verify the learner result contains a reason when this skill is prioritized.
18.27.6.h Mechanical Engineering / machine design: verify historical responses remain auditable.
18.27.6.i Mechanical Engineering / machine design: verify insufficient evidence is possible when coverage is inadequate.
18.27.6.j Mechanical Engineering / machine design: verify the generic engine, not a duplicate engine, handles execution.
18.27.DOMAIN: Mechanical Engineering must not be marked operational until its six primary skill areas above are executable end-to-end.
18.27.DOMAIN: Mechanical Engineering coverage must be calculated from actual question/skill/path records.
18.27.DOMAIN: Mechanical Engineering must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.27.DOMAIN: Mechanical Engineering must have a diagnostic version identifier.
18.27.DOMAIN: Mechanical Engineering must have at least one end-to-end automated test.
18.28.1 Media & Communication / communication theory: define at least one atomic competency that can be observed independently.
18.28.1.a Media & Communication / communication theory: map the competency to a prerequisite-aware skill node.
18.28.1.b Media & Communication / communication theory: create diagnostic items whose metadata explicitly measures the intended construct.
18.28.1.c Media & Communication / communication theory: cover at least two meaningful difficulty bands.
18.28.1.d Media & Communication / communication theory: map the competency to at least one learning-path node.
18.28.1.e Media & Communication / communication theory: verify the competency can influence mastery without fabricating evidence.
18.28.1.f Media & Communication / communication theory: verify the path generator respects prerequisite ordering.
18.28.1.g Media & Communication / communication theory: verify the learner result contains a reason when this skill is prioritized.
18.28.1.h Media & Communication / communication theory: verify historical responses remain auditable.
18.28.1.i Media & Communication / communication theory: verify insufficient evidence is possible when coverage is inadequate.
18.28.1.j Media & Communication / communication theory: verify the generic engine, not a duplicate engine, handles execution.
18.28.2 Media & Communication / journalism: define at least one atomic competency that can be observed independently.
18.28.2.a Media & Communication / journalism: map the competency to a prerequisite-aware skill node.
18.28.2.b Media & Communication / journalism: create diagnostic items whose metadata explicitly measures the intended construct.
18.28.2.c Media & Communication / journalism: cover at least two meaningful difficulty bands.
18.28.2.d Media & Communication / journalism: map the competency to at least one learning-path node.
18.28.2.e Media & Communication / journalism: verify the competency can influence mastery without fabricating evidence.
18.28.2.f Media & Communication / journalism: verify the path generator respects prerequisite ordering.
18.28.2.g Media & Communication / journalism: verify the learner result contains a reason when this skill is prioritized.
18.28.2.h Media & Communication / journalism: verify historical responses remain auditable.
18.28.2.i Media & Communication / journalism: verify insufficient evidence is possible when coverage is inadequate.
18.28.2.j Media & Communication / journalism: verify the generic engine, not a duplicate engine, handles execution.
18.28.3 Media & Communication / media production: define at least one atomic competency that can be observed independently.
18.28.3.a Media & Communication / media production: map the competency to a prerequisite-aware skill node.
18.28.3.b Media & Communication / media production: create diagnostic items whose metadata explicitly measures the intended construct.
18.28.3.c Media & Communication / media production: cover at least two meaningful difficulty bands.
18.28.3.d Media & Communication / media production: map the competency to at least one learning-path node.
18.28.3.e Media & Communication / media production: verify the competency can influence mastery without fabricating evidence.
18.28.3.f Media & Communication / media production: verify the path generator respects prerequisite ordering.
18.28.3.g Media & Communication / media production: verify the learner result contains a reason when this skill is prioritized.
18.28.3.h Media & Communication / media production: verify historical responses remain auditable.
18.28.3.i Media & Communication / media production: verify insufficient evidence is possible when coverage is inadequate.
18.28.3.j Media & Communication / media production: verify the generic engine, not a duplicate engine, handles execution.
18.28.4 Media & Communication / audience analysis: define at least one atomic competency that can be observed independently.
18.28.4.a Media & Communication / audience analysis: map the competency to a prerequisite-aware skill node.
18.28.4.b Media & Communication / audience analysis: create diagnostic items whose metadata explicitly measures the intended construct.
18.28.4.c Media & Communication / audience analysis: cover at least two meaningful difficulty bands.
18.28.4.d Media & Communication / audience analysis: map the competency to at least one learning-path node.
18.28.4.e Media & Communication / audience analysis: verify the competency can influence mastery without fabricating evidence.
18.28.4.f Media & Communication / audience analysis: verify the path generator respects prerequisite ordering.
18.28.4.g Media & Communication / audience analysis: verify the learner result contains a reason when this skill is prioritized.
18.28.4.h Media & Communication / audience analysis: verify historical responses remain auditable.
18.28.4.i Media & Communication / audience analysis: verify insufficient evidence is possible when coverage is inadequate.
18.28.4.j Media & Communication / audience analysis: verify the generic engine, not a duplicate engine, handles execution.
18.28.5 Media & Communication / digital media: define at least one atomic competency that can be observed independently.
18.28.5.a Media & Communication / digital media: map the competency to a prerequisite-aware skill node.
18.28.5.b Media & Communication / digital media: create diagnostic items whose metadata explicitly measures the intended construct.
18.28.5.c Media & Communication / digital media: cover at least two meaningful difficulty bands.
18.28.5.d Media & Communication / digital media: map the competency to at least one learning-path node.
18.28.5.e Media & Communication / digital media: verify the competency can influence mastery without fabricating evidence.
18.28.5.f Media & Communication / digital media: verify the path generator respects prerequisite ordering.
18.28.5.g Media & Communication / digital media: verify the learner result contains a reason when this skill is prioritized.
18.28.5.h Media & Communication / digital media: verify historical responses remain auditable.
18.28.5.i Media & Communication / digital media: verify insufficient evidence is possible when coverage is inadequate.
18.28.5.j Media & Communication / digital media: verify the generic engine, not a duplicate engine, handles execution.
18.28.6 Media & Communication / ethics: define at least one atomic competency that can be observed independently.
18.28.6.a Media & Communication / ethics: map the competency to a prerequisite-aware skill node.
18.28.6.b Media & Communication / ethics: create diagnostic items whose metadata explicitly measures the intended construct.
18.28.6.c Media & Communication / ethics: cover at least two meaningful difficulty bands.
18.28.6.d Media & Communication / ethics: map the competency to at least one learning-path node.
18.28.6.e Media & Communication / ethics: verify the competency can influence mastery without fabricating evidence.
18.28.6.f Media & Communication / ethics: verify the path generator respects prerequisite ordering.
18.28.6.g Media & Communication / ethics: verify the learner result contains a reason when this skill is prioritized.
18.28.6.h Media & Communication / ethics: verify historical responses remain auditable.
18.28.6.i Media & Communication / ethics: verify insufficient evidence is possible when coverage is inadequate.
18.28.6.j Media & Communication / ethics: verify the generic engine, not a duplicate engine, handles execution.
18.28.DOMAIN: Media & Communication must not be marked operational until its six primary skill areas above are executable end-to-end.
18.28.DOMAIN: Media & Communication coverage must be calculated from actual question/skill/path records.
18.28.DOMAIN: Media & Communication must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.28.DOMAIN: Media & Communication must have a diagnostic version identifier.
18.28.DOMAIN: Media & Communication must have at least one end-to-end automated test.
18.29.1 Medicine & Health Sciences / anatomy: define at least one atomic competency that can be observed independently.
18.29.1.a Medicine & Health Sciences / anatomy: map the competency to a prerequisite-aware skill node.
18.29.1.b Medicine & Health Sciences / anatomy: create diagnostic items whose metadata explicitly measures the intended construct.
18.29.1.c Medicine & Health Sciences / anatomy: cover at least two meaningful difficulty bands.
18.29.1.d Medicine & Health Sciences / anatomy: map the competency to at least one learning-path node.
18.29.1.e Medicine & Health Sciences / anatomy: verify the competency can influence mastery without fabricating evidence.
18.29.1.f Medicine & Health Sciences / anatomy: verify the path generator respects prerequisite ordering.
18.29.1.g Medicine & Health Sciences / anatomy: verify the learner result contains a reason when this skill is prioritized.
18.29.1.h Medicine & Health Sciences / anatomy: verify historical responses remain auditable.
18.29.1.i Medicine & Health Sciences / anatomy: verify insufficient evidence is possible when coverage is inadequate.
18.29.1.j Medicine & Health Sciences / anatomy: verify the generic engine, not a duplicate engine, handles execution.
18.29.2 Medicine & Health Sciences / physiology: define at least one atomic competency that can be observed independently.
18.29.2.a Medicine & Health Sciences / physiology: map the competency to a prerequisite-aware skill node.
18.29.2.b Medicine & Health Sciences / physiology: create diagnostic items whose metadata explicitly measures the intended construct.
18.29.2.c Medicine & Health Sciences / physiology: cover at least two meaningful difficulty bands.
18.29.2.d Medicine & Health Sciences / physiology: map the competency to at least one learning-path node.
18.29.2.e Medicine & Health Sciences / physiology: verify the competency can influence mastery without fabricating evidence.
18.29.2.f Medicine & Health Sciences / physiology: verify the path generator respects prerequisite ordering.
18.29.2.g Medicine & Health Sciences / physiology: verify the learner result contains a reason when this skill is prioritized.
18.29.2.h Medicine & Health Sciences / physiology: verify historical responses remain auditable.
18.29.2.i Medicine & Health Sciences / physiology: verify insufficient evidence is possible when coverage is inadequate.
18.29.2.j Medicine & Health Sciences / physiology: verify the generic engine, not a duplicate engine, handles execution.
18.29.3 Medicine & Health Sciences / pathology: define at least one atomic competency that can be observed independently.
18.29.3.a Medicine & Health Sciences / pathology: map the competency to a prerequisite-aware skill node.
18.29.3.b Medicine & Health Sciences / pathology: create diagnostic items whose metadata explicitly measures the intended construct.
18.29.3.c Medicine & Health Sciences / pathology: cover at least two meaningful difficulty bands.
18.29.3.d Medicine & Health Sciences / pathology: map the competency to at least one learning-path node.
18.29.3.e Medicine & Health Sciences / pathology: verify the competency can influence mastery without fabricating evidence.
18.29.3.f Medicine & Health Sciences / pathology: verify the path generator respects prerequisite ordering.
18.29.3.g Medicine & Health Sciences / pathology: verify the learner result contains a reason when this skill is prioritized.
18.29.3.h Medicine & Health Sciences / pathology: verify historical responses remain auditable.
18.29.3.i Medicine & Health Sciences / pathology: verify insufficient evidence is possible when coverage is inadequate.
18.29.3.j Medicine & Health Sciences / pathology: verify the generic engine, not a duplicate engine, handles execution.
18.29.4 Medicine & Health Sciences / pharmacology: define at least one atomic competency that can be observed independently.
18.29.4.a Medicine & Health Sciences / pharmacology: map the competency to a prerequisite-aware skill node.
18.29.4.b Medicine & Health Sciences / pharmacology: create diagnostic items whose metadata explicitly measures the intended construct.
18.29.4.c Medicine & Health Sciences / pharmacology: cover at least two meaningful difficulty bands.
18.29.4.d Medicine & Health Sciences / pharmacology: map the competency to at least one learning-path node.
18.29.4.e Medicine & Health Sciences / pharmacology: verify the competency can influence mastery without fabricating evidence.
18.29.4.f Medicine & Health Sciences / pharmacology: verify the path generator respects prerequisite ordering.
18.29.4.g Medicine & Health Sciences / pharmacology: verify the learner result contains a reason when this skill is prioritized.
18.29.4.h Medicine & Health Sciences / pharmacology: verify historical responses remain auditable.
18.29.4.i Medicine & Health Sciences / pharmacology: verify insufficient evidence is possible when coverage is inadequate.
18.29.4.j Medicine & Health Sciences / pharmacology: verify the generic engine, not a duplicate engine, handles execution.
18.29.5 Medicine & Health Sciences / clinical reasoning: define at least one atomic competency that can be observed independently.
18.29.5.a Medicine & Health Sciences / clinical reasoning: map the competency to a prerequisite-aware skill node.
18.29.5.b Medicine & Health Sciences / clinical reasoning: create diagnostic items whose metadata explicitly measures the intended construct.
18.29.5.c Medicine & Health Sciences / clinical reasoning: cover at least two meaningful difficulty bands.
18.29.5.d Medicine & Health Sciences / clinical reasoning: map the competency to at least one learning-path node.
18.29.5.e Medicine & Health Sciences / clinical reasoning: verify the competency can influence mastery without fabricating evidence.
18.29.5.f Medicine & Health Sciences / clinical reasoning: verify the path generator respects prerequisite ordering.
18.29.5.g Medicine & Health Sciences / clinical reasoning: verify the learner result contains a reason when this skill is prioritized.
18.29.5.h Medicine & Health Sciences / clinical reasoning: verify historical responses remain auditable.
18.29.5.i Medicine & Health Sciences / clinical reasoning: verify insufficient evidence is possible when coverage is inadequate.
18.29.5.j Medicine & Health Sciences / clinical reasoning: verify the generic engine, not a duplicate engine, handles execution.
18.29.6 Medicine & Health Sciences / public health: define at least one atomic competency that can be observed independently.
18.29.6.a Medicine & Health Sciences / public health: map the competency to a prerequisite-aware skill node.
18.29.6.b Medicine & Health Sciences / public health: create diagnostic items whose metadata explicitly measures the intended construct.
18.29.6.c Medicine & Health Sciences / public health: cover at least two meaningful difficulty bands.
18.29.6.d Medicine & Health Sciences / public health: map the competency to at least one learning-path node.
18.29.6.e Medicine & Health Sciences / public health: verify the competency can influence mastery without fabricating evidence.
18.29.6.f Medicine & Health Sciences / public health: verify the path generator respects prerequisite ordering.
18.29.6.g Medicine & Health Sciences / public health: verify the learner result contains a reason when this skill is prioritized.
18.29.6.h Medicine & Health Sciences / public health: verify historical responses remain auditable.
18.29.6.i Medicine & Health Sciences / public health: verify insufficient evidence is possible when coverage is inadequate.
18.29.6.j Medicine & Health Sciences / public health: verify the generic engine, not a duplicate engine, handles execution.
18.29.DOMAIN: Medicine & Health Sciences must not be marked operational until its six primary skill areas above are executable end-to-end.
18.29.DOMAIN: Medicine & Health Sciences coverage must be calculated from actual question/skill/path records.
18.29.DOMAIN: Medicine & Health Sciences must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.29.DOMAIN: Medicine & Health Sciences must have a diagnostic version identifier.
18.29.DOMAIN: Medicine & Health Sciences must have at least one end-to-end automated test.
18.30.1 Music / rhythm: define at least one atomic competency that can be observed independently.
18.30.1.a Music / rhythm: map the competency to a prerequisite-aware skill node.
18.30.1.b Music / rhythm: create diagnostic items whose metadata explicitly measures the intended construct.
18.30.1.c Music / rhythm: cover at least two meaningful difficulty bands.
18.30.1.d Music / rhythm: map the competency to at least one learning-path node.
18.30.1.e Music / rhythm: verify the competency can influence mastery without fabricating evidence.
18.30.1.f Music / rhythm: verify the path generator respects prerequisite ordering.
18.30.1.g Music / rhythm: verify the learner result contains a reason when this skill is prioritized.
18.30.1.h Music / rhythm: verify historical responses remain auditable.
18.30.1.i Music / rhythm: verify insufficient evidence is possible when coverage is inadequate.
18.30.1.j Music / rhythm: verify the generic engine, not a duplicate engine, handles execution.
18.30.2 Music / harmony: define at least one atomic competency that can be observed independently.
18.30.2.a Music / harmony: map the competency to a prerequisite-aware skill node.
18.30.2.b Music / harmony: create diagnostic items whose metadata explicitly measures the intended construct.
18.30.2.c Music / harmony: cover at least two meaningful difficulty bands.
18.30.2.d Music / harmony: map the competency to at least one learning-path node.
18.30.2.e Music / harmony: verify the competency can influence mastery without fabricating evidence.
18.30.2.f Music / harmony: verify the path generator respects prerequisite ordering.
18.30.2.g Music / harmony: verify the learner result contains a reason when this skill is prioritized.
18.30.2.h Music / harmony: verify historical responses remain auditable.
18.30.2.i Music / harmony: verify insufficient evidence is possible when coverage is inadequate.
18.30.2.j Music / harmony: verify the generic engine, not a duplicate engine, handles execution.
18.30.3 Music / melody: define at least one atomic competency that can be observed independently.
18.30.3.a Music / melody: map the competency to a prerequisite-aware skill node.
18.30.3.b Music / melody: create diagnostic items whose metadata explicitly measures the intended construct.
18.30.3.c Music / melody: cover at least two meaningful difficulty bands.
18.30.3.d Music / melody: map the competency to at least one learning-path node.
18.30.3.e Music / melody: verify the competency can influence mastery without fabricating evidence.
18.30.3.f Music / melody: verify the path generator respects prerequisite ordering.
18.30.3.g Music / melody: verify the learner result contains a reason when this skill is prioritized.
18.30.3.h Music / melody: verify historical responses remain auditable.
18.30.3.i Music / melody: verify insufficient evidence is possible when coverage is inadequate.
18.30.3.j Music / melody: verify the generic engine, not a duplicate engine, handles execution.
18.30.4 Music / ear training: define at least one atomic competency that can be observed independently.
18.30.4.a Music / ear training: map the competency to a prerequisite-aware skill node.
18.30.4.b Music / ear training: create diagnostic items whose metadata explicitly measures the intended construct.
18.30.4.c Music / ear training: cover at least two meaningful difficulty bands.
18.30.4.d Music / ear training: map the competency to at least one learning-path node.
18.30.4.e Music / ear training: verify the competency can influence mastery without fabricating evidence.
18.30.4.f Music / ear training: verify the path generator respects prerequisite ordering.
18.30.4.g Music / ear training: verify the learner result contains a reason when this skill is prioritized.
18.30.4.h Music / ear training: verify historical responses remain auditable.
18.30.4.i Music / ear training: verify insufficient evidence is possible when coverage is inadequate.
18.30.4.j Music / ear training: verify the generic engine, not a duplicate engine, handles execution.
18.30.5 Music / composition: define at least one atomic competency that can be observed independently.
18.30.5.a Music / composition: map the competency to a prerequisite-aware skill node.
18.30.5.b Music / composition: create diagnostic items whose metadata explicitly measures the intended construct.
18.30.5.c Music / composition: cover at least two meaningful difficulty bands.
18.30.5.d Music / composition: map the competency to at least one learning-path node.
18.30.5.e Music / composition: verify the competency can influence mastery without fabricating evidence.
18.30.5.f Music / composition: verify the path generator respects prerequisite ordering.
18.30.5.g Music / composition: verify the learner result contains a reason when this skill is prioritized.
18.30.5.h Music / composition: verify historical responses remain auditable.
18.30.5.i Music / composition: verify insufficient evidence is possible when coverage is inadequate.
18.30.5.j Music / composition: verify the generic engine, not a duplicate engine, handles execution.
18.30.6 Music / music history: define at least one atomic competency that can be observed independently.
18.30.6.a Music / music history: map the competency to a prerequisite-aware skill node.
18.30.6.b Music / music history: create diagnostic items whose metadata explicitly measures the intended construct.
18.30.6.c Music / music history: cover at least two meaningful difficulty bands.
18.30.6.d Music / music history: map the competency to at least one learning-path node.
18.30.6.e Music / music history: verify the competency can influence mastery without fabricating evidence.
18.30.6.f Music / music history: verify the path generator respects prerequisite ordering.
18.30.6.g Music / music history: verify the learner result contains a reason when this skill is prioritized.
18.30.6.h Music / music history: verify historical responses remain auditable.
18.30.6.i Music / music history: verify insufficient evidence is possible when coverage is inadequate.
18.30.6.j Music / music history: verify the generic engine, not a duplicate engine, handles execution.
18.30.DOMAIN: Music must not be marked operational until its six primary skill areas above are executable end-to-end.
18.30.DOMAIN: Music coverage must be calculated from actual question/skill/path records.
18.30.DOMAIN: Music must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.30.DOMAIN: Music must have a diagnostic version identifier.
18.30.DOMAIN: Music must have at least one end-to-end automated test.
18.31.1 Philosophy / logic: define at least one atomic competency that can be observed independently.
18.31.1.a Philosophy / logic: map the competency to a prerequisite-aware skill node.
18.31.1.b Philosophy / logic: create diagnostic items whose metadata explicitly measures the intended construct.
18.31.1.c Philosophy / logic: cover at least two meaningful difficulty bands.
18.31.1.d Philosophy / logic: map the competency to at least one learning-path node.
18.31.1.e Philosophy / logic: verify the competency can influence mastery without fabricating evidence.
18.31.1.f Philosophy / logic: verify the path generator respects prerequisite ordering.
18.31.1.g Philosophy / logic: verify the learner result contains a reason when this skill is prioritized.
18.31.1.h Philosophy / logic: verify historical responses remain auditable.
18.31.1.i Philosophy / logic: verify insufficient evidence is possible when coverage is inadequate.
18.31.1.j Philosophy / logic: verify the generic engine, not a duplicate engine, handles execution.
18.31.2 Philosophy / epistemology: define at least one atomic competency that can be observed independently.
18.31.2.a Philosophy / epistemology: map the competency to a prerequisite-aware skill node.
18.31.2.b Philosophy / epistemology: create diagnostic items whose metadata explicitly measures the intended construct.
18.31.2.c Philosophy / epistemology: cover at least two meaningful difficulty bands.
18.31.2.d Philosophy / epistemology: map the competency to at least one learning-path node.
18.31.2.e Philosophy / epistemology: verify the competency can influence mastery without fabricating evidence.
18.31.2.f Philosophy / epistemology: verify the path generator respects prerequisite ordering.
18.31.2.g Philosophy / epistemology: verify the learner result contains a reason when this skill is prioritized.
18.31.2.h Philosophy / epistemology: verify historical responses remain auditable.
18.31.2.i Philosophy / epistemology: verify insufficient evidence is possible when coverage is inadequate.
18.31.2.j Philosophy / epistemology: verify the generic engine, not a duplicate engine, handles execution.
18.31.3 Philosophy / ethics: define at least one atomic competency that can be observed independently.
18.31.3.a Philosophy / ethics: map the competency to a prerequisite-aware skill node.
18.31.3.b Philosophy / ethics: create diagnostic items whose metadata explicitly measures the intended construct.
18.31.3.c Philosophy / ethics: cover at least two meaningful difficulty bands.
18.31.3.d Philosophy / ethics: map the competency to at least one learning-path node.
18.31.3.e Philosophy / ethics: verify the competency can influence mastery without fabricating evidence.
18.31.3.f Philosophy / ethics: verify the path generator respects prerequisite ordering.
18.31.3.g Philosophy / ethics: verify the learner result contains a reason when this skill is prioritized.
18.31.3.h Philosophy / ethics: verify historical responses remain auditable.
18.31.3.i Philosophy / ethics: verify insufficient evidence is possible when coverage is inadequate.
18.31.3.j Philosophy / ethics: verify the generic engine, not a duplicate engine, handles execution.
18.31.4 Philosophy / metaphysics: define at least one atomic competency that can be observed independently.
18.31.4.a Philosophy / metaphysics: map the competency to a prerequisite-aware skill node.
18.31.4.b Philosophy / metaphysics: create diagnostic items whose metadata explicitly measures the intended construct.
18.31.4.c Philosophy / metaphysics: cover at least two meaningful difficulty bands.
18.31.4.d Philosophy / metaphysics: map the competency to at least one learning-path node.
18.31.4.e Philosophy / metaphysics: verify the competency can influence mastery without fabricating evidence.
18.31.4.f Philosophy / metaphysics: verify the path generator respects prerequisite ordering.
18.31.4.g Philosophy / metaphysics: verify the learner result contains a reason when this skill is prioritized.
18.31.4.h Philosophy / metaphysics: verify historical responses remain auditable.
18.31.4.i Philosophy / metaphysics: verify insufficient evidence is possible when coverage is inadequate.
18.31.4.j Philosophy / metaphysics: verify the generic engine, not a duplicate engine, handles execution.
18.31.5 Philosophy / argument analysis: define at least one atomic competency that can be observed independently.
18.31.5.a Philosophy / argument analysis: map the competency to a prerequisite-aware skill node.
18.31.5.b Philosophy / argument analysis: create diagnostic items whose metadata explicitly measures the intended construct.
18.31.5.c Philosophy / argument analysis: cover at least two meaningful difficulty bands.
18.31.5.d Philosophy / argument analysis: map the competency to at least one learning-path node.
18.31.5.e Philosophy / argument analysis: verify the competency can influence mastery without fabricating evidence.
18.31.5.f Philosophy / argument analysis: verify the path generator respects prerequisite ordering.
18.31.5.g Philosophy / argument analysis: verify the learner result contains a reason when this skill is prioritized.
18.31.5.h Philosophy / argument analysis: verify historical responses remain auditable.
18.31.5.i Philosophy / argument analysis: verify insufficient evidence is possible when coverage is inadequate.
18.31.5.j Philosophy / argument analysis: verify the generic engine, not a duplicate engine, handles execution.
18.31.6 Philosophy / philosophy of mind: define at least one atomic competency that can be observed independently.
18.31.6.a Philosophy / philosophy of mind: map the competency to a prerequisite-aware skill node.
18.31.6.b Philosophy / philosophy of mind: create diagnostic items whose metadata explicitly measures the intended construct.
18.31.6.c Philosophy / philosophy of mind: cover at least two meaningful difficulty bands.
18.31.6.d Philosophy / philosophy of mind: map the competency to at least one learning-path node.
18.31.6.e Philosophy / philosophy of mind: verify the competency can influence mastery without fabricating evidence.
18.31.6.f Philosophy / philosophy of mind: verify the path generator respects prerequisite ordering.
18.31.6.g Philosophy / philosophy of mind: verify the learner result contains a reason when this skill is prioritized.
18.31.6.h Philosophy / philosophy of mind: verify historical responses remain auditable.
18.31.6.i Philosophy / philosophy of mind: verify insufficient evidence is possible when coverage is inadequate.
18.31.6.j Philosophy / philosophy of mind: verify the generic engine, not a duplicate engine, handles execution.
18.31.DOMAIN: Philosophy must not be marked operational until its six primary skill areas above are executable end-to-end.
18.31.DOMAIN: Philosophy coverage must be calculated from actual question/skill/path records.
18.31.DOMAIN: Philosophy must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.31.DOMAIN: Philosophy must have a diagnostic version identifier.
18.31.DOMAIN: Philosophy must have at least one end-to-end automated test.
18.32.1 Physics / mechanics: define at least one atomic competency that can be observed independently.
18.32.1.a Physics / mechanics: map the competency to a prerequisite-aware skill node.
18.32.1.b Physics / mechanics: create diagnostic items whose metadata explicitly measures the intended construct.
18.32.1.c Physics / mechanics: cover at least two meaningful difficulty bands.
18.32.1.d Physics / mechanics: map the competency to at least one learning-path node.
18.32.1.e Physics / mechanics: verify the competency can influence mastery without fabricating evidence.
18.32.1.f Physics / mechanics: verify the path generator respects prerequisite ordering.
18.32.1.g Physics / mechanics: verify the learner result contains a reason when this skill is prioritized.
18.32.1.h Physics / mechanics: verify historical responses remain auditable.
18.32.1.i Physics / mechanics: verify insufficient evidence is possible when coverage is inadequate.
18.32.1.j Physics / mechanics: verify the generic engine, not a duplicate engine, handles execution.
18.32.2 Physics / energy: define at least one atomic competency that can be observed independently.
18.32.2.a Physics / energy: map the competency to a prerequisite-aware skill node.
18.32.2.b Physics / energy: create diagnostic items whose metadata explicitly measures the intended construct.
18.32.2.c Physics / energy: cover at least two meaningful difficulty bands.
18.32.2.d Physics / energy: map the competency to at least one learning-path node.
18.32.2.e Physics / energy: verify the competency can influence mastery without fabricating evidence.
18.32.2.f Physics / energy: verify the path generator respects prerequisite ordering.
18.32.2.g Physics / energy: verify the learner result contains a reason when this skill is prioritized.
18.32.2.h Physics / energy: verify historical responses remain auditable.
18.32.2.i Physics / energy: verify insufficient evidence is possible when coverage is inadequate.
18.32.2.j Physics / energy: verify the generic engine, not a duplicate engine, handles execution.
18.32.3 Physics / waves: define at least one atomic competency that can be observed independently.
18.32.3.a Physics / waves: map the competency to a prerequisite-aware skill node.
18.32.3.b Physics / waves: create diagnostic items whose metadata explicitly measures the intended construct.
18.32.3.c Physics / waves: cover at least two meaningful difficulty bands.
18.32.3.d Physics / waves: map the competency to at least one learning-path node.
18.32.3.e Physics / waves: verify the competency can influence mastery without fabricating evidence.
18.32.3.f Physics / waves: verify the path generator respects prerequisite ordering.
18.32.3.g Physics / waves: verify the learner result contains a reason when this skill is prioritized.
18.32.3.h Physics / waves: verify historical responses remain auditable.
18.32.3.i Physics / waves: verify insufficient evidence is possible when coverage is inadequate.
18.32.3.j Physics / waves: verify the generic engine, not a duplicate engine, handles execution.
18.32.4 Physics / electricity: define at least one atomic competency that can be observed independently.
18.32.4.a Physics / electricity: map the competency to a prerequisite-aware skill node.
18.32.4.b Physics / electricity: create diagnostic items whose metadata explicitly measures the intended construct.
18.32.4.c Physics / electricity: cover at least two meaningful difficulty bands.
18.32.4.d Physics / electricity: map the competency to at least one learning-path node.
18.32.4.e Physics / electricity: verify the competency can influence mastery without fabricating evidence.
18.32.4.f Physics / electricity: verify the path generator respects prerequisite ordering.
18.32.4.g Physics / electricity: verify the learner result contains a reason when this skill is prioritized.
18.32.4.h Physics / electricity: verify historical responses remain auditable.
18.32.4.i Physics / electricity: verify insufficient evidence is possible when coverage is inadequate.
18.32.4.j Physics / electricity: verify the generic engine, not a duplicate engine, handles execution.
18.32.5 Physics / thermodynamics: define at least one atomic competency that can be observed independently.
18.32.5.a Physics / thermodynamics: map the competency to a prerequisite-aware skill node.
18.32.5.b Physics / thermodynamics: create diagnostic items whose metadata explicitly measures the intended construct.
18.32.5.c Physics / thermodynamics: cover at least two meaningful difficulty bands.
18.32.5.d Physics / thermodynamics: map the competency to at least one learning-path node.
18.32.5.e Physics / thermodynamics: verify the competency can influence mastery without fabricating evidence.
18.32.5.f Physics / thermodynamics: verify the path generator respects prerequisite ordering.
18.32.5.g Physics / thermodynamics: verify the learner result contains a reason when this skill is prioritized.
18.32.5.h Physics / thermodynamics: verify historical responses remain auditable.
18.32.5.i Physics / thermodynamics: verify insufficient evidence is possible when coverage is inadequate.
18.32.5.j Physics / thermodynamics: verify the generic engine, not a duplicate engine, handles execution.
18.32.6 Physics / modern physics: define at least one atomic competency that can be observed independently.
18.32.6.a Physics / modern physics: map the competency to a prerequisite-aware skill node.
18.32.6.b Physics / modern physics: create diagnostic items whose metadata explicitly measures the intended construct.
18.32.6.c Physics / modern physics: cover at least two meaningful difficulty bands.
18.32.6.d Physics / modern physics: map the competency to at least one learning-path node.
18.32.6.e Physics / modern physics: verify the competency can influence mastery without fabricating evidence.
18.32.6.f Physics / modern physics: verify the path generator respects prerequisite ordering.
18.32.6.g Physics / modern physics: verify the learner result contains a reason when this skill is prioritized.
18.32.6.h Physics / modern physics: verify historical responses remain auditable.
18.32.6.i Physics / modern physics: verify insufficient evidence is possible when coverage is inadequate.
18.32.6.j Physics / modern physics: verify the generic engine, not a duplicate engine, handles execution.
18.32.DOMAIN: Physics must not be marked operational until its six primary skill areas above are executable end-to-end.
18.32.DOMAIN: Physics coverage must be calculated from actual question/skill/path records.
18.32.DOMAIN: Physics must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.32.DOMAIN: Physics must have a diagnostic version identifier.
18.32.DOMAIN: Physics must have at least one end-to-end automated test.
18.33.1 Political Science & Civics / institutions: define at least one atomic competency that can be observed independently.
18.33.1.a Political Science & Civics / institutions: map the competency to a prerequisite-aware skill node.
18.33.1.b Political Science & Civics / institutions: create diagnostic items whose metadata explicitly measures the intended construct.
18.33.1.c Political Science & Civics / institutions: cover at least two meaningful difficulty bands.
18.33.1.d Political Science & Civics / institutions: map the competency to at least one learning-path node.
18.33.1.e Political Science & Civics / institutions: verify the competency can influence mastery without fabricating evidence.
18.33.1.f Political Science & Civics / institutions: verify the path generator respects prerequisite ordering.
18.33.1.g Political Science & Civics / institutions: verify the learner result contains a reason when this skill is prioritized.
18.33.1.h Political Science & Civics / institutions: verify historical responses remain auditable.
18.33.1.i Political Science & Civics / institutions: verify insufficient evidence is possible when coverage is inadequate.
18.33.1.j Political Science & Civics / institutions: verify the generic engine, not a duplicate engine, handles execution.
18.33.2 Political Science & Civics / political theory: define at least one atomic competency that can be observed independently.
18.33.2.a Political Science & Civics / political theory: map the competency to a prerequisite-aware skill node.
18.33.2.b Political Science & Civics / political theory: create diagnostic items whose metadata explicitly measures the intended construct.
18.33.2.c Political Science & Civics / political theory: cover at least two meaningful difficulty bands.
18.33.2.d Political Science & Civics / political theory: map the competency to at least one learning-path node.
18.33.2.e Political Science & Civics / political theory: verify the competency can influence mastery without fabricating evidence.
18.33.2.f Political Science & Civics / political theory: verify the path generator respects prerequisite ordering.
18.33.2.g Political Science & Civics / political theory: verify the learner result contains a reason when this skill is prioritized.
18.33.2.h Political Science & Civics / political theory: verify historical responses remain auditable.
18.33.2.i Political Science & Civics / political theory: verify insufficient evidence is possible when coverage is inadequate.
18.33.2.j Political Science & Civics / political theory: verify the generic engine, not a duplicate engine, handles execution.
18.33.3 Political Science & Civics / comparative politics: define at least one atomic competency that can be observed independently.
18.33.3.a Political Science & Civics / comparative politics: map the competency to a prerequisite-aware skill node.
18.33.3.b Political Science & Civics / comparative politics: create diagnostic items whose metadata explicitly measures the intended construct.
18.33.3.c Political Science & Civics / comparative politics: cover at least two meaningful difficulty bands.
18.33.3.d Political Science & Civics / comparative politics: map the competency to at least one learning-path node.
18.33.3.e Political Science & Civics / comparative politics: verify the competency can influence mastery without fabricating evidence.
18.33.3.f Political Science & Civics / comparative politics: verify the path generator respects prerequisite ordering.
18.33.3.g Political Science & Civics / comparative politics: verify the learner result contains a reason when this skill is prioritized.
18.33.3.h Political Science & Civics / comparative politics: verify historical responses remain auditable.
18.33.3.i Political Science & Civics / comparative politics: verify insufficient evidence is possible when coverage is inadequate.
18.33.3.j Political Science & Civics / comparative politics: verify the generic engine, not a duplicate engine, handles execution.
18.33.4 Political Science & Civics / public policy: define at least one atomic competency that can be observed independently.
18.33.4.a Political Science & Civics / public policy: map the competency to a prerequisite-aware skill node.
18.33.4.b Political Science & Civics / public policy: create diagnostic items whose metadata explicitly measures the intended construct.
18.33.4.c Political Science & Civics / public policy: cover at least two meaningful difficulty bands.
18.33.4.d Political Science & Civics / public policy: map the competency to at least one learning-path node.
18.33.4.e Political Science & Civics / public policy: verify the competency can influence mastery without fabricating evidence.
18.33.4.f Political Science & Civics / public policy: verify the path generator respects prerequisite ordering.
18.33.4.g Political Science & Civics / public policy: verify the learner result contains a reason when this skill is prioritized.
18.33.4.h Political Science & Civics / public policy: verify historical responses remain auditable.
18.33.4.i Political Science & Civics / public policy: verify insufficient evidence is possible when coverage is inadequate.
18.33.4.j Political Science & Civics / public policy: verify the generic engine, not a duplicate engine, handles execution.
18.33.5 Political Science & Civics / citizenship: define at least one atomic competency that can be observed independently.
18.33.5.a Political Science & Civics / citizenship: map the competency to a prerequisite-aware skill node.
18.33.5.b Political Science & Civics / citizenship: create diagnostic items whose metadata explicitly measures the intended construct.
18.33.5.c Political Science & Civics / citizenship: cover at least two meaningful difficulty bands.
18.33.5.d Political Science & Civics / citizenship: map the competency to at least one learning-path node.
18.33.5.e Political Science & Civics / citizenship: verify the competency can influence mastery without fabricating evidence.
18.33.5.f Political Science & Civics / citizenship: verify the path generator respects prerequisite ordering.
18.33.5.g Political Science & Civics / citizenship: verify the learner result contains a reason when this skill is prioritized.
18.33.5.h Political Science & Civics / citizenship: verify historical responses remain auditable.
18.33.5.i Political Science & Civics / citizenship: verify insufficient evidence is possible when coverage is inadequate.
18.33.5.j Political Science & Civics / citizenship: verify the generic engine, not a duplicate engine, handles execution.
18.33.6 Political Science & Civics / political economy: define at least one atomic competency that can be observed independently.
18.33.6.a Political Science & Civics / political economy: map the competency to a prerequisite-aware skill node.
18.33.6.b Political Science & Civics / political economy: create diagnostic items whose metadata explicitly measures the intended construct.
18.33.6.c Political Science & Civics / political economy: cover at least two meaningful difficulty bands.
18.33.6.d Political Science & Civics / political economy: map the competency to at least one learning-path node.
18.33.6.e Political Science & Civics / political economy: verify the competency can influence mastery without fabricating evidence.
18.33.6.f Political Science & Civics / political economy: verify the path generator respects prerequisite ordering.
18.33.6.g Political Science & Civics / political economy: verify the learner result contains a reason when this skill is prioritized.
18.33.6.h Political Science & Civics / political economy: verify historical responses remain auditable.
18.33.6.i Political Science & Civics / political economy: verify insufficient evidence is possible when coverage is inadequate.
18.33.6.j Political Science & Civics / political economy: verify the generic engine, not a duplicate engine, handles execution.
18.33.DOMAIN: Political Science & Civics must not be marked operational until its six primary skill areas above are executable end-to-end.
18.33.DOMAIN: Political Science & Civics coverage must be calculated from actual question/skill/path records.
18.33.DOMAIN: Political Science & Civics must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.33.DOMAIN: Political Science & Civics must have a diagnostic version identifier.
18.33.DOMAIN: Political Science & Civics must have at least one end-to-end automated test.
18.34.1 Psychology / cognition: define at least one atomic competency that can be observed independently.
18.34.1.a Psychology / cognition: map the competency to a prerequisite-aware skill node.
18.34.1.b Psychology / cognition: create diagnostic items whose metadata explicitly measures the intended construct.
18.34.1.c Psychology / cognition: cover at least two meaningful difficulty bands.
18.34.1.d Psychology / cognition: map the competency to at least one learning-path node.
18.34.1.e Psychology / cognition: verify the competency can influence mastery without fabricating evidence.
18.34.1.f Psychology / cognition: verify the path generator respects prerequisite ordering.
18.34.1.g Psychology / cognition: verify the learner result contains a reason when this skill is prioritized.
18.34.1.h Psychology / cognition: verify historical responses remain auditable.
18.34.1.i Psychology / cognition: verify insufficient evidence is possible when coverage is inadequate.
18.34.1.j Psychology / cognition: verify the generic engine, not a duplicate engine, handles execution.
18.34.2 Psychology / development: define at least one atomic competency that can be observed independently.
18.34.2.a Psychology / development: map the competency to a prerequisite-aware skill node.
18.34.2.b Psychology / development: create diagnostic items whose metadata explicitly measures the intended construct.
18.34.2.c Psychology / development: cover at least two meaningful difficulty bands.
18.34.2.d Psychology / development: map the competency to at least one learning-path node.
18.34.2.e Psychology / development: verify the competency can influence mastery without fabricating evidence.
18.34.2.f Psychology / development: verify the path generator respects prerequisite ordering.
18.34.2.g Psychology / development: verify the learner result contains a reason when this skill is prioritized.
18.34.2.h Psychology / development: verify historical responses remain auditable.
18.34.2.i Psychology / development: verify insufficient evidence is possible when coverage is inadequate.
18.34.2.j Psychology / development: verify the generic engine, not a duplicate engine, handles execution.
18.34.3 Psychology / social psychology: define at least one atomic competency that can be observed independently.
18.34.3.a Psychology / social psychology: map the competency to a prerequisite-aware skill node.
18.34.3.b Psychology / social psychology: create diagnostic items whose metadata explicitly measures the intended construct.
18.34.3.c Psychology / social psychology: cover at least two meaningful difficulty bands.
18.34.3.d Psychology / social psychology: map the competency to at least one learning-path node.
18.34.3.e Psychology / social psychology: verify the competency can influence mastery without fabricating evidence.
18.34.3.f Psychology / social psychology: verify the path generator respects prerequisite ordering.
18.34.3.g Psychology / social psychology: verify the learner result contains a reason when this skill is prioritized.
18.34.3.h Psychology / social psychology: verify historical responses remain auditable.
18.34.3.i Psychology / social psychology: verify insufficient evidence is possible when coverage is inadequate.
18.34.3.j Psychology / social psychology: verify the generic engine, not a duplicate engine, handles execution.
18.34.4 Psychology / behavior: define at least one atomic competency that can be observed independently.
18.34.4.a Psychology / behavior: map the competency to a prerequisite-aware skill node.
18.34.4.b Psychology / behavior: create diagnostic items whose metadata explicitly measures the intended construct.
18.34.4.c Psychology / behavior: cover at least two meaningful difficulty bands.
18.34.4.d Psychology / behavior: map the competency to at least one learning-path node.
18.34.4.e Psychology / behavior: verify the competency can influence mastery without fabricating evidence.
18.34.4.f Psychology / behavior: verify the path generator respects prerequisite ordering.
18.34.4.g Psychology / behavior: verify the learner result contains a reason when this skill is prioritized.
18.34.4.h Psychology / behavior: verify historical responses remain auditable.
18.34.4.i Psychology / behavior: verify insufficient evidence is possible when coverage is inadequate.
18.34.4.j Psychology / behavior: verify the generic engine, not a duplicate engine, handles execution.
18.34.5 Psychology / research methods: define at least one atomic competency that can be observed independently.
18.34.5.a Psychology / research methods: map the competency to a prerequisite-aware skill node.
18.34.5.b Psychology / research methods: create diagnostic items whose metadata explicitly measures the intended construct.
18.34.5.c Psychology / research methods: cover at least two meaningful difficulty bands.
18.34.5.d Psychology / research methods: map the competency to at least one learning-path node.
18.34.5.e Psychology / research methods: verify the competency can influence mastery without fabricating evidence.
18.34.5.f Psychology / research methods: verify the path generator respects prerequisite ordering.
18.34.5.g Psychology / research methods: verify the learner result contains a reason when this skill is prioritized.
18.34.5.h Psychology / research methods: verify historical responses remain auditable.
18.34.5.i Psychology / research methods: verify insufficient evidence is possible when coverage is inadequate.
18.34.5.j Psychology / research methods: verify the generic engine, not a duplicate engine, handles execution.
18.34.6 Psychology / neuroscience: define at least one atomic competency that can be observed independently.
18.34.6.a Psychology / neuroscience: map the competency to a prerequisite-aware skill node.
18.34.6.b Psychology / neuroscience: create diagnostic items whose metadata explicitly measures the intended construct.
18.34.6.c Psychology / neuroscience: cover at least two meaningful difficulty bands.
18.34.6.d Psychology / neuroscience: map the competency to at least one learning-path node.
18.34.6.e Psychology / neuroscience: verify the competency can influence mastery without fabricating evidence.
18.34.6.f Psychology / neuroscience: verify the path generator respects prerequisite ordering.
18.34.6.g Psychology / neuroscience: verify the learner result contains a reason when this skill is prioritized.
18.34.6.h Psychology / neuroscience: verify historical responses remain auditable.
18.34.6.i Psychology / neuroscience: verify insufficient evidence is possible when coverage is inadequate.
18.34.6.j Psychology / neuroscience: verify the generic engine, not a duplicate engine, handles execution.
18.34.DOMAIN: Psychology must not be marked operational until its six primary skill areas above are executable end-to-end.
18.34.DOMAIN: Psychology coverage must be calculated from actual question/skill/path records.
18.34.DOMAIN: Psychology must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.34.DOMAIN: Psychology must have a diagnostic version identifier.
18.34.DOMAIN: Psychology must have at least one end-to-end automated test.
18.35.1 Robotics & Automation / mechanics: define at least one atomic competency that can be observed independently.
18.35.1.a Robotics & Automation / mechanics: map the competency to a prerequisite-aware skill node.
18.35.1.b Robotics & Automation / mechanics: create diagnostic items whose metadata explicitly measures the intended construct.
18.35.1.c Robotics & Automation / mechanics: cover at least two meaningful difficulty bands.
18.35.1.d Robotics & Automation / mechanics: map the competency to at least one learning-path node.
18.35.1.e Robotics & Automation / mechanics: verify the competency can influence mastery without fabricating evidence.
18.35.1.f Robotics & Automation / mechanics: verify the path generator respects prerequisite ordering.
18.35.1.g Robotics & Automation / mechanics: verify the learner result contains a reason when this skill is prioritized.
18.35.1.h Robotics & Automation / mechanics: verify historical responses remain auditable.
18.35.1.i Robotics & Automation / mechanics: verify insufficient evidence is possible when coverage is inadequate.
18.35.1.j Robotics & Automation / mechanics: verify the generic engine, not a duplicate engine, handles execution.
18.35.2 Robotics & Automation / electronics: define at least one atomic competency that can be observed independently.
18.35.2.a Robotics & Automation / electronics: map the competency to a prerequisite-aware skill node.
18.35.2.b Robotics & Automation / electronics: create diagnostic items whose metadata explicitly measures the intended construct.
18.35.2.c Robotics & Automation / electronics: cover at least two meaningful difficulty bands.
18.35.2.d Robotics & Automation / electronics: map the competency to at least one learning-path node.
18.35.2.e Robotics & Automation / electronics: verify the competency can influence mastery without fabricating evidence.
18.35.2.f Robotics & Automation / electronics: verify the path generator respects prerequisite ordering.
18.35.2.g Robotics & Automation / electronics: verify the learner result contains a reason when this skill is prioritized.
18.35.2.h Robotics & Automation / electronics: verify historical responses remain auditable.
18.35.2.i Robotics & Automation / electronics: verify insufficient evidence is possible when coverage is inadequate.
18.35.2.j Robotics & Automation / electronics: verify the generic engine, not a duplicate engine, handles execution.
18.35.3 Robotics & Automation / control: define at least one atomic competency that can be observed independently.
18.35.3.a Robotics & Automation / control: map the competency to a prerequisite-aware skill node.
18.35.3.b Robotics & Automation / control: create diagnostic items whose metadata explicitly measures the intended construct.
18.35.3.c Robotics & Automation / control: cover at least two meaningful difficulty bands.
18.35.3.d Robotics & Automation / control: map the competency to at least one learning-path node.
18.35.3.e Robotics & Automation / control: verify the competency can influence mastery without fabricating evidence.
18.35.3.f Robotics & Automation / control: verify the path generator respects prerequisite ordering.
18.35.3.g Robotics & Automation / control: verify the learner result contains a reason when this skill is prioritized.
18.35.3.h Robotics & Automation / control: verify historical responses remain auditable.
18.35.3.i Robotics & Automation / control: verify insufficient evidence is possible when coverage is inadequate.
18.35.3.j Robotics & Automation / control: verify the generic engine, not a duplicate engine, handles execution.
18.35.4 Robotics & Automation / sensing: define at least one atomic competency that can be observed independently.
18.35.4.a Robotics & Automation / sensing: map the competency to a prerequisite-aware skill node.
18.35.4.b Robotics & Automation / sensing: create diagnostic items whose metadata explicitly measures the intended construct.
18.35.4.c Robotics & Automation / sensing: cover at least two meaningful difficulty bands.
18.35.4.d Robotics & Automation / sensing: map the competency to at least one learning-path node.
18.35.4.e Robotics & Automation / sensing: verify the competency can influence mastery without fabricating evidence.
18.35.4.f Robotics & Automation / sensing: verify the path generator respects prerequisite ordering.
18.35.4.g Robotics & Automation / sensing: verify the learner result contains a reason when this skill is prioritized.
18.35.4.h Robotics & Automation / sensing: verify historical responses remain auditable.
18.35.4.i Robotics & Automation / sensing: verify insufficient evidence is possible when coverage is inadequate.
18.35.4.j Robotics & Automation / sensing: verify the generic engine, not a duplicate engine, handles execution.
18.35.5 Robotics & Automation / programming: define at least one atomic competency that can be observed independently.
18.35.5.a Robotics & Automation / programming: map the competency to a prerequisite-aware skill node.
18.35.5.b Robotics & Automation / programming: create diagnostic items whose metadata explicitly measures the intended construct.
18.35.5.c Robotics & Automation / programming: cover at least two meaningful difficulty bands.
18.35.5.d Robotics & Automation / programming: map the competency to at least one learning-path node.
18.35.5.e Robotics & Automation / programming: verify the competency can influence mastery without fabricating evidence.
18.35.5.f Robotics & Automation / programming: verify the path generator respects prerequisite ordering.
18.35.5.g Robotics & Automation / programming: verify the learner result contains a reason when this skill is prioritized.
18.35.5.h Robotics & Automation / programming: verify historical responses remain auditable.
18.35.5.i Robotics & Automation / programming: verify insufficient evidence is possible when coverage is inadequate.
18.35.5.j Robotics & Automation / programming: verify the generic engine, not a duplicate engine, handles execution.
18.35.6 Robotics & Automation / robot planning: define at least one atomic competency that can be observed independently.
18.35.6.a Robotics & Automation / robot planning: map the competency to a prerequisite-aware skill node.
18.35.6.b Robotics & Automation / robot planning: create diagnostic items whose metadata explicitly measures the intended construct.
18.35.6.c Robotics & Automation / robot planning: cover at least two meaningful difficulty bands.
18.35.6.d Robotics & Automation / robot planning: map the competency to at least one learning-path node.
18.35.6.e Robotics & Automation / robot planning: verify the competency can influence mastery without fabricating evidence.
18.35.6.f Robotics & Automation / robot planning: verify the path generator respects prerequisite ordering.
18.35.6.g Robotics & Automation / robot planning: verify the learner result contains a reason when this skill is prioritized.
18.35.6.h Robotics & Automation / robot planning: verify historical responses remain auditable.
18.35.6.i Robotics & Automation / robot planning: verify insufficient evidence is possible when coverage is inadequate.
18.35.6.j Robotics & Automation / robot planning: verify the generic engine, not a duplicate engine, handles execution.
18.35.DOMAIN: Robotics & Automation must not be marked operational until its six primary skill areas above are executable end-to-end.
18.35.DOMAIN: Robotics & Automation coverage must be calculated from actual question/skill/path records.
18.35.DOMAIN: Robotics & Automation must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.35.DOMAIN: Robotics & Automation must have a diagnostic version identifier.
18.35.DOMAIN: Robotics & Automation must have at least one end-to-end automated test.
18.36.1 Skilled Trades & Craftsmanship / materials: define at least one atomic competency that can be observed independently.
18.36.1.a Skilled Trades & Craftsmanship / materials: map the competency to a prerequisite-aware skill node.
18.36.1.b Skilled Trades & Craftsmanship / materials: create diagnostic items whose metadata explicitly measures the intended construct.
18.36.1.c Skilled Trades & Craftsmanship / materials: cover at least two meaningful difficulty bands.
18.36.1.d Skilled Trades & Craftsmanship / materials: map the competency to at least one learning-path node.
18.36.1.e Skilled Trades & Craftsmanship / materials: verify the competency can influence mastery without fabricating evidence.
18.36.1.f Skilled Trades & Craftsmanship / materials: verify the path generator respects prerequisite ordering.
18.36.1.g Skilled Trades & Craftsmanship / materials: verify the learner result contains a reason when this skill is prioritized.
18.36.1.h Skilled Trades & Craftsmanship / materials: verify historical responses remain auditable.
18.36.1.i Skilled Trades & Craftsmanship / materials: verify insufficient evidence is possible when coverage is inadequate.
18.36.1.j Skilled Trades & Craftsmanship / materials: verify the generic engine, not a duplicate engine, handles execution.
18.36.2 Skilled Trades & Craftsmanship / tools: define at least one atomic competency that can be observed independently.
18.36.2.a Skilled Trades & Craftsmanship / tools: map the competency to a prerequisite-aware skill node.
18.36.2.b Skilled Trades & Craftsmanship / tools: create diagnostic items whose metadata explicitly measures the intended construct.
18.36.2.c Skilled Trades & Craftsmanship / tools: cover at least two meaningful difficulty bands.
18.36.2.d Skilled Trades & Craftsmanship / tools: map the competency to at least one learning-path node.
18.36.2.e Skilled Trades & Craftsmanship / tools: verify the competency can influence mastery without fabricating evidence.
18.36.2.f Skilled Trades & Craftsmanship / tools: verify the path generator respects prerequisite ordering.
18.36.2.g Skilled Trades & Craftsmanship / tools: verify the learner result contains a reason when this skill is prioritized.
18.36.2.h Skilled Trades & Craftsmanship / tools: verify historical responses remain auditable.
18.36.2.i Skilled Trades & Craftsmanship / tools: verify insufficient evidence is possible when coverage is inadequate.
18.36.2.j Skilled Trades & Craftsmanship / tools: verify the generic engine, not a duplicate engine, handles execution.
18.36.3 Skilled Trades & Craftsmanship / measurement: define at least one atomic competency that can be observed independently.
18.36.3.a Skilled Trades & Craftsmanship / measurement: map the competency to a prerequisite-aware skill node.
18.36.3.b Skilled Trades & Craftsmanship / measurement: create diagnostic items whose metadata explicitly measures the intended construct.
18.36.3.c Skilled Trades & Craftsmanship / measurement: cover at least two meaningful difficulty bands.
18.36.3.d Skilled Trades & Craftsmanship / measurement: map the competency to at least one learning-path node.
18.36.3.e Skilled Trades & Craftsmanship / measurement: verify the competency can influence mastery without fabricating evidence.
18.36.3.f Skilled Trades & Craftsmanship / measurement: verify the path generator respects prerequisite ordering.
18.36.3.g Skilled Trades & Craftsmanship / measurement: verify the learner result contains a reason when this skill is prioritized.
18.36.3.h Skilled Trades & Craftsmanship / measurement: verify historical responses remain auditable.
18.36.3.i Skilled Trades & Craftsmanship / measurement: verify insufficient evidence is possible when coverage is inadequate.
18.36.3.j Skilled Trades & Craftsmanship / measurement: verify the generic engine, not a duplicate engine, handles execution.
18.36.4 Skilled Trades & Craftsmanship / process sequencing: define at least one atomic competency that can be observed independently.
18.36.4.a Skilled Trades & Craftsmanship / process sequencing: map the competency to a prerequisite-aware skill node.
18.36.4.b Skilled Trades & Craftsmanship / process sequencing: create diagnostic items whose metadata explicitly measures the intended construct.
18.36.4.c Skilled Trades & Craftsmanship / process sequencing: cover at least two meaningful difficulty bands.
18.36.4.d Skilled Trades & Craftsmanship / process sequencing: map the competency to at least one learning-path node.
18.36.4.e Skilled Trades & Craftsmanship / process sequencing: verify the competency can influence mastery without fabricating evidence.
18.36.4.f Skilled Trades & Craftsmanship / process sequencing: verify the path generator respects prerequisite ordering.
18.36.4.g Skilled Trades & Craftsmanship / process sequencing: verify the learner result contains a reason when this skill is prioritized.
18.36.4.h Skilled Trades & Craftsmanship / process sequencing: verify historical responses remain auditable.
18.36.4.i Skilled Trades & Craftsmanship / process sequencing: verify insufficient evidence is possible when coverage is inadequate.
18.36.4.j Skilled Trades & Craftsmanship / process sequencing: verify the generic engine, not a duplicate engine, handles execution.
18.36.5 Skilled Trades & Craftsmanship / safety: define at least one atomic competency that can be observed independently.
18.36.5.a Skilled Trades & Craftsmanship / safety: map the competency to a prerequisite-aware skill node.
18.36.5.b Skilled Trades & Craftsmanship / safety: create diagnostic items whose metadata explicitly measures the intended construct.
18.36.5.c Skilled Trades & Craftsmanship / safety: cover at least two meaningful difficulty bands.
18.36.5.d Skilled Trades & Craftsmanship / safety: map the competency to at least one learning-path node.
18.36.5.e Skilled Trades & Craftsmanship / safety: verify the competency can influence mastery without fabricating evidence.
18.36.5.f Skilled Trades & Craftsmanship / safety: verify the path generator respects prerequisite ordering.
18.36.5.g Skilled Trades & Craftsmanship / safety: verify the learner result contains a reason when this skill is prioritized.
18.36.5.h Skilled Trades & Craftsmanship / safety: verify historical responses remain auditable.
18.36.5.i Skilled Trades & Craftsmanship / safety: verify insufficient evidence is possible when coverage is inadequate.
18.36.5.j Skilled Trades & Craftsmanship / safety: verify the generic engine, not a duplicate engine, handles execution.
18.36.6 Skilled Trades & Craftsmanship / quality: define at least one atomic competency that can be observed independently.
18.36.6.a Skilled Trades & Craftsmanship / quality: map the competency to a prerequisite-aware skill node.
18.36.6.b Skilled Trades & Craftsmanship / quality: create diagnostic items whose metadata explicitly measures the intended construct.
18.36.6.c Skilled Trades & Craftsmanship / quality: cover at least two meaningful difficulty bands.
18.36.6.d Skilled Trades & Craftsmanship / quality: map the competency to at least one learning-path node.
18.36.6.e Skilled Trades & Craftsmanship / quality: verify the competency can influence mastery without fabricating evidence.
18.36.6.f Skilled Trades & Craftsmanship / quality: verify the path generator respects prerequisite ordering.
18.36.6.g Skilled Trades & Craftsmanship / quality: verify the learner result contains a reason when this skill is prioritized.
18.36.6.h Skilled Trades & Craftsmanship / quality: verify historical responses remain auditable.
18.36.6.i Skilled Trades & Craftsmanship / quality: verify insufficient evidence is possible when coverage is inadequate.
18.36.6.j Skilled Trades & Craftsmanship / quality: verify the generic engine, not a duplicate engine, handles execution.
18.36.DOMAIN: Skilled Trades & Craftsmanship must not be marked operational until its six primary skill areas above are executable end-to-end.
18.36.DOMAIN: Skilled Trades & Craftsmanship coverage must be calculated from actual question/skill/path records.
18.36.DOMAIN: Skilled Trades & Craftsmanship must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.36.DOMAIN: Skilled Trades & Craftsmanship must have a diagnostic version identifier.
18.36.DOMAIN: Skilled Trades & Craftsmanship must have at least one end-to-end automated test.
18.37.1 Sociology / social structure: define at least one atomic competency that can be observed independently.
18.37.1.a Sociology / social structure: map the competency to a prerequisite-aware skill node.
18.37.1.b Sociology / social structure: create diagnostic items whose metadata explicitly measures the intended construct.
18.37.1.c Sociology / social structure: cover at least two meaningful difficulty bands.
18.37.1.d Sociology / social structure: map the competency to at least one learning-path node.
18.37.1.e Sociology / social structure: verify the competency can influence mastery without fabricating evidence.
18.37.1.f Sociology / social structure: verify the path generator respects prerequisite ordering.
18.37.1.g Sociology / social structure: verify the learner result contains a reason when this skill is prioritized.
18.37.1.h Sociology / social structure: verify historical responses remain auditable.
18.37.1.i Sociology / social structure: verify insufficient evidence is possible when coverage is inadequate.
18.37.1.j Sociology / social structure: verify the generic engine, not a duplicate engine, handles execution.
18.37.2 Sociology / institutions: define at least one atomic competency that can be observed independently.
18.37.2.a Sociology / institutions: map the competency to a prerequisite-aware skill node.
18.37.2.b Sociology / institutions: create diagnostic items whose metadata explicitly measures the intended construct.
18.37.2.c Sociology / institutions: cover at least two meaningful difficulty bands.
18.37.2.d Sociology / institutions: map the competency to at least one learning-path node.
18.37.2.e Sociology / institutions: verify the competency can influence mastery without fabricating evidence.
18.37.2.f Sociology / institutions: verify the path generator respects prerequisite ordering.
18.37.2.g Sociology / institutions: verify the learner result contains a reason when this skill is prioritized.
18.37.2.h Sociology / institutions: verify historical responses remain auditable.
18.37.2.i Sociology / institutions: verify insufficient evidence is possible when coverage is inadequate.
18.37.2.j Sociology / institutions: verify the generic engine, not a duplicate engine, handles execution.
18.37.3 Sociology / culture: define at least one atomic competency that can be observed independently.
18.37.3.a Sociology / culture: map the competency to a prerequisite-aware skill node.
18.37.3.b Sociology / culture: create diagnostic items whose metadata explicitly measures the intended construct.
18.37.3.c Sociology / culture: cover at least two meaningful difficulty bands.
18.37.3.d Sociology / culture: map the competency to at least one learning-path node.
18.37.3.e Sociology / culture: verify the competency can influence mastery without fabricating evidence.
18.37.3.f Sociology / culture: verify the path generator respects prerequisite ordering.
18.37.3.g Sociology / culture: verify the learner result contains a reason when this skill is prioritized.
18.37.3.h Sociology / culture: verify historical responses remain auditable.
18.37.3.i Sociology / culture: verify insufficient evidence is possible when coverage is inadequate.
18.37.3.j Sociology / culture: verify the generic engine, not a duplicate engine, handles execution.
18.37.4 Sociology / inequality: define at least one atomic competency that can be observed independently.
18.37.4.a Sociology / inequality: map the competency to a prerequisite-aware skill node.
18.37.4.b Sociology / inequality: create diagnostic items whose metadata explicitly measures the intended construct.
18.37.4.c Sociology / inequality: cover at least two meaningful difficulty bands.
18.37.4.d Sociology / inequality: map the competency to at least one learning-path node.
18.37.4.e Sociology / inequality: verify the competency can influence mastery without fabricating evidence.
18.37.4.f Sociology / inequality: verify the path generator respects prerequisite ordering.
18.37.4.g Sociology / inequality: verify the learner result contains a reason when this skill is prioritized.
18.37.4.h Sociology / inequality: verify historical responses remain auditable.
18.37.4.i Sociology / inequality: verify insufficient evidence is possible when coverage is inadequate.
18.37.4.j Sociology / inequality: verify the generic engine, not a duplicate engine, handles execution.
18.37.5 Sociology / research methods: define at least one atomic competency that can be observed independently.
18.37.5.a Sociology / research methods: map the competency to a prerequisite-aware skill node.
18.37.5.b Sociology / research methods: create diagnostic items whose metadata explicitly measures the intended construct.
18.37.5.c Sociology / research methods: cover at least two meaningful difficulty bands.
18.37.5.d Sociology / research methods: map the competency to at least one learning-path node.
18.37.5.e Sociology / research methods: verify the competency can influence mastery without fabricating evidence.
18.37.5.f Sociology / research methods: verify the path generator respects prerequisite ordering.
18.37.5.g Sociology / research methods: verify the learner result contains a reason when this skill is prioritized.
18.37.5.h Sociology / research methods: verify historical responses remain auditable.
18.37.5.i Sociology / research methods: verify insufficient evidence is possible when coverage is inadequate.
18.37.5.j Sociology / research methods: verify the generic engine, not a duplicate engine, handles execution.
18.37.6 Sociology / social interaction: define at least one atomic competency that can be observed independently.
18.37.6.a Sociology / social interaction: map the competency to a prerequisite-aware skill node.
18.37.6.b Sociology / social interaction: create diagnostic items whose metadata explicitly measures the intended construct.
18.37.6.c Sociology / social interaction: cover at least two meaningful difficulty bands.
18.37.6.d Sociology / social interaction: map the competency to at least one learning-path node.
18.37.6.e Sociology / social interaction: verify the competency can influence mastery without fabricating evidence.
18.37.6.f Sociology / social interaction: verify the path generator respects prerequisite ordering.
18.37.6.g Sociology / social interaction: verify the learner result contains a reason when this skill is prioritized.
18.37.6.h Sociology / social interaction: verify historical responses remain auditable.
18.37.6.i Sociology / social interaction: verify insufficient evidence is possible when coverage is inadequate.
18.37.6.j Sociology / social interaction: verify the generic engine, not a duplicate engine, handles execution.
18.37.DOMAIN: Sociology must not be marked operational until its six primary skill areas above are executable end-to-end.
18.37.DOMAIN: Sociology coverage must be calculated from actual question/skill/path records.
18.37.DOMAIN: Sociology must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.37.DOMAIN: Sociology must have a diagnostic version identifier.
18.37.DOMAIN: Sociology must have at least one end-to-end automated test.
18.38.1 Software Engineering / requirements: define at least one atomic competency that can be observed independently.
18.38.1.a Software Engineering / requirements: map the competency to a prerequisite-aware skill node.
18.38.1.b Software Engineering / requirements: create diagnostic items whose metadata explicitly measures the intended construct.
18.38.1.c Software Engineering / requirements: cover at least two meaningful difficulty bands.
18.38.1.d Software Engineering / requirements: map the competency to at least one learning-path node.
18.38.1.e Software Engineering / requirements: verify the competency can influence mastery without fabricating evidence.
18.38.1.f Software Engineering / requirements: verify the path generator respects prerequisite ordering.
18.38.1.g Software Engineering / requirements: verify the learner result contains a reason when this skill is prioritized.
18.38.1.h Software Engineering / requirements: verify historical responses remain auditable.
18.38.1.i Software Engineering / requirements: verify insufficient evidence is possible when coverage is inadequate.
18.38.1.j Software Engineering / requirements: verify the generic engine, not a duplicate engine, handles execution.
18.38.2 Software Engineering / architecture: define at least one atomic competency that can be observed independently.
18.38.2.a Software Engineering / architecture: map the competency to a prerequisite-aware skill node.
18.38.2.b Software Engineering / architecture: create diagnostic items whose metadata explicitly measures the intended construct.
18.38.2.c Software Engineering / architecture: cover at least two meaningful difficulty bands.
18.38.2.d Software Engineering / architecture: map the competency to at least one learning-path node.
18.38.2.e Software Engineering / architecture: verify the competency can influence mastery without fabricating evidence.
18.38.2.f Software Engineering / architecture: verify the path generator respects prerequisite ordering.
18.38.2.g Software Engineering / architecture: verify the learner result contains a reason when this skill is prioritized.
18.38.2.h Software Engineering / architecture: verify historical responses remain auditable.
18.38.2.i Software Engineering / architecture: verify insufficient evidence is possible when coverage is inadequate.
18.38.2.j Software Engineering / architecture: verify the generic engine, not a duplicate engine, handles execution.
18.38.3 Software Engineering / design: define at least one atomic competency that can be observed independently.
18.38.3.a Software Engineering / design: map the competency to a prerequisite-aware skill node.
18.38.3.b Software Engineering / design: create diagnostic items whose metadata explicitly measures the intended construct.
18.38.3.c Software Engineering / design: cover at least two meaningful difficulty bands.
18.38.3.d Software Engineering / design: map the competency to at least one learning-path node.
18.38.3.e Software Engineering / design: verify the competency can influence mastery without fabricating evidence.
18.38.3.f Software Engineering / design: verify the path generator respects prerequisite ordering.
18.38.3.g Software Engineering / design: verify the learner result contains a reason when this skill is prioritized.
18.38.3.h Software Engineering / design: verify historical responses remain auditable.
18.38.3.i Software Engineering / design: verify insufficient evidence is possible when coverage is inadequate.
18.38.3.j Software Engineering / design: verify the generic engine, not a duplicate engine, handles execution.
18.38.4 Software Engineering / testing: define at least one atomic competency that can be observed independently.
18.38.4.a Software Engineering / testing: map the competency to a prerequisite-aware skill node.
18.38.4.b Software Engineering / testing: create diagnostic items whose metadata explicitly measures the intended construct.
18.38.4.c Software Engineering / testing: cover at least two meaningful difficulty bands.
18.38.4.d Software Engineering / testing: map the competency to at least one learning-path node.
18.38.4.e Software Engineering / testing: verify the competency can influence mastery without fabricating evidence.
18.38.4.f Software Engineering / testing: verify the path generator respects prerequisite ordering.
18.38.4.g Software Engineering / testing: verify the learner result contains a reason when this skill is prioritized.
18.38.4.h Software Engineering / testing: verify historical responses remain auditable.
18.38.4.i Software Engineering / testing: verify insufficient evidence is possible when coverage is inadequate.
18.38.4.j Software Engineering / testing: verify the generic engine, not a duplicate engine, handles execution.
18.38.5 Software Engineering / debugging: define at least one atomic competency that can be observed independently.
18.38.5.a Software Engineering / debugging: map the competency to a prerequisite-aware skill node.
18.38.5.b Software Engineering / debugging: create diagnostic items whose metadata explicitly measures the intended construct.
18.38.5.c Software Engineering / debugging: cover at least two meaningful difficulty bands.
18.38.5.d Software Engineering / debugging: map the competency to at least one learning-path node.
18.38.5.e Software Engineering / debugging: verify the competency can influence mastery without fabricating evidence.
18.38.5.f Software Engineering / debugging: verify the path generator respects prerequisite ordering.
18.38.5.g Software Engineering / debugging: verify the learner result contains a reason when this skill is prioritized.
18.38.5.h Software Engineering / debugging: verify historical responses remain auditable.
18.38.5.i Software Engineering / debugging: verify insufficient evidence is possible when coverage is inadequate.
18.38.5.j Software Engineering / debugging: verify the generic engine, not a duplicate engine, handles execution.
18.38.6 Software Engineering / maintenance: define at least one atomic competency that can be observed independently.
18.38.6.a Software Engineering / maintenance: map the competency to a prerequisite-aware skill node.
18.38.6.b Software Engineering / maintenance: create diagnostic items whose metadata explicitly measures the intended construct.
18.38.6.c Software Engineering / maintenance: cover at least two meaningful difficulty bands.
18.38.6.d Software Engineering / maintenance: map the competency to at least one learning-path node.
18.38.6.e Software Engineering / maintenance: verify the competency can influence mastery without fabricating evidence.
18.38.6.f Software Engineering / maintenance: verify the path generator respects prerequisite ordering.
18.38.6.g Software Engineering / maintenance: verify the learner result contains a reason when this skill is prioritized.
18.38.6.h Software Engineering / maintenance: verify historical responses remain auditable.
18.38.6.i Software Engineering / maintenance: verify insufficient evidence is possible when coverage is inadequate.
18.38.6.j Software Engineering / maintenance: verify the generic engine, not a duplicate engine, handles execution.
18.38.DOMAIN: Software Engineering must not be marked operational until its six primary skill areas above are executable end-to-end.
18.38.DOMAIN: Software Engineering coverage must be calculated from actual question/skill/path records.
18.38.DOMAIN: Software Engineering must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.38.DOMAIN: Software Engineering must have a diagnostic version identifier.
18.38.DOMAIN: Software Engineering must have at least one end-to-end automated test.
18.39.1 Sports Science & Physical Performance / biomechanics: define at least one atomic competency that can be observed independently.
18.39.1.a Sports Science & Physical Performance / biomechanics: map the competency to a prerequisite-aware skill node.
18.39.1.b Sports Science & Physical Performance / biomechanics: create diagnostic items whose metadata explicitly measures the intended construct.
18.39.1.c Sports Science & Physical Performance / biomechanics: cover at least two meaningful difficulty bands.
18.39.1.d Sports Science & Physical Performance / biomechanics: map the competency to at least one learning-path node.
18.39.1.e Sports Science & Physical Performance / biomechanics: verify the competency can influence mastery without fabricating evidence.
18.39.1.f Sports Science & Physical Performance / biomechanics: verify the path generator respects prerequisite ordering.
18.39.1.g Sports Science & Physical Performance / biomechanics: verify the learner result contains a reason when this skill is prioritized.
18.39.1.h Sports Science & Physical Performance / biomechanics: verify historical responses remain auditable.
18.39.1.i Sports Science & Physical Performance / biomechanics: verify insufficient evidence is possible when coverage is inadequate.
18.39.1.j Sports Science & Physical Performance / biomechanics: verify the generic engine, not a duplicate engine, handles execution.
18.39.2 Sports Science & Physical Performance / physiology: define at least one atomic competency that can be observed independently.
18.39.2.a Sports Science & Physical Performance / physiology: map the competency to a prerequisite-aware skill node.
18.39.2.b Sports Science & Physical Performance / physiology: create diagnostic items whose metadata explicitly measures the intended construct.
18.39.2.c Sports Science & Physical Performance / physiology: cover at least two meaningful difficulty bands.
18.39.2.d Sports Science & Physical Performance / physiology: map the competency to at least one learning-path node.
18.39.2.e Sports Science & Physical Performance / physiology: verify the competency can influence mastery without fabricating evidence.
18.39.2.f Sports Science & Physical Performance / physiology: verify the path generator respects prerequisite ordering.
18.39.2.g Sports Science & Physical Performance / physiology: verify the learner result contains a reason when this skill is prioritized.
18.39.2.h Sports Science & Physical Performance / physiology: verify historical responses remain auditable.
18.39.2.i Sports Science & Physical Performance / physiology: verify insufficient evidence is possible when coverage is inadequate.
18.39.2.j Sports Science & Physical Performance / physiology: verify the generic engine, not a duplicate engine, handles execution.
18.39.3 Sports Science & Physical Performance / training: define at least one atomic competency that can be observed independently.
18.39.3.a Sports Science & Physical Performance / training: map the competency to a prerequisite-aware skill node.
18.39.3.b Sports Science & Physical Performance / training: create diagnostic items whose metadata explicitly measures the intended construct.
18.39.3.c Sports Science & Physical Performance / training: cover at least two meaningful difficulty bands.
18.39.3.d Sports Science & Physical Performance / training: map the competency to at least one learning-path node.
18.39.3.e Sports Science & Physical Performance / training: verify the competency can influence mastery without fabricating evidence.
18.39.3.f Sports Science & Physical Performance / training: verify the path generator respects prerequisite ordering.
18.39.3.g Sports Science & Physical Performance / training: verify the learner result contains a reason when this skill is prioritized.
18.39.3.h Sports Science & Physical Performance / training: verify historical responses remain auditable.
18.39.3.i Sports Science & Physical Performance / training: verify insufficient evidence is possible when coverage is inadequate.
18.39.3.j Sports Science & Physical Performance / training: verify the generic engine, not a duplicate engine, handles execution.
18.39.4 Sports Science & Physical Performance / recovery: define at least one atomic competency that can be observed independently.
18.39.4.a Sports Science & Physical Performance / recovery: map the competency to a prerequisite-aware skill node.
18.39.4.b Sports Science & Physical Performance / recovery: create diagnostic items whose metadata explicitly measures the intended construct.
18.39.4.c Sports Science & Physical Performance / recovery: cover at least two meaningful difficulty bands.
18.39.4.d Sports Science & Physical Performance / recovery: map the competency to at least one learning-path node.
18.39.4.e Sports Science & Physical Performance / recovery: verify the competency can influence mastery without fabricating evidence.
18.39.4.f Sports Science & Physical Performance / recovery: verify the path generator respects prerequisite ordering.
18.39.4.g Sports Science & Physical Performance / recovery: verify the learner result contains a reason when this skill is prioritized.
18.39.4.h Sports Science & Physical Performance / recovery: verify historical responses remain auditable.
18.39.4.i Sports Science & Physical Performance / recovery: verify insufficient evidence is possible when coverage is inadequate.
18.39.4.j Sports Science & Physical Performance / recovery: verify the generic engine, not a duplicate engine, handles execution.
18.39.5 Sports Science & Physical Performance / nutrition: define at least one atomic competency that can be observed independently.
18.39.5.a Sports Science & Physical Performance / nutrition: map the competency to a prerequisite-aware skill node.
18.39.5.b Sports Science & Physical Performance / nutrition: create diagnostic items whose metadata explicitly measures the intended construct.
18.39.5.c Sports Science & Physical Performance / nutrition: cover at least two meaningful difficulty bands.
18.39.5.d Sports Science & Physical Performance / nutrition: map the competency to at least one learning-path node.
18.39.5.e Sports Science & Physical Performance / nutrition: verify the competency can influence mastery without fabricating evidence.
18.39.5.f Sports Science & Physical Performance / nutrition: verify the path generator respects prerequisite ordering.
18.39.5.g Sports Science & Physical Performance / nutrition: verify the learner result contains a reason when this skill is prioritized.
18.39.5.h Sports Science & Physical Performance / nutrition: verify historical responses remain auditable.
18.39.5.i Sports Science & Physical Performance / nutrition: verify insufficient evidence is possible when coverage is inadequate.
18.39.5.j Sports Science & Physical Performance / nutrition: verify the generic engine, not a duplicate engine, handles execution.
18.39.6 Sports Science & Physical Performance / performance analysis: define at least one atomic competency that can be observed independently.
18.39.6.a Sports Science & Physical Performance / performance analysis: map the competency to a prerequisite-aware skill node.
18.39.6.b Sports Science & Physical Performance / performance analysis: create diagnostic items whose metadata explicitly measures the intended construct.
18.39.6.c Sports Science & Physical Performance / performance analysis: cover at least two meaningful difficulty bands.
18.39.6.d Sports Science & Physical Performance / performance analysis: map the competency to at least one learning-path node.
18.39.6.e Sports Science & Physical Performance / performance analysis: verify the competency can influence mastery without fabricating evidence.
18.39.6.f Sports Science & Physical Performance / performance analysis: verify the path generator respects prerequisite ordering.
18.39.6.g Sports Science & Physical Performance / performance analysis: verify the learner result contains a reason when this skill is prioritized.
18.39.6.h Sports Science & Physical Performance / performance analysis: verify historical responses remain auditable.
18.39.6.i Sports Science & Physical Performance / performance analysis: verify insufficient evidence is possible when coverage is inadequate.
18.39.6.j Sports Science & Physical Performance / performance analysis: verify the generic engine, not a duplicate engine, handles execution.
18.39.DOMAIN: Sports Science & Physical Performance must not be marked operational until its six primary skill areas above are executable end-to-end.
18.39.DOMAIN: Sports Science & Physical Performance coverage must be calculated from actual question/skill/path records.
18.39.DOMAIN: Sports Science & Physical Performance must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.39.DOMAIN: Sports Science & Physical Performance must have a diagnostic version identifier.
18.39.DOMAIN: Sports Science & Physical Performance must have at least one end-to-end automated test.
18.40.1 Visual Arts & Design / composition: define at least one atomic competency that can be observed independently.
18.40.1.a Visual Arts & Design / composition: map the competency to a prerequisite-aware skill node.
18.40.1.b Visual Arts & Design / composition: create diagnostic items whose metadata explicitly measures the intended construct.
18.40.1.c Visual Arts & Design / composition: cover at least two meaningful difficulty bands.
18.40.1.d Visual Arts & Design / composition: map the competency to at least one learning-path node.
18.40.1.e Visual Arts & Design / composition: verify the competency can influence mastery without fabricating evidence.
18.40.1.f Visual Arts & Design / composition: verify the path generator respects prerequisite ordering.
18.40.1.g Visual Arts & Design / composition: verify the learner result contains a reason when this skill is prioritized.
18.40.1.h Visual Arts & Design / composition: verify historical responses remain auditable.
18.40.1.i Visual Arts & Design / composition: verify insufficient evidence is possible when coverage is inadequate.
18.40.1.j Visual Arts & Design / composition: verify the generic engine, not a duplicate engine, handles execution.
18.40.2 Visual Arts & Design / color: define at least one atomic competency that can be observed independently.
18.40.2.a Visual Arts & Design / color: map the competency to a prerequisite-aware skill node.
18.40.2.b Visual Arts & Design / color: create diagnostic items whose metadata explicitly measures the intended construct.
18.40.2.c Visual Arts & Design / color: cover at least two meaningful difficulty bands.
18.40.2.d Visual Arts & Design / color: map the competency to at least one learning-path node.
18.40.2.e Visual Arts & Design / color: verify the competency can influence mastery without fabricating evidence.
18.40.2.f Visual Arts & Design / color: verify the path generator respects prerequisite ordering.
18.40.2.g Visual Arts & Design / color: verify the learner result contains a reason when this skill is prioritized.
18.40.2.h Visual Arts & Design / color: verify historical responses remain auditable.
18.40.2.i Visual Arts & Design / color: verify insufficient evidence is possible when coverage is inadequate.
18.40.2.j Visual Arts & Design / color: verify the generic engine, not a duplicate engine, handles execution.
18.40.3 Visual Arts & Design / form: define at least one atomic competency that can be observed independently.
18.40.3.a Visual Arts & Design / form: map the competency to a prerequisite-aware skill node.
18.40.3.b Visual Arts & Design / form: create diagnostic items whose metadata explicitly measures the intended construct.
18.40.3.c Visual Arts & Design / form: cover at least two meaningful difficulty bands.
18.40.3.d Visual Arts & Design / form: map the competency to at least one learning-path node.
18.40.3.e Visual Arts & Design / form: verify the competency can influence mastery without fabricating evidence.
18.40.3.f Visual Arts & Design / form: verify the path generator respects prerequisite ordering.
18.40.3.g Visual Arts & Design / form: verify the learner result contains a reason when this skill is prioritized.
18.40.3.h Visual Arts & Design / form: verify historical responses remain auditable.
18.40.3.i Visual Arts & Design / form: verify insufficient evidence is possible when coverage is inadequate.
18.40.3.j Visual Arts & Design / form: verify the generic engine, not a duplicate engine, handles execution.
18.40.4 Visual Arts & Design / visual hierarchy: define at least one atomic competency that can be observed independently.
18.40.4.a Visual Arts & Design / visual hierarchy: map the competency to a prerequisite-aware skill node.
18.40.4.b Visual Arts & Design / visual hierarchy: create diagnostic items whose metadata explicitly measures the intended construct.
18.40.4.c Visual Arts & Design / visual hierarchy: cover at least two meaningful difficulty bands.
18.40.4.d Visual Arts & Design / visual hierarchy: map the competency to at least one learning-path node.
18.40.4.e Visual Arts & Design / visual hierarchy: verify the competency can influence mastery without fabricating evidence.
18.40.4.f Visual Arts & Design / visual hierarchy: verify the path generator respects prerequisite ordering.
18.40.4.g Visual Arts & Design / visual hierarchy: verify the learner result contains a reason when this skill is prioritized.
18.40.4.h Visual Arts & Design / visual hierarchy: verify historical responses remain auditable.
18.40.4.i Visual Arts & Design / visual hierarchy: verify insufficient evidence is possible when coverage is inadequate.
18.40.4.j Visual Arts & Design / visual hierarchy: verify the generic engine, not a duplicate engine, handles execution.
18.40.5 Visual Arts & Design / design process: define at least one atomic competency that can be observed independently.
18.40.5.a Visual Arts & Design / design process: map the competency to a prerequisite-aware skill node.
18.40.5.b Visual Arts & Design / design process: create diagnostic items whose metadata explicitly measures the intended construct.
18.40.5.c Visual Arts & Design / design process: cover at least two meaningful difficulty bands.
18.40.5.d Visual Arts & Design / design process: map the competency to at least one learning-path node.
18.40.5.e Visual Arts & Design / design process: verify the competency can influence mastery without fabricating evidence.
18.40.5.f Visual Arts & Design / design process: verify the path generator respects prerequisite ordering.
18.40.5.g Visual Arts & Design / design process: verify the learner result contains a reason when this skill is prioritized.
18.40.5.h Visual Arts & Design / design process: verify historical responses remain auditable.
18.40.5.i Visual Arts & Design / design process: verify insufficient evidence is possible when coverage is inadequate.
18.40.5.j Visual Arts & Design / design process: verify the generic engine, not a duplicate engine, handles execution.
18.40.6 Visual Arts & Design / critique: define at least one atomic competency that can be observed independently.
18.40.6.a Visual Arts & Design / critique: map the competency to a prerequisite-aware skill node.
18.40.6.b Visual Arts & Design / critique: create diagnostic items whose metadata explicitly measures the intended construct.
18.40.6.c Visual Arts & Design / critique: cover at least two meaningful difficulty bands.
18.40.6.d Visual Arts & Design / critique: map the competency to at least one learning-path node.
18.40.6.e Visual Arts & Design / critique: verify the competency can influence mastery without fabricating evidence.
18.40.6.f Visual Arts & Design / critique: verify the path generator respects prerequisite ordering.
18.40.6.g Visual Arts & Design / critique: verify the learner result contains a reason when this skill is prioritized.
18.40.6.h Visual Arts & Design / critique: verify historical responses remain auditable.
18.40.6.i Visual Arts & Design / critique: verify insufficient evidence is possible when coverage is inadequate.
18.40.6.j Visual Arts & Design / critique: verify the generic engine, not a duplicate engine, handles execution.
18.40.DOMAIN: Visual Arts & Design must not be marked operational until its six primary skill areas above are executable end-to-end.
18.40.DOMAIN: Visual Arts & Design coverage must be calculated from actual question/skill/path records.
18.40.DOMAIN: Visual Arts & Design must have a domain-specific strategy modifier set where disciplinary demands justify it.
18.40.DOMAIN: Visual Arts & Design must have a diagnostic version identifier.
18.40.DOMAIN: Visual Arts & Design must have at least one end-to-end automated test.
# 19. AGENT EXECUTION PROCEDURE
19.1 Read the repository architecture before modifying code.
19.2 Locate existing R1 types.
19.3 Locate placement calculation.
19.4 Locate levelFromMastery.
19.5 Locate assessment attempt creation.
19.6 Locate assessment submission.
19.7 Locate question serialization.
19.8 Locate Welcome UI.
19.9 Locate Welcome middleware.
19.10 Locate lesson generation.
19.11 Locate progress/adaptation.
19.12 Locate path persistence.
19.13 Locate existing migrations.
19.14 Locate current question banks.
19.15 Locate current domain registry.
19.16 Build a dependency graph of the current implementation.
19.17 Compare each current capability against this specification.
19.18 Implement missing foundations before adding UI.
19.19 Implement database schema before relying on new persisted fields.
19.20 Implement server-side assessment integrity before changing the UI.
19.21 Implement evidence extraction before profile classification.
19.22 Implement profile classification before strategy composition.
19.23 Implement strategy composition before path generation.
19.24 Implement path generation before presenting personalized results.
19.25 Wire strategy into actual lesson/path behavior.
19.26 Wire progress observations into adaptation.
19.27 Add tests at each layer.
19.28 Run TypeScript.
19.29 Run unit tests.
19.30 Run migration validation.
19.31 Run production build.
19.32 Run E2E.
19.33 Inspect the real browser flow manually.
19.34 Verify a wrong first answer advances.
19.35 Verify the browser cannot see the answer key.
19.36 Verify the timer starts without user interaction.
19.37 Verify the final result changes when evidence changes.
19.38 Verify two different learner evidence sets can produce different paths.
19.39 Verify two learners with identical evidence receive the same deterministic result.
19.40 Verify an insufficient bank cannot claim full coverage.
# 20. REQUIRED FINAL REPORT
20.1 List every file created or modified.
20.2 List every migration created or modified.
20.3 List every domain that is genuinely operational.
20.4 For every domain, report question count, skill count, difficulty coverage, and integration-test status.
20.5 List every domain that remains incomplete.
20.6 Explain why each incomplete domain is incomplete.
20.7 Report whether any 'Coming soon' UI remains and whether each occurrence is justified.
20.8 Report the exact deterministic dimensions used.
20.9 Report evidence thresholds.
20.10 Report the ten profile rules.
20.11 Report the strategy parameters and where each is consumed.
20.12 Report the path ordering algorithm.
20.13 Report how prerequisites are enforced.
20.14 Report how first-answer integrity is enforced.
20.15 Report how timers are persisted and validated.
20.16 Report the database migration status.
20.17 Report TypeScript result.
20.18 Report unit-test result.
20.19 Report build result.
20.20 Report E2E result.
20.21 Report any known limitation without disguising it as completion.
20.22 Never claim a feature is complete merely because its UI exists.
# 21. QUESTION DESIGN CONTRACT
21.1 recall: measures retrieval of a defined fact or concept.
21.1.a Questions of type recall must only be used in domains where the construct is meaningful.
21.1.b Questions of type recall must declare the skill and dimension being measured.
21.1.c Questions of type recall must have a defensible answer specification.
21.1.d Questions of type recall must have a calibrated or explicitly provisional difficulty.
21.1.e Questions of type recall must contribute to the diagnostic only when their evidence is valid.
21.2 application: requires applying a known rule to a concrete situation.
21.2.a Questions of type application must only be used in domains where the construct is meaningful.
21.2.b Questions of type application must declare the skill and dimension being measured.
21.2.c Questions of type application must have a defensible answer specification.
21.2.d Questions of type application must have a calibrated or explicitly provisional difficulty.
21.2.e Questions of type application must contribute to the diagnostic only when their evidence is valid.
21.3 reasoning: requires multiple linked inferences.
21.3.a Questions of type reasoning must only be used in domains where the construct is meaningful.
21.3.b Questions of type reasoning must declare the skill and dimension being measured.
21.3.c Questions of type reasoning must have a defensible answer specification.
21.3.d Questions of type reasoning must have a calibrated or explicitly provisional difficulty.
21.3.e Questions of type reasoning must contribute to the diagnostic only when their evidence is valid.
21.4 transfer: requires applying knowledge to an unfamiliar representation or context.
21.4.a Questions of type transfer must only be used in domains where the construct is meaningful.
21.4.b Questions of type transfer must declare the skill and dimension being measured.
21.4.c Questions of type transfer must have a defensible answer specification.
21.4.d Questions of type transfer must have a calibrated or explicitly provisional difficulty.
21.4.e Questions of type transfer must contribute to the diagnostic only when their evidence is valid.
21.5 diagnostic misconception: targets a known conceptual distinction without revealing the answer.
21.5.a Questions of type diagnostic misconception must only be used in domains where the construct is meaningful.
21.5.b Questions of type diagnostic misconception must declare the skill and dimension being measured.
21.5.c Questions of type diagnostic misconception must have a defensible answer specification.
21.5.d Questions of type diagnostic misconception must have a calibrated or explicitly provisional difficulty.
21.5.e Questions of type diagnostic misconception must contribute to the diagnostic only when their evidence is valid.
21.6 comparison: requires selecting or explaining differences between related concepts.
21.6.a Questions of type comparison must only be used in domains where the construct is meaningful.
21.6.b Questions of type comparison must declare the skill and dimension being measured.
21.6.c Questions of type comparison must have a defensible answer specification.
21.6.d Questions of type comparison must have a calibrated or explicitly provisional difficulty.
21.6.e Questions of type comparison must contribute to the diagnostic only when their evidence is valid.
21.7 estimation: tests quantitative or order-of-magnitude reasoning where appropriate.
21.7.a Questions of type estimation must only be used in domains where the construct is meaningful.
21.7.b Questions of type estimation must declare the skill and dimension being measured.
21.7.c Questions of type estimation must have a defensible answer specification.
21.7.d Questions of type estimation must have a calibrated or explicitly provisional difficulty.
21.7.e Questions of type estimation must contribute to the diagnostic only when their evidence is valid.
21.8 sequence: tests procedural or causal ordering where appropriate.
21.8.a Questions of type sequence must only be used in domains where the construct is meaningful.
21.8.b Questions of type sequence must declare the skill and dimension being measured.
21.8.c Questions of type sequence must have a defensible answer specification.
21.8.d Questions of type sequence must have a calibrated or explicitly provisional difficulty.
21.8.e Questions of type sequence must contribute to the diagnostic only when their evidence is valid.

# 22.1 DEEP OPERATIONAL CONTRACT — Agriculture
22.1.1 Define the observable outcome for Agriculture::soil science; it must be something a learner can demonstrate.
22.1.1 Define the prerequisite set for Agriculture::soil science; empty is allowed only when the skill is genuinely foundational.
22.1.1 Define at least one misconception or failure mode for Agriculture::soil science.
22.1.1 Define at least one assessment representation for Agriculture::soil science.
22.1.1 Define at least one application task for Agriculture::soil science.
22.1.1 Define at least one progression criterion for Agriculture::soil science.
22.1.1 Define what evidence counts as mastery for Agriculture::soil science.
22.1.1 Define what evidence counts as unstable mastery for Agriculture::soil science.
22.1.1 Define when remediation is required for Agriculture::soil science.
22.1.1 Define when transfer is appropriate for Agriculture::soil science.
22.1.1 Define how the learner strategy modifies instruction for Agriculture::soil science.
22.1.1 Define how a path node represents Agriculture::soil science.
22.1.1 Define the learner-readable reason when Agriculture::soil science becomes the next path target.
22.1.1 Define the evidence needed before Agriculture::soil science can unlock a dependent skill.
22.1.1 Define at least one regression test for Agriculture::soil science.
22.1.2 Define the observable outcome for Agriculture::crop production; it must be something a learner can demonstrate.
22.1.2 Define the prerequisite set for Agriculture::crop production; empty is allowed only when the skill is genuinely foundational.
22.1.2 Define at least one misconception or failure mode for Agriculture::crop production.
22.1.2 Define at least one assessment representation for Agriculture::crop production.
22.1.2 Define at least one application task for Agriculture::crop production.
22.1.2 Define at least one progression criterion for Agriculture::crop production.
22.1.2 Define what evidence counts as mastery for Agriculture::crop production.
22.1.2 Define what evidence counts as unstable mastery for Agriculture::crop production.
22.1.2 Define when remediation is required for Agriculture::crop production.
22.1.2 Define when transfer is appropriate for Agriculture::crop production.
22.1.2 Define how the learner strategy modifies instruction for Agriculture::crop production.
22.1.2 Define how a path node represents Agriculture::crop production.
22.1.2 Define the learner-readable reason when Agriculture::crop production becomes the next path target.
22.1.2 Define the evidence needed before Agriculture::crop production can unlock a dependent skill.
22.1.2 Define at least one regression test for Agriculture::crop production.
22.1.3 Define the observable outcome for Agriculture::plant biology; it must be something a learner can demonstrate.
22.1.3 Define the prerequisite set for Agriculture::plant biology; empty is allowed only when the skill is genuinely foundational.
22.1.3 Define at least one misconception or failure mode for Agriculture::plant biology.
22.1.3 Define at least one assessment representation for Agriculture::plant biology.
22.1.3 Define at least one application task for Agriculture::plant biology.
22.1.3 Define at least one progression criterion for Agriculture::plant biology.
22.1.3 Define what evidence counts as mastery for Agriculture::plant biology.
22.1.3 Define what evidence counts as unstable mastery for Agriculture::plant biology.
22.1.3 Define when remediation is required for Agriculture::plant biology.
22.1.3 Define when transfer is appropriate for Agriculture::plant biology.
22.1.3 Define how the learner strategy modifies instruction for Agriculture::plant biology.
22.1.3 Define how a path node represents Agriculture::plant biology.
22.1.3 Define the learner-readable reason when Agriculture::plant biology becomes the next path target.
22.1.3 Define the evidence needed before Agriculture::plant biology can unlock a dependent skill.
22.1.3 Define at least one regression test for Agriculture::plant biology.
22.1.4 Define the observable outcome for Agriculture::irrigation; it must be something a learner can demonstrate.
22.1.4 Define the prerequisite set for Agriculture::irrigation; empty is allowed only when the skill is genuinely foundational.
22.1.4 Define at least one misconception or failure mode for Agriculture::irrigation.
22.1.4 Define at least one assessment representation for Agriculture::irrigation.
22.1.4 Define at least one application task for Agriculture::irrigation.
22.1.4 Define at least one progression criterion for Agriculture::irrigation.
22.1.4 Define what evidence counts as mastery for Agriculture::irrigation.
22.1.4 Define what evidence counts as unstable mastery for Agriculture::irrigation.
22.1.4 Define when remediation is required for Agriculture::irrigation.
22.1.4 Define when transfer is appropriate for Agriculture::irrigation.
22.1.4 Define how the learner strategy modifies instruction for Agriculture::irrigation.
22.1.4 Define how a path node represents Agriculture::irrigation.
22.1.4 Define the learner-readable reason when Agriculture::irrigation becomes the next path target.
22.1.4 Define the evidence needed before Agriculture::irrigation can unlock a dependent skill.
22.1.4 Define at least one regression test for Agriculture::irrigation.
22.1.5 Define the observable outcome for Agriculture::livestock; it must be something a learner can demonstrate.
22.1.5 Define the prerequisite set for Agriculture::livestock; empty is allowed only when the skill is genuinely foundational.
22.1.5 Define at least one misconception or failure mode for Agriculture::livestock.
22.1.5 Define at least one assessment representation for Agriculture::livestock.
22.1.5 Define at least one application task for Agriculture::livestock.
22.1.5 Define at least one progression criterion for Agriculture::livestock.
22.1.5 Define what evidence counts as mastery for Agriculture::livestock.
22.1.5 Define what evidence counts as unstable mastery for Agriculture::livestock.
22.1.5 Define when remediation is required for Agriculture::livestock.
22.1.5 Define when transfer is appropriate for Agriculture::livestock.
22.1.5 Define how the learner strategy modifies instruction for Agriculture::livestock.
22.1.5 Define how a path node represents Agriculture::livestock.
22.1.5 Define the learner-readable reason when Agriculture::livestock becomes the next path target.
22.1.5 Define the evidence needed before Agriculture::livestock can unlock a dependent skill.
22.1.5 Define at least one regression test for Agriculture::livestock.
22.1.6 Define the observable outcome for Agriculture::farm economics; it must be something a learner can demonstrate.
22.1.6 Define the prerequisite set for Agriculture::farm economics; empty is allowed only when the skill is genuinely foundational.
22.1.6 Define at least one misconception or failure mode for Agriculture::farm economics.
22.1.6 Define at least one assessment representation for Agriculture::farm economics.
22.1.6 Define at least one application task for Agriculture::farm economics.
22.1.6 Define at least one progression criterion for Agriculture::farm economics.
22.1.6 Define what evidence counts as mastery for Agriculture::farm economics.
22.1.6 Define what evidence counts as unstable mastery for Agriculture::farm economics.
22.1.6 Define when remediation is required for Agriculture::farm economics.
22.1.6 Define when transfer is appropriate for Agriculture::farm economics.
22.1.6 Define how the learner strategy modifies instruction for Agriculture::farm economics.
22.1.6 Define how a path node represents Agriculture::farm economics.
22.1.6 Define the learner-readable reason when Agriculture::farm economics becomes the next path target.
22.1.6 Define the evidence needed before Agriculture::farm economics can unlock a dependent skill.
22.1.6 Define at least one regression test for Agriculture::farm economics.
# 22.2 DEEP OPERATIONAL CONTRACT — Architecture
22.2.1 Define the observable outcome for Architecture::architectural design; it must be something a learner can demonstrate.
22.2.1 Define the prerequisite set for Architecture::architectural design; empty is allowed only when the skill is genuinely foundational.
22.2.1 Define at least one misconception or failure mode for Architecture::architectural design.
22.2.1 Define at least one assessment representation for Architecture::architectural design.
22.2.1 Define at least one application task for Architecture::architectural design.
22.2.1 Define at least one progression criterion for Architecture::architectural design.
22.2.1 Define what evidence counts as mastery for Architecture::architectural design.
22.2.1 Define what evidence counts as unstable mastery for Architecture::architectural design.
22.2.1 Define when remediation is required for Architecture::architectural design.
22.2.1 Define when transfer is appropriate for Architecture::architectural design.
22.2.1 Define how the learner strategy modifies instruction for Architecture::architectural design.
22.2.1 Define how a path node represents Architecture::architectural design.
22.2.1 Define the learner-readable reason when Architecture::architectural design becomes the next path target.
22.2.1 Define the evidence needed before Architecture::architectural design can unlock a dependent skill.
22.2.1 Define at least one regression test for Architecture::architectural design.
22.2.2 Define the observable outcome for Architecture::structures; it must be something a learner can demonstrate.
22.2.2 Define the prerequisite set for Architecture::structures; empty is allowed only when the skill is genuinely foundational.
22.2.2 Define at least one misconception or failure mode for Architecture::structures.
22.2.2 Define at least one assessment representation for Architecture::structures.
22.2.2 Define at least one application task for Architecture::structures.
22.2.2 Define at least one progression criterion for Architecture::structures.
22.2.2 Define what evidence counts as mastery for Architecture::structures.
22.2.2 Define what evidence counts as unstable mastery for Architecture::structures.
22.2.2 Define when remediation is required for Architecture::structures.
22.2.2 Define when transfer is appropriate for Architecture::structures.
22.2.2 Define how the learner strategy modifies instruction for Architecture::structures.
22.2.2 Define how a path node represents Architecture::structures.
22.2.2 Define the learner-readable reason when Architecture::structures becomes the next path target.
22.2.2 Define the evidence needed before Architecture::structures can unlock a dependent skill.
22.2.2 Define at least one regression test for Architecture::structures.
22.2.3 Define the observable outcome for Architecture::materials; it must be something a learner can demonstrate.
22.2.3 Define the prerequisite set for Architecture::materials; empty is allowed only when the skill is genuinely foundational.
22.2.3 Define at least one misconception or failure mode for Architecture::materials.
22.2.3 Define at least one assessment representation for Architecture::materials.
22.2.3 Define at least one application task for Architecture::materials.
22.2.3 Define at least one progression criterion for Architecture::materials.
22.2.3 Define what evidence counts as mastery for Architecture::materials.
22.2.3 Define what evidence counts as unstable mastery for Architecture::materials.
22.2.3 Define when remediation is required for Architecture::materials.
22.2.3 Define when transfer is appropriate for Architecture::materials.
22.2.3 Define how the learner strategy modifies instruction for Architecture::materials.
22.2.3 Define how a path node represents Architecture::materials.
22.2.3 Define the learner-readable reason when Architecture::materials becomes the next path target.
22.2.3 Define the evidence needed before Architecture::materials can unlock a dependent skill.
22.2.3 Define at least one regression test for Architecture::materials.
22.2.4 Define the observable outcome for Architecture::building systems; it must be something a learner can demonstrate.
22.2.4 Define the prerequisite set for Architecture::building systems; empty is allowed only when the skill is genuinely foundational.
22.2.4 Define at least one misconception or failure mode for Architecture::building systems.
22.2.4 Define at least one assessment representation for Architecture::building systems.
22.2.4 Define at least one application task for Architecture::building systems.
22.2.4 Define at least one progression criterion for Architecture::building systems.
22.2.4 Define what evidence counts as mastery for Architecture::building systems.
22.2.4 Define what evidence counts as unstable mastery for Architecture::building systems.
22.2.4 Define when remediation is required for Architecture::building systems.
22.2.4 Define when transfer is appropriate for Architecture::building systems.
22.2.4 Define how the learner strategy modifies instruction for Architecture::building systems.
22.2.4 Define how a path node represents Architecture::building systems.
22.2.4 Define the learner-readable reason when Architecture::building systems becomes the next path target.
22.2.4 Define the evidence needed before Architecture::building systems can unlock a dependent skill.
22.2.4 Define at least one regression test for Architecture::building systems.
22.2.5 Define the observable outcome for Architecture::spatial planning; it must be something a learner can demonstrate.
22.2.5 Define the prerequisite set for Architecture::spatial planning; empty is allowed only when the skill is genuinely foundational.
22.2.5 Define at least one misconception or failure mode for Architecture::spatial planning.
22.2.5 Define at least one assessment representation for Architecture::spatial planning.
22.2.5 Define at least one application task for Architecture::spatial planning.
22.2.5 Define at least one progression criterion for Architecture::spatial planning.
22.2.5 Define what evidence counts as mastery for Architecture::spatial planning.
22.2.5 Define what evidence counts as unstable mastery for Architecture::spatial planning.
22.2.5 Define when remediation is required for Architecture::spatial planning.
22.2.5 Define when transfer is appropriate for Architecture::spatial planning.
22.2.5 Define how the learner strategy modifies instruction for Architecture::spatial planning.
22.2.5 Define how a path node represents Architecture::spatial planning.
22.2.5 Define the learner-readable reason when Architecture::spatial planning becomes the next path target.
22.2.5 Define the evidence needed before Architecture::spatial planning can unlock a dependent skill.
22.2.5 Define at least one regression test for Architecture::spatial planning.
22.2.6 Define the observable outcome for Architecture::history; it must be something a learner can demonstrate.
22.2.6 Define the prerequisite set for Architecture::history; empty is allowed only when the skill is genuinely foundational.
22.2.6 Define at least one misconception or failure mode for Architecture::history.
22.2.6 Define at least one assessment representation for Architecture::history.
22.2.6 Define at least one application task for Architecture::history.
22.2.6 Define at least one progression criterion for Architecture::history.
22.2.6 Define what evidence counts as mastery for Architecture::history.
22.2.6 Define what evidence counts as unstable mastery for Architecture::history.
22.2.6 Define when remediation is required for Architecture::history.
22.2.6 Define when transfer is appropriate for Architecture::history.
22.2.6 Define how the learner strategy modifies instruction for Architecture::history.
22.2.6 Define how a path node represents Architecture::history.
22.2.6 Define the learner-readable reason when Architecture::history becomes the next path target.
22.2.6 Define the evidence needed before Architecture::history can unlock a dependent skill.
22.2.6 Define at least one regression test for Architecture::history.
# 22.3 DEEP OPERATIONAL CONTRACT — Artificial Intelligence & Machine Learning
22.3.1 Define the observable outcome for Artificial Intelligence & Machine Learning::linear algebra; it must be something a learner can demonstrate.
22.3.1 Define the prerequisite set for Artificial Intelligence & Machine Learning::linear algebra; empty is allowed only when the skill is genuinely foundational.
22.3.1 Define at least one misconception or failure mode for Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define at least one assessment representation for Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define at least one application task for Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define at least one progression criterion for Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define what evidence counts as mastery for Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define what evidence counts as unstable mastery for Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define when remediation is required for Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define when transfer is appropriate for Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define how the learner strategy modifies instruction for Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define how a path node represents Artificial Intelligence & Machine Learning::linear algebra.
22.3.1 Define the learner-readable reason when Artificial Intelligence & Machine Learning::linear algebra becomes the next path target.
22.3.1 Define the evidence needed before Artificial Intelligence & Machine Learning::linear algebra can unlock a dependent skill.
22.3.1 Define at least one regression test for Artificial Intelligence & Machine Learning::linear algebra.
22.3.2 Define the observable outcome for Artificial Intelligence & Machine Learning::probability; it must be something a learner can demonstrate.
22.3.2 Define the prerequisite set for Artificial Intelligence & Machine Learning::probability; empty is allowed only when the skill is genuinely foundational.
22.3.2 Define at least one misconception or failure mode for Artificial Intelligence & Machine Learning::probability.
22.3.2 Define at least one assessment representation for Artificial Intelligence & Machine Learning::probability.
22.3.2 Define at least one application task for Artificial Intelligence & Machine Learning::probability.
22.3.2 Define at least one progression criterion for Artificial Intelligence & Machine Learning::probability.
22.3.2 Define what evidence counts as mastery for Artificial Intelligence & Machine Learning::probability.
22.3.2 Define what evidence counts as unstable mastery for Artificial Intelligence & Machine Learning::probability.
22.3.2 Define when remediation is required for Artificial Intelligence & Machine Learning::probability.
22.3.2 Define when transfer is appropriate for Artificial Intelligence & Machine Learning::probability.
22.3.2 Define how the learner strategy modifies instruction for Artificial Intelligence & Machine Learning::probability.
22.3.2 Define how a path node represents Artificial Intelligence & Machine Learning::probability.
22.3.2 Define the learner-readable reason when Artificial Intelligence & Machine Learning::probability becomes the next path target.
22.3.2 Define the evidence needed before Artificial Intelligence & Machine Learning::probability can unlock a dependent skill.
22.3.2 Define at least one regression test for Artificial Intelligence & Machine Learning::probability.
22.3.3 Define the observable outcome for Artificial Intelligence & Machine Learning::supervised learning; it must be something a learner can demonstrate.
22.3.3 Define the prerequisite set for Artificial Intelligence & Machine Learning::supervised learning; empty is allowed only when the skill is genuinely foundational.
22.3.3 Define at least one misconception or failure mode for Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define at least one assessment representation for Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define at least one application task for Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define at least one progression criterion for Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define what evidence counts as mastery for Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define what evidence counts as unstable mastery for Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define when remediation is required for Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define when transfer is appropriate for Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define how the learner strategy modifies instruction for Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define how a path node represents Artificial Intelligence & Machine Learning::supervised learning.
22.3.3 Define the learner-readable reason when Artificial Intelligence & Machine Learning::supervised learning becomes the next path target.
22.3.3 Define the evidence needed before Artificial Intelligence & Machine Learning::supervised learning can unlock a dependent skill.
22.3.3 Define at least one regression test for Artificial Intelligence & Machine Learning::supervised learning.
22.3.4 Define the observable outcome for Artificial Intelligence & Machine Learning::unsupervised learning; it must be something a learner can demonstrate.
22.3.4 Define the prerequisite set for Artificial Intelligence & Machine Learning::unsupervised learning; empty is allowed only when the skill is genuinely foundational.
22.3.4 Define at least one misconception or failure mode for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define at least one assessment representation for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define at least one application task for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define at least one progression criterion for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define what evidence counts as mastery for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define what evidence counts as unstable mastery for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define when remediation is required for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define when transfer is appropriate for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define how the learner strategy modifies instruction for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define how a path node represents Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.4 Define the learner-readable reason when Artificial Intelligence & Machine Learning::unsupervised learning becomes the next path target.
22.3.4 Define the evidence needed before Artificial Intelligence & Machine Learning::unsupervised learning can unlock a dependent skill.
22.3.4 Define at least one regression test for Artificial Intelligence & Machine Learning::unsupervised learning.
22.3.5 Define the observable outcome for Artificial Intelligence & Machine Learning::optimization; it must be something a learner can demonstrate.
22.3.5 Define the prerequisite set for Artificial Intelligence & Machine Learning::optimization; empty is allowed only when the skill is genuinely foundational.
22.3.5 Define at least one misconception or failure mode for Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define at least one assessment representation for Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define at least one application task for Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define at least one progression criterion for Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define what evidence counts as mastery for Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define what evidence counts as unstable mastery for Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define when remediation is required for Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define when transfer is appropriate for Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define how the learner strategy modifies instruction for Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define how a path node represents Artificial Intelligence & Machine Learning::optimization.
22.3.5 Define the learner-readable reason when Artificial Intelligence & Machine Learning::optimization becomes the next path target.
22.3.5 Define the evidence needed before Artificial Intelligence & Machine Learning::optimization can unlock a dependent skill.
22.3.5 Define at least one regression test for Artificial Intelligence & Machine Learning::optimization.
22.3.6 Define the observable outcome for Artificial Intelligence & Machine Learning::model evaluation; it must be something a learner can demonstrate.
22.3.6 Define the prerequisite set for Artificial Intelligence & Machine Learning::model evaluation; empty is allowed only when the skill is genuinely foundational.
22.3.6 Define at least one misconception or failure mode for Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define at least one assessment representation for Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define at least one application task for Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define at least one progression criterion for Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define what evidence counts as mastery for Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define what evidence counts as unstable mastery for Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define when remediation is required for Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define when transfer is appropriate for Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define how the learner strategy modifies instruction for Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define how a path node represents Artificial Intelligence & Machine Learning::model evaluation.
22.3.6 Define the learner-readable reason when Artificial Intelligence & Machine Learning::model evaluation becomes the next path target.
22.3.6 Define the evidence needed before Artificial Intelligence & Machine Learning::model evaluation can unlock a dependent skill.
22.3.6 Define at least one regression test for Artificial Intelligence & Machine Learning::model evaluation.
# 22.4 DEEP OPERATIONAL CONTRACT — Astronomy & Space Science
22.4.1 Define the observable outcome for Astronomy & Space Science::celestial mechanics; it must be something a learner can demonstrate.
22.4.1 Define the prerequisite set for Astronomy & Space Science::celestial mechanics; empty is allowed only when the skill is genuinely foundational.
22.4.1 Define at least one misconception or failure mode for Astronomy & Space Science::celestial mechanics.
22.4.1 Define at least one assessment representation for Astronomy & Space Science::celestial mechanics.
22.4.1 Define at least one application task for Astronomy & Space Science::celestial mechanics.
22.4.1 Define at least one progression criterion for Astronomy & Space Science::celestial mechanics.
22.4.1 Define what evidence counts as mastery for Astronomy & Space Science::celestial mechanics.
22.4.1 Define what evidence counts as unstable mastery for Astronomy & Space Science::celestial mechanics.
22.4.1 Define when remediation is required for Astronomy & Space Science::celestial mechanics.
22.4.1 Define when transfer is appropriate for Astronomy & Space Science::celestial mechanics.
22.4.1 Define how the learner strategy modifies instruction for Astronomy & Space Science::celestial mechanics.
22.4.1 Define how a path node represents Astronomy & Space Science::celestial mechanics.
22.4.1 Define the learner-readable reason when Astronomy & Space Science::celestial mechanics becomes the next path target.
22.4.1 Define the evidence needed before Astronomy & Space Science::celestial mechanics can unlock a dependent skill.
22.4.1 Define at least one regression test for Astronomy & Space Science::celestial mechanics.
22.4.2 Define the observable outcome for Astronomy & Space Science::stellar physics; it must be something a learner can demonstrate.
22.4.2 Define the prerequisite set for Astronomy & Space Science::stellar physics; empty is allowed only when the skill is genuinely foundational.
22.4.2 Define at least one misconception or failure mode for Astronomy & Space Science::stellar physics.
22.4.2 Define at least one assessment representation for Astronomy & Space Science::stellar physics.
22.4.2 Define at least one application task for Astronomy & Space Science::stellar physics.
22.4.2 Define at least one progression criterion for Astronomy & Space Science::stellar physics.
22.4.2 Define what evidence counts as mastery for Astronomy & Space Science::stellar physics.
22.4.2 Define what evidence counts as unstable mastery for Astronomy & Space Science::stellar physics.
22.4.2 Define when remediation is required for Astronomy & Space Science::stellar physics.
22.4.2 Define when transfer is appropriate for Astronomy & Space Science::stellar physics.
22.4.2 Define how the learner strategy modifies instruction for Astronomy & Space Science::stellar physics.
22.4.2 Define how a path node represents Astronomy & Space Science::stellar physics.
22.4.2 Define the learner-readable reason when Astronomy & Space Science::stellar physics becomes the next path target.
22.4.2 Define the evidence needed before Astronomy & Space Science::stellar physics can unlock a dependent skill.
22.4.2 Define at least one regression test for Astronomy & Space Science::stellar physics.
22.4.3 Define the observable outcome for Astronomy & Space Science::planetary science; it must be something a learner can demonstrate.
22.4.3 Define the prerequisite set for Astronomy & Space Science::planetary science; empty is allowed only when the skill is genuinely foundational.
22.4.3 Define at least one misconception or failure mode for Astronomy & Space Science::planetary science.
22.4.3 Define at least one assessment representation for Astronomy & Space Science::planetary science.
22.4.3 Define at least one application task for Astronomy & Space Science::planetary science.
22.4.3 Define at least one progression criterion for Astronomy & Space Science::planetary science.
22.4.3 Define what evidence counts as mastery for Astronomy & Space Science::planetary science.
22.4.3 Define what evidence counts as unstable mastery for Astronomy & Space Science::planetary science.
22.4.3 Define when remediation is required for Astronomy & Space Science::planetary science.
22.4.3 Define when transfer is appropriate for Astronomy & Space Science::planetary science.
22.4.3 Define how the learner strategy modifies instruction for Astronomy & Space Science::planetary science.
22.4.3 Define how a path node represents Astronomy & Space Science::planetary science.
22.4.3 Define the learner-readable reason when Astronomy & Space Science::planetary science becomes the next path target.
22.4.3 Define the evidence needed before Astronomy & Space Science::planetary science can unlock a dependent skill.
22.4.3 Define at least one regression test for Astronomy & Space Science::planetary science.
22.4.4 Define the observable outcome for Astronomy & Space Science::observation; it must be something a learner can demonstrate.
22.4.4 Define the prerequisite set for Astronomy & Space Science::observation; empty is allowed only when the skill is genuinely foundational.
22.4.4 Define at least one misconception or failure mode for Astronomy & Space Science::observation.
22.4.4 Define at least one assessment representation for Astronomy & Space Science::observation.
22.4.4 Define at least one application task for Astronomy & Space Science::observation.
22.4.4 Define at least one progression criterion for Astronomy & Space Science::observation.
22.4.4 Define what evidence counts as mastery for Astronomy & Space Science::observation.
22.4.4 Define what evidence counts as unstable mastery for Astronomy & Space Science::observation.
22.4.4 Define when remediation is required for Astronomy & Space Science::observation.
22.4.4 Define when transfer is appropriate for Astronomy & Space Science::observation.
22.4.4 Define how the learner strategy modifies instruction for Astronomy & Space Science::observation.
22.4.4 Define how a path node represents Astronomy & Space Science::observation.
22.4.4 Define the learner-readable reason when Astronomy & Space Science::observation becomes the next path target.
22.4.4 Define the evidence needed before Astronomy & Space Science::observation can unlock a dependent skill.
22.4.4 Define at least one regression test for Astronomy & Space Science::observation.
22.4.5 Define the observable outcome for Astronomy & Space Science::cosmology; it must be something a learner can demonstrate.
22.4.5 Define the prerequisite set for Astronomy & Space Science::cosmology; empty is allowed only when the skill is genuinely foundational.
22.4.5 Define at least one misconception or failure mode for Astronomy & Space Science::cosmology.
22.4.5 Define at least one assessment representation for Astronomy & Space Science::cosmology.
22.4.5 Define at least one application task for Astronomy & Space Science::cosmology.
22.4.5 Define at least one progression criterion for Astronomy & Space Science::cosmology.
22.4.5 Define what evidence counts as mastery for Astronomy & Space Science::cosmology.
22.4.5 Define what evidence counts as unstable mastery for Astronomy & Space Science::cosmology.
22.4.5 Define when remediation is required for Astronomy & Space Science::cosmology.
22.4.5 Define when transfer is appropriate for Astronomy & Space Science::cosmology.
22.4.5 Define how the learner strategy modifies instruction for Astronomy & Space Science::cosmology.
22.4.5 Define how a path node represents Astronomy & Space Science::cosmology.
22.4.5 Define the learner-readable reason when Astronomy & Space Science::cosmology becomes the next path target.
22.4.5 Define the evidence needed before Astronomy & Space Science::cosmology can unlock a dependent skill.
22.4.5 Define at least one regression test for Astronomy & Space Science::cosmology.
22.4.6 Define the observable outcome for Astronomy & Space Science::space systems; it must be something a learner can demonstrate.
22.4.6 Define the prerequisite set for Astronomy & Space Science::space systems; empty is allowed only when the skill is genuinely foundational.
22.4.6 Define at least one misconception or failure mode for Astronomy & Space Science::space systems.
22.4.6 Define at least one assessment representation for Astronomy & Space Science::space systems.
22.4.6 Define at least one application task for Astronomy & Space Science::space systems.
22.4.6 Define at least one progression criterion for Astronomy & Space Science::space systems.
22.4.6 Define what evidence counts as mastery for Astronomy & Space Science::space systems.
22.4.6 Define what evidence counts as unstable mastery for Astronomy & Space Science::space systems.
22.4.6 Define when remediation is required for Astronomy & Space Science::space systems.
22.4.6 Define when transfer is appropriate for Astronomy & Space Science::space systems.
22.4.6 Define how the learner strategy modifies instruction for Astronomy & Space Science::space systems.
22.4.6 Define how a path node represents Astronomy & Space Science::space systems.
22.4.6 Define the learner-readable reason when Astronomy & Space Science::space systems becomes the next path target.
22.4.6 Define the evidence needed before Astronomy & Space Science::space systems can unlock a dependent skill.
22.4.6 Define at least one regression test for Astronomy & Space Science::space systems.
# 22.5 DEEP OPERATIONAL CONTRACT — Biology
22.5.1 Define the observable outcome for Biology::cell biology; it must be something a learner can demonstrate.
22.5.1 Define the prerequisite set for Biology::cell biology; empty is allowed only when the skill is genuinely foundational.
22.5.1 Define at least one misconception or failure mode for Biology::cell biology.
22.5.1 Define at least one assessment representation for Biology::cell biology.
22.5.1 Define at least one application task for Biology::cell biology.
22.5.1 Define at least one progression criterion for Biology::cell biology.
22.5.1 Define what evidence counts as mastery for Biology::cell biology.
22.5.1 Define what evidence counts as unstable mastery for Biology::cell biology.
22.5.1 Define when remediation is required for Biology::cell biology.
22.5.1 Define when transfer is appropriate for Biology::cell biology.
22.5.1 Define how the learner strategy modifies instruction for Biology::cell biology.
22.5.1 Define how a path node represents Biology::cell biology.
22.5.1 Define the learner-readable reason when Biology::cell biology becomes the next path target.
22.5.1 Define the evidence needed before Biology::cell biology can unlock a dependent skill.
22.5.1 Define at least one regression test for Biology::cell biology.
22.5.2 Define the observable outcome for Biology::genetics; it must be something a learner can demonstrate.
22.5.2 Define the prerequisite set for Biology::genetics; empty is allowed only when the skill is genuinely foundational.
22.5.2 Define at least one misconception or failure mode for Biology::genetics.
22.5.2 Define at least one assessment representation for Biology::genetics.
22.5.2 Define at least one application task for Biology::genetics.
22.5.2 Define at least one progression criterion for Biology::genetics.
22.5.2 Define what evidence counts as mastery for Biology::genetics.
22.5.2 Define what evidence counts as unstable mastery for Biology::genetics.
22.5.2 Define when remediation is required for Biology::genetics.
22.5.2 Define when transfer is appropriate for Biology::genetics.
22.5.2 Define how the learner strategy modifies instruction for Biology::genetics.
22.5.2 Define how a path node represents Biology::genetics.
22.5.2 Define the learner-readable reason when Biology::genetics becomes the next path target.
22.5.2 Define the evidence needed before Biology::genetics can unlock a dependent skill.
22.5.2 Define at least one regression test for Biology::genetics.
22.5.3 Define the observable outcome for Biology::evolution; it must be something a learner can demonstrate.
22.5.3 Define the prerequisite set for Biology::evolution; empty is allowed only when the skill is genuinely foundational.
22.5.3 Define at least one misconception or failure mode for Biology::evolution.
22.5.3 Define at least one assessment representation for Biology::evolution.
22.5.3 Define at least one application task for Biology::evolution.
22.5.3 Define at least one progression criterion for Biology::evolution.
22.5.3 Define what evidence counts as mastery for Biology::evolution.
22.5.3 Define what evidence counts as unstable mastery for Biology::evolution.
22.5.3 Define when remediation is required for Biology::evolution.
22.5.3 Define when transfer is appropriate for Biology::evolution.
22.5.3 Define how the learner strategy modifies instruction for Biology::evolution.
22.5.3 Define how a path node represents Biology::evolution.
22.5.3 Define the learner-readable reason when Biology::evolution becomes the next path target.
22.5.3 Define the evidence needed before Biology::evolution can unlock a dependent skill.
22.5.3 Define at least one regression test for Biology::evolution.
22.5.4 Define the observable outcome for Biology::physiology; it must be something a learner can demonstrate.
22.5.4 Define the prerequisite set for Biology::physiology; empty is allowed only when the skill is genuinely foundational.
22.5.4 Define at least one misconception or failure mode for Biology::physiology.
22.5.4 Define at least one assessment representation for Biology::physiology.
22.5.4 Define at least one application task for Biology::physiology.
22.5.4 Define at least one progression criterion for Biology::physiology.
22.5.4 Define what evidence counts as mastery for Biology::physiology.
22.5.4 Define what evidence counts as unstable mastery for Biology::physiology.
22.5.4 Define when remediation is required for Biology::physiology.
22.5.4 Define when transfer is appropriate for Biology::physiology.
22.5.4 Define how the learner strategy modifies instruction for Biology::physiology.
22.5.4 Define how a path node represents Biology::physiology.
22.5.4 Define the learner-readable reason when Biology::physiology becomes the next path target.
22.5.4 Define the evidence needed before Biology::physiology can unlock a dependent skill.
22.5.4 Define at least one regression test for Biology::physiology.
22.5.5 Define the observable outcome for Biology::ecology; it must be something a learner can demonstrate.
22.5.5 Define the prerequisite set for Biology::ecology; empty is allowed only when the skill is genuinely foundational.
22.5.5 Define at least one misconception or failure mode for Biology::ecology.
22.5.5 Define at least one assessment representation for Biology::ecology.
22.5.5 Define at least one application task for Biology::ecology.
22.5.5 Define at least one progression criterion for Biology::ecology.
22.5.5 Define what evidence counts as mastery for Biology::ecology.
22.5.5 Define what evidence counts as unstable mastery for Biology::ecology.
22.5.5 Define when remediation is required for Biology::ecology.
22.5.5 Define when transfer is appropriate for Biology::ecology.
22.5.5 Define how the learner strategy modifies instruction for Biology::ecology.
22.5.5 Define how a path node represents Biology::ecology.
22.5.5 Define the learner-readable reason when Biology::ecology becomes the next path target.
22.5.5 Define the evidence needed before Biology::ecology can unlock a dependent skill.
22.5.5 Define at least one regression test for Biology::ecology.
22.5.6 Define the observable outcome for Biology::molecular biology; it must be something a learner can demonstrate.
22.5.6 Define the prerequisite set for Biology::molecular biology; empty is allowed only when the skill is genuinely foundational.
22.5.6 Define at least one misconception or failure mode for Biology::molecular biology.
22.5.6 Define at least one assessment representation for Biology::molecular biology.
22.5.6 Define at least one application task for Biology::molecular biology.
22.5.6 Define at least one progression criterion for Biology::molecular biology.
22.5.6 Define what evidence counts as mastery for Biology::molecular biology.
22.5.6 Define what evidence counts as unstable mastery for Biology::molecular biology.
22.5.6 Define when remediation is required for Biology::molecular biology.
22.5.6 Define when transfer is appropriate for Biology::molecular biology.
22.5.6 Define how the learner strategy modifies instruction for Biology::molecular biology.
22.5.6 Define how a path node represents Biology::molecular biology.
22.5.6 Define the learner-readable reason when Biology::molecular biology becomes the next path target.
22.5.6 Define the evidence needed before Biology::molecular biology can unlock a dependent skill.
22.5.6 Define at least one regression test for Biology::molecular biology.
# 22.6 DEEP OPERATIONAL CONTRACT — Business & Entrepreneurship
22.6.1 Define the observable outcome for Business & Entrepreneurship::business models; it must be something a learner can demonstrate.
22.6.1 Define the prerequisite set for Business & Entrepreneurship::business models; empty is allowed only when the skill is genuinely foundational.
22.6.1 Define at least one misconception or failure mode for Business & Entrepreneurship::business models.
22.6.1 Define at least one assessment representation for Business & Entrepreneurship::business models.
22.6.1 Define at least one application task for Business & Entrepreneurship::business models.
22.6.1 Define at least one progression criterion for Business & Entrepreneurship::business models.
22.6.1 Define what evidence counts as mastery for Business & Entrepreneurship::business models.
22.6.1 Define what evidence counts as unstable mastery for Business & Entrepreneurship::business models.
22.6.1 Define when remediation is required for Business & Entrepreneurship::business models.
22.6.1 Define when transfer is appropriate for Business & Entrepreneurship::business models.
22.6.1 Define how the learner strategy modifies instruction for Business & Entrepreneurship::business models.
22.6.1 Define how a path node represents Business & Entrepreneurship::business models.
22.6.1 Define the learner-readable reason when Business & Entrepreneurship::business models becomes the next path target.
22.6.1 Define the evidence needed before Business & Entrepreneurship::business models can unlock a dependent skill.
22.6.1 Define at least one regression test for Business & Entrepreneurship::business models.
22.6.2 Define the observable outcome for Business & Entrepreneurship::operations; it must be something a learner can demonstrate.
22.6.2 Define the prerequisite set for Business & Entrepreneurship::operations; empty is allowed only when the skill is genuinely foundational.
22.6.2 Define at least one misconception or failure mode for Business & Entrepreneurship::operations.
22.6.2 Define at least one assessment representation for Business & Entrepreneurship::operations.
22.6.2 Define at least one application task for Business & Entrepreneurship::operations.
22.6.2 Define at least one progression criterion for Business & Entrepreneurship::operations.
22.6.2 Define what evidence counts as mastery for Business & Entrepreneurship::operations.
22.6.2 Define what evidence counts as unstable mastery for Business & Entrepreneurship::operations.
22.6.2 Define when remediation is required for Business & Entrepreneurship::operations.
22.6.2 Define when transfer is appropriate for Business & Entrepreneurship::operations.
22.6.2 Define how the learner strategy modifies instruction for Business & Entrepreneurship::operations.
22.6.2 Define how a path node represents Business & Entrepreneurship::operations.
22.6.2 Define the learner-readable reason when Business & Entrepreneurship::operations becomes the next path target.
22.6.2 Define the evidence needed before Business & Entrepreneurship::operations can unlock a dependent skill.
22.6.2 Define at least one regression test for Business & Entrepreneurship::operations.
22.6.3 Define the observable outcome for Business & Entrepreneurship::strategy; it must be something a learner can demonstrate.
22.6.3 Define the prerequisite set for Business & Entrepreneurship::strategy; empty is allowed only when the skill is genuinely foundational.
22.6.3 Define at least one misconception or failure mode for Business & Entrepreneurship::strategy.
22.6.3 Define at least one assessment representation for Business & Entrepreneurship::strategy.
22.6.3 Define at least one application task for Business & Entrepreneurship::strategy.
22.6.3 Define at least one progression criterion for Business & Entrepreneurship::strategy.
22.6.3 Define what evidence counts as mastery for Business & Entrepreneurship::strategy.
22.6.3 Define what evidence counts as unstable mastery for Business & Entrepreneurship::strategy.
22.6.3 Define when remediation is required for Business & Entrepreneurship::strategy.
22.6.3 Define when transfer is appropriate for Business & Entrepreneurship::strategy.
22.6.3 Define how the learner strategy modifies instruction for Business & Entrepreneurship::strategy.
22.6.3 Define how a path node represents Business & Entrepreneurship::strategy.
22.6.3 Define the learner-readable reason when Business & Entrepreneurship::strategy becomes the next path target.
22.6.3 Define the evidence needed before Business & Entrepreneurship::strategy can unlock a dependent skill.
22.6.3 Define at least one regression test for Business & Entrepreneurship::strategy.
22.6.4 Define the observable outcome for Business & Entrepreneurship::entrepreneurship; it must be something a learner can demonstrate.
22.6.4 Define the prerequisite set for Business & Entrepreneurship::entrepreneurship; empty is allowed only when the skill is genuinely foundational.
22.6.4 Define at least one misconception or failure mode for Business & Entrepreneurship::entrepreneurship.
22.6.4 Define at least one assessment representation for Business & Entrepreneurship::entrepreneurship.
22.6.4 Define at least one application task for Business & Entrepreneurship::entrepreneurship.
22.6.4 Define at least one progression criterion for Business & Entrepreneurship::entrepreneurship.
22.6.4 Define what evidence counts as mastery for Business & Entrepreneurship::entrepreneurship.
22.6.4 Define what evidence counts as unstable mastery for Business & Entrepreneurship::entrepreneurship.
22.6.4 Define when remediation is required for Business & Entrepreneurship::entrepreneurship.
22.6.4 Define when transfer is appropriate for Business & Entrepreneurship::entrepreneurship.
22.6.4 Define how the learner strategy modifies instruction for Business & Entrepreneurship::entrepreneurship.
22.6.4 Define how a path node represents Business & Entrepreneurship::entrepreneurship.
22.6.4 Define the learner-readable reason when Business & Entrepreneurship::entrepreneurship becomes the next path target.
22.6.4 Define the evidence needed before Business & Entrepreneurship::entrepreneurship can unlock a dependent skill.
22.6.4 Define at least one regression test for Business & Entrepreneurship::entrepreneurship.
22.6.5 Define the observable outcome for Business & Entrepreneurship::management; it must be something a learner can demonstrate.
22.6.5 Define the prerequisite set for Business & Entrepreneurship::management; empty is allowed only when the skill is genuinely foundational.
22.6.5 Define at least one misconception or failure mode for Business & Entrepreneurship::management.
22.6.5 Define at least one assessment representation for Business & Entrepreneurship::management.
22.6.5 Define at least one application task for Business & Entrepreneurship::management.
22.6.5 Define at least one progression criterion for Business & Entrepreneurship::management.
22.6.5 Define what evidence counts as mastery for Business & Entrepreneurship::management.
22.6.5 Define what evidence counts as unstable mastery for Business & Entrepreneurship::management.
22.6.5 Define when remediation is required for Business & Entrepreneurship::management.
22.6.5 Define when transfer is appropriate for Business & Entrepreneurship::management.
22.6.5 Define how the learner strategy modifies instruction for Business & Entrepreneurship::management.
22.6.5 Define how a path node represents Business & Entrepreneurship::management.
22.6.5 Define the learner-readable reason when Business & Entrepreneurship::management becomes the next path target.
22.6.5 Define the evidence needed before Business & Entrepreneurship::management can unlock a dependent skill.
22.6.5 Define at least one regression test for Business & Entrepreneurship::management.
22.6.6 Define the observable outcome for Business & Entrepreneurship::decision analysis; it must be something a learner can demonstrate.
22.6.6 Define the prerequisite set for Business & Entrepreneurship::decision analysis; empty is allowed only when the skill is genuinely foundational.
22.6.6 Define at least one misconception or failure mode for Business & Entrepreneurship::decision analysis.
22.6.6 Define at least one assessment representation for Business & Entrepreneurship::decision analysis.
22.6.6 Define at least one application task for Business & Entrepreneurship::decision analysis.
22.6.6 Define at least one progression criterion for Business & Entrepreneurship::decision analysis.
22.6.6 Define what evidence counts as mastery for Business & Entrepreneurship::decision analysis.
22.6.6 Define what evidence counts as unstable mastery for Business & Entrepreneurship::decision analysis.
22.6.6 Define when remediation is required for Business & Entrepreneurship::decision analysis.
22.6.6 Define when transfer is appropriate for Business & Entrepreneurship::decision analysis.
22.6.6 Define how the learner strategy modifies instruction for Business & Entrepreneurship::decision analysis.
22.6.6 Define how a path node represents Business & Entrepreneurship::decision analysis.
22.6.6 Define the learner-readable reason when Business & Entrepreneurship::decision analysis becomes the next path target.
22.6.6 Define the evidence needed before Business & Entrepreneurship::decision analysis can unlock a dependent skill.
22.6.6 Define at least one regression test for Business & Entrepreneurship::decision analysis.
# 22.7 DEEP OPERATIONAL CONTRACT — Chemistry
22.7.1 Define the observable outcome for Chemistry::atomic structure; it must be something a learner can demonstrate.
22.7.1 Define the prerequisite set for Chemistry::atomic structure; empty is allowed only when the skill is genuinely foundational.
22.7.1 Define at least one misconception or failure mode for Chemistry::atomic structure.
22.7.1 Define at least one assessment representation for Chemistry::atomic structure.
22.7.1 Define at least one application task for Chemistry::atomic structure.
22.7.1 Define at least one progression criterion for Chemistry::atomic structure.
22.7.1 Define what evidence counts as mastery for Chemistry::atomic structure.
22.7.1 Define what evidence counts as unstable mastery for Chemistry::atomic structure.
22.7.1 Define when remediation is required for Chemistry::atomic structure.
22.7.1 Define when transfer is appropriate for Chemistry::atomic structure.
22.7.1 Define how the learner strategy modifies instruction for Chemistry::atomic structure.
22.7.1 Define how a path node represents Chemistry::atomic structure.
22.7.1 Define the learner-readable reason when Chemistry::atomic structure becomes the next path target.
22.7.1 Define the evidence needed before Chemistry::atomic structure can unlock a dependent skill.
22.7.1 Define at least one regression test for Chemistry::atomic structure.
22.7.2 Define the observable outcome for Chemistry::bonding; it must be something a learner can demonstrate.
22.7.2 Define the prerequisite set for Chemistry::bonding; empty is allowed only when the skill is genuinely foundational.
22.7.2 Define at least one misconception or failure mode for Chemistry::bonding.
22.7.2 Define at least one assessment representation for Chemistry::bonding.
22.7.2 Define at least one application task for Chemistry::bonding.
22.7.2 Define at least one progression criterion for Chemistry::bonding.
22.7.2 Define what evidence counts as mastery for Chemistry::bonding.
22.7.2 Define what evidence counts as unstable mastery for Chemistry::bonding.
22.7.2 Define when remediation is required for Chemistry::bonding.
22.7.2 Define when transfer is appropriate for Chemistry::bonding.
22.7.2 Define how the learner strategy modifies instruction for Chemistry::bonding.
22.7.2 Define how a path node represents Chemistry::bonding.
22.7.2 Define the learner-readable reason when Chemistry::bonding becomes the next path target.
22.7.2 Define the evidence needed before Chemistry::bonding can unlock a dependent skill.
22.7.2 Define at least one regression test for Chemistry::bonding.
22.7.3 Define the observable outcome for Chemistry::stoichiometry; it must be something a learner can demonstrate.
22.7.3 Define the prerequisite set for Chemistry::stoichiometry; empty is allowed only when the skill is genuinely foundational.
22.7.3 Define at least one misconception or failure mode for Chemistry::stoichiometry.
22.7.3 Define at least one assessment representation for Chemistry::stoichiometry.
22.7.3 Define at least one application task for Chemistry::stoichiometry.
22.7.3 Define at least one progression criterion for Chemistry::stoichiometry.
22.7.3 Define what evidence counts as mastery for Chemistry::stoichiometry.
22.7.3 Define what evidence counts as unstable mastery for Chemistry::stoichiometry.
22.7.3 Define when remediation is required for Chemistry::stoichiometry.
22.7.3 Define when transfer is appropriate for Chemistry::stoichiometry.
22.7.3 Define how the learner strategy modifies instruction for Chemistry::stoichiometry.
22.7.3 Define how a path node represents Chemistry::stoichiometry.
22.7.3 Define the learner-readable reason when Chemistry::stoichiometry becomes the next path target.
22.7.3 Define the evidence needed before Chemistry::stoichiometry can unlock a dependent skill.
22.7.3 Define at least one regression test for Chemistry::stoichiometry.
22.7.4 Define the observable outcome for Chemistry::thermochemistry; it must be something a learner can demonstrate.
22.7.4 Define the prerequisite set for Chemistry::thermochemistry; empty is allowed only when the skill is genuinely foundational.
22.7.4 Define at least one misconception or failure mode for Chemistry::thermochemistry.
22.7.4 Define at least one assessment representation for Chemistry::thermochemistry.
22.7.4 Define at least one application task for Chemistry::thermochemistry.
22.7.4 Define at least one progression criterion for Chemistry::thermochemistry.
22.7.4 Define what evidence counts as mastery for Chemistry::thermochemistry.
22.7.4 Define what evidence counts as unstable mastery for Chemistry::thermochemistry.
22.7.4 Define when remediation is required for Chemistry::thermochemistry.
22.7.4 Define when transfer is appropriate for Chemistry::thermochemistry.
22.7.4 Define how the learner strategy modifies instruction for Chemistry::thermochemistry.
22.7.4 Define how a path node represents Chemistry::thermochemistry.
22.7.4 Define the learner-readable reason when Chemistry::thermochemistry becomes the next path target.
22.7.4 Define the evidence needed before Chemistry::thermochemistry can unlock a dependent skill.
22.7.4 Define at least one regression test for Chemistry::thermochemistry.
22.7.5 Define the observable outcome for Chemistry::kinetics; it must be something a learner can demonstrate.
22.7.5 Define the prerequisite set for Chemistry::kinetics; empty is allowed only when the skill is genuinely foundational.
22.7.5 Define at least one misconception or failure mode for Chemistry::kinetics.
22.7.5 Define at least one assessment representation for Chemistry::kinetics.
22.7.5 Define at least one application task for Chemistry::kinetics.
22.7.5 Define at least one progression criterion for Chemistry::kinetics.
22.7.5 Define what evidence counts as mastery for Chemistry::kinetics.
22.7.5 Define what evidence counts as unstable mastery for Chemistry::kinetics.
22.7.5 Define when remediation is required for Chemistry::kinetics.
22.7.5 Define when transfer is appropriate for Chemistry::kinetics.
22.7.5 Define how the learner strategy modifies instruction for Chemistry::kinetics.
22.7.5 Define how a path node represents Chemistry::kinetics.
22.7.5 Define the learner-readable reason when Chemistry::kinetics becomes the next path target.
22.7.5 Define the evidence needed before Chemistry::kinetics can unlock a dependent skill.
22.7.5 Define at least one regression test for Chemistry::kinetics.
22.7.6 Define the observable outcome for Chemistry::equilibrium; it must be something a learner can demonstrate.
22.7.6 Define the prerequisite set for Chemistry::equilibrium; empty is allowed only when the skill is genuinely foundational.
22.7.6 Define at least one misconception or failure mode for Chemistry::equilibrium.
22.7.6 Define at least one assessment representation for Chemistry::equilibrium.
22.7.6 Define at least one application task for Chemistry::equilibrium.
22.7.6 Define at least one progression criterion for Chemistry::equilibrium.
22.7.6 Define what evidence counts as mastery for Chemistry::equilibrium.
22.7.6 Define what evidence counts as unstable mastery for Chemistry::equilibrium.
22.7.6 Define when remediation is required for Chemistry::equilibrium.
22.7.6 Define when transfer is appropriate for Chemistry::equilibrium.
22.7.6 Define how the learner strategy modifies instruction for Chemistry::equilibrium.
22.7.6 Define how a path node represents Chemistry::equilibrium.
22.7.6 Define the learner-readable reason when Chemistry::equilibrium becomes the next path target.
22.7.6 Define the evidence needed before Chemistry::equilibrium can unlock a dependent skill.
22.7.6 Define at least one regression test for Chemistry::equilibrium.
# 22.8 DEEP OPERATIONAL CONTRACT — Civil Engineering
22.8.1 Define the observable outcome for Civil Engineering::statics; it must be something a learner can demonstrate.
22.8.1 Define the prerequisite set for Civil Engineering::statics; empty is allowed only when the skill is genuinely foundational.
22.8.1 Define at least one misconception or failure mode for Civil Engineering::statics.
22.8.1 Define at least one assessment representation for Civil Engineering::statics.
22.8.1 Define at least one application task for Civil Engineering::statics.
22.8.1 Define at least one progression criterion for Civil Engineering::statics.
22.8.1 Define what evidence counts as mastery for Civil Engineering::statics.
22.8.1 Define what evidence counts as unstable mastery for Civil Engineering::statics.
22.8.1 Define when remediation is required for Civil Engineering::statics.
22.8.1 Define when transfer is appropriate for Civil Engineering::statics.
22.8.1 Define how the learner strategy modifies instruction for Civil Engineering::statics.
22.8.1 Define how a path node represents Civil Engineering::statics.
22.8.1 Define the learner-readable reason when Civil Engineering::statics becomes the next path target.
22.8.1 Define the evidence needed before Civil Engineering::statics can unlock a dependent skill.
22.8.1 Define at least one regression test for Civil Engineering::statics.
22.8.2 Define the observable outcome for Civil Engineering::materials; it must be something a learner can demonstrate.
22.8.2 Define the prerequisite set for Civil Engineering::materials; empty is allowed only when the skill is genuinely foundational.
22.8.2 Define at least one misconception or failure mode for Civil Engineering::materials.
22.8.2 Define at least one assessment representation for Civil Engineering::materials.
22.8.2 Define at least one application task for Civil Engineering::materials.
22.8.2 Define at least one progression criterion for Civil Engineering::materials.
22.8.2 Define what evidence counts as mastery for Civil Engineering::materials.
22.8.2 Define what evidence counts as unstable mastery for Civil Engineering::materials.
22.8.2 Define when remediation is required for Civil Engineering::materials.
22.8.2 Define when transfer is appropriate for Civil Engineering::materials.
22.8.2 Define how the learner strategy modifies instruction for Civil Engineering::materials.
22.8.2 Define how a path node represents Civil Engineering::materials.
22.8.2 Define the learner-readable reason when Civil Engineering::materials becomes the next path target.
22.8.2 Define the evidence needed before Civil Engineering::materials can unlock a dependent skill.
22.8.2 Define at least one regression test for Civil Engineering::materials.
22.8.3 Define the observable outcome for Civil Engineering::structures; it must be something a learner can demonstrate.
22.8.3 Define the prerequisite set for Civil Engineering::structures; empty is allowed only when the skill is genuinely foundational.
22.8.3 Define at least one misconception or failure mode for Civil Engineering::structures.
22.8.3 Define at least one assessment representation for Civil Engineering::structures.
22.8.3 Define at least one application task for Civil Engineering::structures.
22.8.3 Define at least one progression criterion for Civil Engineering::structures.
22.8.3 Define what evidence counts as mastery for Civil Engineering::structures.
22.8.3 Define what evidence counts as unstable mastery for Civil Engineering::structures.
22.8.3 Define when remediation is required for Civil Engineering::structures.
22.8.3 Define when transfer is appropriate for Civil Engineering::structures.
22.8.3 Define how the learner strategy modifies instruction for Civil Engineering::structures.
22.8.3 Define how a path node represents Civil Engineering::structures.
22.8.3 Define the learner-readable reason when Civil Engineering::structures becomes the next path target.
22.8.3 Define the evidence needed before Civil Engineering::structures can unlock a dependent skill.
22.8.3 Define at least one regression test for Civil Engineering::structures.
22.8.4 Define the observable outcome for Civil Engineering::geotechnics; it must be something a learner can demonstrate.
22.8.4 Define the prerequisite set for Civil Engineering::geotechnics; empty is allowed only when the skill is genuinely foundational.
22.8.4 Define at least one misconception or failure mode for Civil Engineering::geotechnics.
22.8.4 Define at least one assessment representation for Civil Engineering::geotechnics.
22.8.4 Define at least one application task for Civil Engineering::geotechnics.
22.8.4 Define at least one progression criterion for Civil Engineering::geotechnics.
22.8.4 Define what evidence counts as mastery for Civil Engineering::geotechnics.
22.8.4 Define what evidence counts as unstable mastery for Civil Engineering::geotechnics.
22.8.4 Define when remediation is required for Civil Engineering::geotechnics.
22.8.4 Define when transfer is appropriate for Civil Engineering::geotechnics.
22.8.4 Define how the learner strategy modifies instruction for Civil Engineering::geotechnics.
22.8.4 Define how a path node represents Civil Engineering::geotechnics.
22.8.4 Define the learner-readable reason when Civil Engineering::geotechnics becomes the next path target.
22.8.4 Define the evidence needed before Civil Engineering::geotechnics can unlock a dependent skill.
22.8.4 Define at least one regression test for Civil Engineering::geotechnics.
22.8.5 Define the observable outcome for Civil Engineering::hydraulics; it must be something a learner can demonstrate.
22.8.5 Define the prerequisite set for Civil Engineering::hydraulics; empty is allowed only when the skill is genuinely foundational.
22.8.5 Define at least one misconception or failure mode for Civil Engineering::hydraulics.
22.8.5 Define at least one assessment representation for Civil Engineering::hydraulics.
22.8.5 Define at least one application task for Civil Engineering::hydraulics.
22.8.5 Define at least one progression criterion for Civil Engineering::hydraulics.
22.8.5 Define what evidence counts as mastery for Civil Engineering::hydraulics.
22.8.5 Define what evidence counts as unstable mastery for Civil Engineering::hydraulics.
22.8.5 Define when remediation is required for Civil Engineering::hydraulics.
22.8.5 Define when transfer is appropriate for Civil Engineering::hydraulics.
22.8.5 Define how the learner strategy modifies instruction for Civil Engineering::hydraulics.
22.8.5 Define how a path node represents Civil Engineering::hydraulics.
22.8.5 Define the learner-readable reason when Civil Engineering::hydraulics becomes the next path target.
22.8.5 Define the evidence needed before Civil Engineering::hydraulics can unlock a dependent skill.
22.8.5 Define at least one regression test for Civil Engineering::hydraulics.
22.8.6 Define the observable outcome for Civil Engineering::construction; it must be something a learner can demonstrate.
22.8.6 Define the prerequisite set for Civil Engineering::construction; empty is allowed only when the skill is genuinely foundational.
22.8.6 Define at least one misconception or failure mode for Civil Engineering::construction.
22.8.6 Define at least one assessment representation for Civil Engineering::construction.
22.8.6 Define at least one application task for Civil Engineering::construction.
22.8.6 Define at least one progression criterion for Civil Engineering::construction.
22.8.6 Define what evidence counts as mastery for Civil Engineering::construction.
22.8.6 Define what evidence counts as unstable mastery for Civil Engineering::construction.
22.8.6 Define when remediation is required for Civil Engineering::construction.
22.8.6 Define when transfer is appropriate for Civil Engineering::construction.
22.8.6 Define how the learner strategy modifies instruction for Civil Engineering::construction.
22.8.6 Define how a path node represents Civil Engineering::construction.
22.8.6 Define the learner-readable reason when Civil Engineering::construction becomes the next path target.
22.8.6 Define the evidence needed before Civil Engineering::construction can unlock a dependent skill.
22.8.6 Define at least one regression test for Civil Engineering::construction.
# 22.9 DEEP OPERATIONAL CONTRACT — Computer Science
22.9.1 Define the observable outcome for Computer Science::algorithms; it must be something a learner can demonstrate.
22.9.1 Define the prerequisite set for Computer Science::algorithms; empty is allowed only when the skill is genuinely foundational.
22.9.1 Define at least one misconception or failure mode for Computer Science::algorithms.
22.9.1 Define at least one assessment representation for Computer Science::algorithms.
22.9.1 Define at least one application task for Computer Science::algorithms.
22.9.1 Define at least one progression criterion for Computer Science::algorithms.
22.9.1 Define what evidence counts as mastery for Computer Science::algorithms.
22.9.1 Define what evidence counts as unstable mastery for Computer Science::algorithms.
22.9.1 Define when remediation is required for Computer Science::algorithms.
22.9.1 Define when transfer is appropriate for Computer Science::algorithms.
22.9.1 Define how the learner strategy modifies instruction for Computer Science::algorithms.
22.9.1 Define how a path node represents Computer Science::algorithms.
22.9.1 Define the learner-readable reason when Computer Science::algorithms becomes the next path target.
22.9.1 Define the evidence needed before Computer Science::algorithms can unlock a dependent skill.
22.9.1 Define at least one regression test for Computer Science::algorithms.
22.9.2 Define the observable outcome for Computer Science::data structures; it must be something a learner can demonstrate.
22.9.2 Define the prerequisite set for Computer Science::data structures; empty is allowed only when the skill is genuinely foundational.
22.9.2 Define at least one misconception or failure mode for Computer Science::data structures.
22.9.2 Define at least one assessment representation for Computer Science::data structures.
22.9.2 Define at least one application task for Computer Science::data structures.
22.9.2 Define at least one progression criterion for Computer Science::data structures.
22.9.2 Define what evidence counts as mastery for Computer Science::data structures.
22.9.2 Define what evidence counts as unstable mastery for Computer Science::data structures.
22.9.2 Define when remediation is required for Computer Science::data structures.
22.9.2 Define when transfer is appropriate for Computer Science::data structures.
22.9.2 Define how the learner strategy modifies instruction for Computer Science::data structures.
22.9.2 Define how a path node represents Computer Science::data structures.
22.9.2 Define the learner-readable reason when Computer Science::data structures becomes the next path target.
22.9.2 Define the evidence needed before Computer Science::data structures can unlock a dependent skill.
22.9.2 Define at least one regression test for Computer Science::data structures.
22.9.3 Define the observable outcome for Computer Science::logic; it must be something a learner can demonstrate.
22.9.3 Define the prerequisite set for Computer Science::logic; empty is allowed only when the skill is genuinely foundational.
22.9.3 Define at least one misconception or failure mode for Computer Science::logic.
22.9.3 Define at least one assessment representation for Computer Science::logic.
22.9.3 Define at least one application task for Computer Science::logic.
22.9.3 Define at least one progression criterion for Computer Science::logic.
22.9.3 Define what evidence counts as mastery for Computer Science::logic.
22.9.3 Define what evidence counts as unstable mastery for Computer Science::logic.
22.9.3 Define when remediation is required for Computer Science::logic.
22.9.3 Define when transfer is appropriate for Computer Science::logic.
22.9.3 Define how the learner strategy modifies instruction for Computer Science::logic.
22.9.3 Define how a path node represents Computer Science::logic.
22.9.3 Define the learner-readable reason when Computer Science::logic becomes the next path target.
22.9.3 Define the evidence needed before Computer Science::logic can unlock a dependent skill.
22.9.3 Define at least one regression test for Computer Science::logic.
22.9.4 Define the observable outcome for Computer Science::computer architecture; it must be something a learner can demonstrate.
22.9.4 Define the prerequisite set for Computer Science::computer architecture; empty is allowed only when the skill is genuinely foundational.
22.9.4 Define at least one misconception or failure mode for Computer Science::computer architecture.
22.9.4 Define at least one assessment representation for Computer Science::computer architecture.
22.9.4 Define at least one application task for Computer Science::computer architecture.
22.9.4 Define at least one progression criterion for Computer Science::computer architecture.
22.9.4 Define what evidence counts as mastery for Computer Science::computer architecture.
22.9.4 Define what evidence counts as unstable mastery for Computer Science::computer architecture.
22.9.4 Define when remediation is required for Computer Science::computer architecture.
22.9.4 Define when transfer is appropriate for Computer Science::computer architecture.
22.9.4 Define how the learner strategy modifies instruction for Computer Science::computer architecture.
22.9.4 Define how a path node represents Computer Science::computer architecture.
22.9.4 Define the learner-readable reason when Computer Science::computer architecture becomes the next path target.
22.9.4 Define the evidence needed before Computer Science::computer architecture can unlock a dependent skill.
22.9.4 Define at least one regression test for Computer Science::computer architecture.
22.9.5 Define the observable outcome for Computer Science::theory; it must be something a learner can demonstrate.
22.9.5 Define the prerequisite set for Computer Science::theory; empty is allowed only when the skill is genuinely foundational.
22.9.5 Define at least one misconception or failure mode for Computer Science::theory.
22.9.5 Define at least one assessment representation for Computer Science::theory.
22.9.5 Define at least one application task for Computer Science::theory.
22.9.5 Define at least one progression criterion for Computer Science::theory.
22.9.5 Define what evidence counts as mastery for Computer Science::theory.
22.9.5 Define what evidence counts as unstable mastery for Computer Science::theory.
22.9.5 Define when remediation is required for Computer Science::theory.
22.9.5 Define when transfer is appropriate for Computer Science::theory.
22.9.5 Define how the learner strategy modifies instruction for Computer Science::theory.
22.9.5 Define how a path node represents Computer Science::theory.
22.9.5 Define the learner-readable reason when Computer Science::theory becomes the next path target.
22.9.5 Define the evidence needed before Computer Science::theory can unlock a dependent skill.
22.9.5 Define at least one regression test for Computer Science::theory.
22.9.6 Define the observable outcome for Computer Science::problem solving; it must be something a learner can demonstrate.
22.9.6 Define the prerequisite set for Computer Science::problem solving; empty is allowed only when the skill is genuinely foundational.
22.9.6 Define at least one misconception or failure mode for Computer Science::problem solving.
22.9.6 Define at least one assessment representation for Computer Science::problem solving.
22.9.6 Define at least one application task for Computer Science::problem solving.
22.9.6 Define at least one progression criterion for Computer Science::problem solving.
22.9.6 Define what evidence counts as mastery for Computer Science::problem solving.
22.9.6 Define what evidence counts as unstable mastery for Computer Science::problem solving.
22.9.6 Define when remediation is required for Computer Science::problem solving.
22.9.6 Define when transfer is appropriate for Computer Science::problem solving.
22.9.6 Define how the learner strategy modifies instruction for Computer Science::problem solving.
22.9.6 Define how a path node represents Computer Science::problem solving.
22.9.6 Define the learner-readable reason when Computer Science::problem solving becomes the next path target.
22.9.6 Define the evidence needed before Computer Science::problem solving can unlock a dependent skill.
22.9.6 Define at least one regression test for Computer Science::problem solving.
# 22.10 DEEP OPERATIONAL CONTRACT — Culinary Arts & Food Science
22.10.1 Define the observable outcome for Culinary Arts & Food Science::food safety; it must be something a learner can demonstrate.
22.10.1 Define the prerequisite set for Culinary Arts & Food Science::food safety; empty is allowed only when the skill is genuinely foundational.
22.10.1 Define at least one misconception or failure mode for Culinary Arts & Food Science::food safety.
22.10.1 Define at least one assessment representation for Culinary Arts & Food Science::food safety.
22.10.1 Define at least one application task for Culinary Arts & Food Science::food safety.
22.10.1 Define at least one progression criterion for Culinary Arts & Food Science::food safety.
22.10.1 Define what evidence counts as mastery for Culinary Arts & Food Science::food safety.
22.10.1 Define what evidence counts as unstable mastery for Culinary Arts & Food Science::food safety.
22.10.1 Define when remediation is required for Culinary Arts & Food Science::food safety.
22.10.1 Define when transfer is appropriate for Culinary Arts & Food Science::food safety.
22.10.1 Define how the learner strategy modifies instruction for Culinary Arts & Food Science::food safety.
22.10.1 Define how a path node represents Culinary Arts & Food Science::food safety.
22.10.1 Define the learner-readable reason when Culinary Arts & Food Science::food safety becomes the next path target.
22.10.1 Define the evidence needed before Culinary Arts & Food Science::food safety can unlock a dependent skill.
22.10.1 Define at least one regression test for Culinary Arts & Food Science::food safety.
22.10.2 Define the observable outcome for Culinary Arts & Food Science::ingredients; it must be something a learner can demonstrate.
22.10.2 Define the prerequisite set for Culinary Arts & Food Science::ingredients; empty is allowed only when the skill is genuinely foundational.
22.10.2 Define at least one misconception or failure mode for Culinary Arts & Food Science::ingredients.
22.10.2 Define at least one assessment representation for Culinary Arts & Food Science::ingredients.
22.10.2 Define at least one application task for Culinary Arts & Food Science::ingredients.
22.10.2 Define at least one progression criterion for Culinary Arts & Food Science::ingredients.
22.10.2 Define what evidence counts as mastery for Culinary Arts & Food Science::ingredients.
22.10.2 Define what evidence counts as unstable mastery for Culinary Arts & Food Science::ingredients.
22.10.2 Define when remediation is required for Culinary Arts & Food Science::ingredients.
22.10.2 Define when transfer is appropriate for Culinary Arts & Food Science::ingredients.
22.10.2 Define how the learner strategy modifies instruction for Culinary Arts & Food Science::ingredients.
22.10.2 Define how a path node represents Culinary Arts & Food Science::ingredients.
22.10.2 Define the learner-readable reason when Culinary Arts & Food Science::ingredients becomes the next path target.
22.10.2 Define the evidence needed before Culinary Arts & Food Science::ingredients can unlock a dependent skill.
22.10.2 Define at least one regression test for Culinary Arts & Food Science::ingredients.
22.10.3 Define the observable outcome for Culinary Arts & Food Science::techniques; it must be something a learner can demonstrate.
22.10.3 Define the prerequisite set for Culinary Arts & Food Science::techniques; empty is allowed only when the skill is genuinely foundational.
22.10.3 Define at least one misconception or failure mode for Culinary Arts & Food Science::techniques.
22.10.3 Define at least one assessment representation for Culinary Arts & Food Science::techniques.
22.10.3 Define at least one application task for Culinary Arts & Food Science::techniques.
22.10.3 Define at least one progression criterion for Culinary Arts & Food Science::techniques.
22.10.3 Define what evidence counts as mastery for Culinary Arts & Food Science::techniques.
22.10.3 Define what evidence counts as unstable mastery for Culinary Arts & Food Science::techniques.
22.10.3 Define when remediation is required for Culinary Arts & Food Science::techniques.
22.10.3 Define when transfer is appropriate for Culinary Arts & Food Science::techniques.
22.10.3 Define how the learner strategy modifies instruction for Culinary Arts & Food Science::techniques.
22.10.3 Define how a path node represents Culinary Arts & Food Science::techniques.
22.10.3 Define the learner-readable reason when Culinary Arts & Food Science::techniques becomes the next path target.
22.10.3 Define the evidence needed before Culinary Arts & Food Science::techniques can unlock a dependent skill.
22.10.3 Define at least one regression test for Culinary Arts & Food Science::techniques.
22.10.4 Define the observable outcome for Culinary Arts & Food Science::nutrition; it must be something a learner can demonstrate.
22.10.4 Define the prerequisite set for Culinary Arts & Food Science::nutrition; empty is allowed only when the skill is genuinely foundational.
22.10.4 Define at least one misconception or failure mode for Culinary Arts & Food Science::nutrition.
22.10.4 Define at least one assessment representation for Culinary Arts & Food Science::nutrition.
22.10.4 Define at least one application task for Culinary Arts & Food Science::nutrition.
22.10.4 Define at least one progression criterion for Culinary Arts & Food Science::nutrition.
22.10.4 Define what evidence counts as mastery for Culinary Arts & Food Science::nutrition.
22.10.4 Define what evidence counts as unstable mastery for Culinary Arts & Food Science::nutrition.
22.10.4 Define when remediation is required for Culinary Arts & Food Science::nutrition.
22.10.4 Define when transfer is appropriate for Culinary Arts & Food Science::nutrition.
22.10.4 Define how the learner strategy modifies instruction for Culinary Arts & Food Science::nutrition.
22.10.4 Define how a path node represents Culinary Arts & Food Science::nutrition.
22.10.4 Define the learner-readable reason when Culinary Arts & Food Science::nutrition becomes the next path target.
22.10.4 Define the evidence needed before Culinary Arts & Food Science::nutrition can unlock a dependent skill.
22.10.4 Define at least one regression test for Culinary Arts & Food Science::nutrition.
22.10.5 Define the observable outcome for Culinary Arts & Food Science::sensory science; it must be something a learner can demonstrate.
22.10.5 Define the prerequisite set for Culinary Arts & Food Science::sensory science; empty is allowed only when the skill is genuinely foundational.
22.10.5 Define at least one misconception or failure mode for Culinary Arts & Food Science::sensory science.
22.10.5 Define at least one assessment representation for Culinary Arts & Food Science::sensory science.
22.10.5 Define at least one application task for Culinary Arts & Food Science::sensory science.
22.10.5 Define at least one progression criterion for Culinary Arts & Food Science::sensory science.
22.10.5 Define what evidence counts as mastery for Culinary Arts & Food Science::sensory science.
22.10.5 Define what evidence counts as unstable mastery for Culinary Arts & Food Science::sensory science.
22.10.5 Define when remediation is required for Culinary Arts & Food Science::sensory science.
22.10.5 Define when transfer is appropriate for Culinary Arts & Food Science::sensory science.
22.10.5 Define how the learner strategy modifies instruction for Culinary Arts & Food Science::sensory science.
22.10.5 Define how a path node represents Culinary Arts & Food Science::sensory science.
22.10.5 Define the learner-readable reason when Culinary Arts & Food Science::sensory science becomes the next path target.
22.10.5 Define the evidence needed before Culinary Arts & Food Science::sensory science can unlock a dependent skill.
22.10.5 Define at least one regression test for Culinary Arts & Food Science::sensory science.
22.10.6 Define the observable outcome for Culinary Arts & Food Science::process control; it must be something a learner can demonstrate.
22.10.6 Define the prerequisite set for Culinary Arts & Food Science::process control; empty is allowed only when the skill is genuinely foundational.
22.10.6 Define at least one misconception or failure mode for Culinary Arts & Food Science::process control.
22.10.6 Define at least one assessment representation for Culinary Arts & Food Science::process control.
22.10.6 Define at least one application task for Culinary Arts & Food Science::process control.
22.10.6 Define at least one progression criterion for Culinary Arts & Food Science::process control.
22.10.6 Define what evidence counts as mastery for Culinary Arts & Food Science::process control.
22.10.6 Define what evidence counts as unstable mastery for Culinary Arts & Food Science::process control.
22.10.6 Define when remediation is required for Culinary Arts & Food Science::process control.
22.10.6 Define when transfer is appropriate for Culinary Arts & Food Science::process control.
22.10.6 Define how the learner strategy modifies instruction for Culinary Arts & Food Science::process control.
22.10.6 Define how a path node represents Culinary Arts & Food Science::process control.
22.10.6 Define the learner-readable reason when Culinary Arts & Food Science::process control becomes the next path target.
22.10.6 Define the evidence needed before Culinary Arts & Food Science::process control can unlock a dependent skill.
22.10.6 Define at least one regression test for Culinary Arts & Food Science::process control.
# 22.11 DEEP OPERATIONAL CONTRACT — Cybersecurity
22.11.1 Define the observable outcome for Cybersecurity::networking; it must be something a learner can demonstrate.
22.11.1 Define the prerequisite set for Cybersecurity::networking; empty is allowed only when the skill is genuinely foundational.
22.11.1 Define at least one misconception or failure mode for Cybersecurity::networking.
22.11.1 Define at least one assessment representation for Cybersecurity::networking.
22.11.1 Define at least one application task for Cybersecurity::networking.
22.11.1 Define at least one progression criterion for Cybersecurity::networking.
22.11.1 Define what evidence counts as mastery for Cybersecurity::networking.
22.11.1 Define what evidence counts as unstable mastery for Cybersecurity::networking.
22.11.1 Define when remediation is required for Cybersecurity::networking.
22.11.1 Define when transfer is appropriate for Cybersecurity::networking.
22.11.1 Define how the learner strategy modifies instruction for Cybersecurity::networking.
22.11.1 Define how a path node represents Cybersecurity::networking.
22.11.1 Define the learner-readable reason when Cybersecurity::networking becomes the next path target.
22.11.1 Define the evidence needed before Cybersecurity::networking can unlock a dependent skill.
22.11.1 Define at least one regression test for Cybersecurity::networking.
22.11.2 Define the observable outcome for Cybersecurity::threat modeling; it must be something a learner can demonstrate.
22.11.2 Define the prerequisite set for Cybersecurity::threat modeling; empty is allowed only when the skill is genuinely foundational.
22.11.2 Define at least one misconception or failure mode for Cybersecurity::threat modeling.
22.11.2 Define at least one assessment representation for Cybersecurity::threat modeling.
22.11.2 Define at least one application task for Cybersecurity::threat modeling.
22.11.2 Define at least one progression criterion for Cybersecurity::threat modeling.
22.11.2 Define what evidence counts as mastery for Cybersecurity::threat modeling.
22.11.2 Define what evidence counts as unstable mastery for Cybersecurity::threat modeling.
22.11.2 Define when remediation is required for Cybersecurity::threat modeling.
22.11.2 Define when transfer is appropriate for Cybersecurity::threat modeling.
22.11.2 Define how the learner strategy modifies instruction for Cybersecurity::threat modeling.
22.11.2 Define how a path node represents Cybersecurity::threat modeling.
22.11.2 Define the learner-readable reason when Cybersecurity::threat modeling becomes the next path target.
22.11.2 Define the evidence needed before Cybersecurity::threat modeling can unlock a dependent skill.
22.11.2 Define at least one regression test for Cybersecurity::threat modeling.
22.11.3 Define the observable outcome for Cybersecurity::cryptography; it must be something a learner can demonstrate.
22.11.3 Define the prerequisite set for Cybersecurity::cryptography; empty is allowed only when the skill is genuinely foundational.
22.11.3 Define at least one misconception or failure mode for Cybersecurity::cryptography.
22.11.3 Define at least one assessment representation for Cybersecurity::cryptography.
22.11.3 Define at least one application task for Cybersecurity::cryptography.
22.11.3 Define at least one progression criterion for Cybersecurity::cryptography.
22.11.3 Define what evidence counts as mastery for Cybersecurity::cryptography.
22.11.3 Define what evidence counts as unstable mastery for Cybersecurity::cryptography.
22.11.3 Define when remediation is required for Cybersecurity::cryptography.
22.11.3 Define when transfer is appropriate for Cybersecurity::cryptography.
22.11.3 Define how the learner strategy modifies instruction for Cybersecurity::cryptography.
22.11.3 Define how a path node represents Cybersecurity::cryptography.
22.11.3 Define the learner-readable reason when Cybersecurity::cryptography becomes the next path target.
22.11.3 Define the evidence needed before Cybersecurity::cryptography can unlock a dependent skill.
22.11.3 Define at least one regression test for Cybersecurity::cryptography.
22.11.4 Define the observable outcome for Cybersecurity::security operations; it must be something a learner can demonstrate.
22.11.4 Define the prerequisite set for Cybersecurity::security operations; empty is allowed only when the skill is genuinely foundational.
22.11.4 Define at least one misconception or failure mode for Cybersecurity::security operations.
22.11.4 Define at least one assessment representation for Cybersecurity::security operations.
22.11.4 Define at least one application task for Cybersecurity::security operations.
22.11.4 Define at least one progression criterion for Cybersecurity::security operations.
22.11.4 Define what evidence counts as mastery for Cybersecurity::security operations.
22.11.4 Define what evidence counts as unstable mastery for Cybersecurity::security operations.
22.11.4 Define when remediation is required for Cybersecurity::security operations.
22.11.4 Define when transfer is appropriate for Cybersecurity::security operations.
22.11.4 Define how the learner strategy modifies instruction for Cybersecurity::security operations.
22.11.4 Define how a path node represents Cybersecurity::security operations.
22.11.4 Define the learner-readable reason when Cybersecurity::security operations becomes the next path target.
22.11.4 Define the evidence needed before Cybersecurity::security operations can unlock a dependent skill.
22.11.4 Define at least one regression test for Cybersecurity::security operations.
22.11.5 Define the observable outcome for Cybersecurity::application security; it must be something a learner can demonstrate.
22.11.5 Define the prerequisite set for Cybersecurity::application security; empty is allowed only when the skill is genuinely foundational.
22.11.5 Define at least one misconception or failure mode for Cybersecurity::application security.
22.11.5 Define at least one assessment representation for Cybersecurity::application security.
22.11.5 Define at least one application task for Cybersecurity::application security.
22.11.5 Define at least one progression criterion for Cybersecurity::application security.
22.11.5 Define what evidence counts as mastery for Cybersecurity::application security.
22.11.5 Define what evidence counts as unstable mastery for Cybersecurity::application security.
22.11.5 Define when remediation is required for Cybersecurity::application security.
22.11.5 Define when transfer is appropriate for Cybersecurity::application security.
22.11.5 Define how the learner strategy modifies instruction for Cybersecurity::application security.
22.11.5 Define how a path node represents Cybersecurity::application security.
22.11.5 Define the learner-readable reason when Cybersecurity::application security becomes the next path target.
22.11.5 Define the evidence needed before Cybersecurity::application security can unlock a dependent skill.
22.11.5 Define at least one regression test for Cybersecurity::application security.
22.11.6 Define the observable outcome for Cybersecurity::incident response; it must be something a learner can demonstrate.
22.11.6 Define the prerequisite set for Cybersecurity::incident response; empty is allowed only when the skill is genuinely foundational.
22.11.6 Define at least one misconception or failure mode for Cybersecurity::incident response.
22.11.6 Define at least one assessment representation for Cybersecurity::incident response.
22.11.6 Define at least one application task for Cybersecurity::incident response.
22.11.6 Define at least one progression criterion for Cybersecurity::incident response.
22.11.6 Define what evidence counts as mastery for Cybersecurity::incident response.
22.11.6 Define what evidence counts as unstable mastery for Cybersecurity::incident response.
22.11.6 Define when remediation is required for Cybersecurity::incident response.
22.11.6 Define when transfer is appropriate for Cybersecurity::incident response.
22.11.6 Define how the learner strategy modifies instruction for Cybersecurity::incident response.
22.11.6 Define how a path node represents Cybersecurity::incident response.
22.11.6 Define the learner-readable reason when Cybersecurity::incident response becomes the next path target.
22.11.6 Define the evidence needed before Cybersecurity::incident response can unlock a dependent skill.
22.11.6 Define at least one regression test for Cybersecurity::incident response.
# 22.12 DEEP OPERATIONAL CONTRACT — Data Science & Statistics
22.12.1 Define the observable outcome for Data Science & Statistics::descriptive statistics; it must be something a learner can demonstrate.
22.12.1 Define the prerequisite set for Data Science & Statistics::descriptive statistics; empty is allowed only when the skill is genuinely foundational.
22.12.1 Define at least one misconception or failure mode for Data Science & Statistics::descriptive statistics.
22.12.1 Define at least one assessment representation for Data Science & Statistics::descriptive statistics.
22.12.1 Define at least one application task for Data Science & Statistics::descriptive statistics.
22.12.1 Define at least one progression criterion for Data Science & Statistics::descriptive statistics.
22.12.1 Define what evidence counts as mastery for Data Science & Statistics::descriptive statistics.
22.12.1 Define what evidence counts as unstable mastery for Data Science & Statistics::descriptive statistics.
22.12.1 Define when remediation is required for Data Science & Statistics::descriptive statistics.
22.12.1 Define when transfer is appropriate for Data Science & Statistics::descriptive statistics.
22.12.1 Define how the learner strategy modifies instruction for Data Science & Statistics::descriptive statistics.
22.12.1 Define how a path node represents Data Science & Statistics::descriptive statistics.
22.12.1 Define the learner-readable reason when Data Science & Statistics::descriptive statistics becomes the next path target.
22.12.1 Define the evidence needed before Data Science & Statistics::descriptive statistics can unlock a dependent skill.
22.12.1 Define at least one regression test for Data Science & Statistics::descriptive statistics.
22.12.2 Define the observable outcome for Data Science & Statistics::probability; it must be something a learner can demonstrate.
22.12.2 Define the prerequisite set for Data Science & Statistics::probability; empty is allowed only when the skill is genuinely foundational.
22.12.2 Define at least one misconception or failure mode for Data Science & Statistics::probability.
22.12.2 Define at least one assessment representation for Data Science & Statistics::probability.
22.12.2 Define at least one application task for Data Science & Statistics::probability.
22.12.2 Define at least one progression criterion for Data Science & Statistics::probability.
22.12.2 Define what evidence counts as mastery for Data Science & Statistics::probability.
22.12.2 Define what evidence counts as unstable mastery for Data Science & Statistics::probability.
22.12.2 Define when remediation is required for Data Science & Statistics::probability.
22.12.2 Define when transfer is appropriate for Data Science & Statistics::probability.
22.12.2 Define how the learner strategy modifies instruction for Data Science & Statistics::probability.
22.12.2 Define how a path node represents Data Science & Statistics::probability.
22.12.2 Define the learner-readable reason when Data Science & Statistics::probability becomes the next path target.
22.12.2 Define the evidence needed before Data Science & Statistics::probability can unlock a dependent skill.
22.12.2 Define at least one regression test for Data Science & Statistics::probability.
22.12.3 Define the observable outcome for Data Science & Statistics::inference; it must be something a learner can demonstrate.
22.12.3 Define the prerequisite set for Data Science & Statistics::inference; empty is allowed only when the skill is genuinely foundational.
22.12.3 Define at least one misconception or failure mode for Data Science & Statistics::inference.
22.12.3 Define at least one assessment representation for Data Science & Statistics::inference.
22.12.3 Define at least one application task for Data Science & Statistics::inference.
22.12.3 Define at least one progression criterion for Data Science & Statistics::inference.
22.12.3 Define what evidence counts as mastery for Data Science & Statistics::inference.
22.12.3 Define what evidence counts as unstable mastery for Data Science & Statistics::inference.
22.12.3 Define when remediation is required for Data Science & Statistics::inference.
22.12.3 Define when transfer is appropriate for Data Science & Statistics::inference.
22.12.3 Define how the learner strategy modifies instruction for Data Science & Statistics::inference.
22.12.3 Define how a path node represents Data Science & Statistics::inference.
22.12.3 Define the learner-readable reason when Data Science & Statistics::inference becomes the next path target.
22.12.3 Define the evidence needed before Data Science & Statistics::inference can unlock a dependent skill.
22.12.3 Define at least one regression test for Data Science & Statistics::inference.
22.12.4 Define the observable outcome for Data Science & Statistics::regression; it must be something a learner can demonstrate.
22.12.4 Define the prerequisite set for Data Science & Statistics::regression; empty is allowed only when the skill is genuinely foundational.
22.12.4 Define at least one misconception or failure mode for Data Science & Statistics::regression.
22.12.4 Define at least one assessment representation for Data Science & Statistics::regression.
22.12.4 Define at least one application task for Data Science & Statistics::regression.
22.12.4 Define at least one progression criterion for Data Science & Statistics::regression.
22.12.4 Define what evidence counts as mastery for Data Science & Statistics::regression.
22.12.4 Define what evidence counts as unstable mastery for Data Science & Statistics::regression.
22.12.4 Define when remediation is required for Data Science & Statistics::regression.
22.12.4 Define when transfer is appropriate for Data Science & Statistics::regression.
22.12.4 Define how the learner strategy modifies instruction for Data Science & Statistics::regression.
22.12.4 Define how a path node represents Data Science & Statistics::regression.
22.12.4 Define the learner-readable reason when Data Science & Statistics::regression becomes the next path target.
22.12.4 Define the evidence needed before Data Science & Statistics::regression can unlock a dependent skill.
22.12.4 Define at least one regression test for Data Science & Statistics::regression.
22.12.5 Define the observable outcome for Data Science & Statistics::data cleaning; it must be something a learner can demonstrate.
22.12.5 Define the prerequisite set for Data Science & Statistics::data cleaning; empty is allowed only when the skill is genuinely foundational.
22.12.5 Define at least one misconception or failure mode for Data Science & Statistics::data cleaning.
22.12.5 Define at least one assessment representation for Data Science & Statistics::data cleaning.
22.12.5 Define at least one application task for Data Science & Statistics::data cleaning.
22.12.5 Define at least one progression criterion for Data Science & Statistics::data cleaning.
22.12.5 Define what evidence counts as mastery for Data Science & Statistics::data cleaning.
22.12.5 Define what evidence counts as unstable mastery for Data Science & Statistics::data cleaning.
22.12.5 Define when remediation is required for Data Science & Statistics::data cleaning.
22.12.5 Define when transfer is appropriate for Data Science & Statistics::data cleaning.
22.12.5 Define how the learner strategy modifies instruction for Data Science & Statistics::data cleaning.
22.12.5 Define how a path node represents Data Science & Statistics::data cleaning.
22.12.5 Define the learner-readable reason when Data Science & Statistics::data cleaning becomes the next path target.
22.12.5 Define the evidence needed before Data Science & Statistics::data cleaning can unlock a dependent skill.
22.12.5 Define at least one regression test for Data Science & Statistics::data cleaning.
22.12.6 Define the observable outcome for Data Science & Statistics::model evaluation; it must be something a learner can demonstrate.
22.12.6 Define the prerequisite set for Data Science & Statistics::model evaluation; empty is allowed only when the skill is genuinely foundational.
22.12.6 Define at least one misconception or failure mode for Data Science & Statistics::model evaluation.
22.12.6 Define at least one assessment representation for Data Science & Statistics::model evaluation.
22.12.6 Define at least one application task for Data Science & Statistics::model evaluation.
22.12.6 Define at least one progression criterion for Data Science & Statistics::model evaluation.
22.12.6 Define what evidence counts as mastery for Data Science & Statistics::model evaluation.
22.12.6 Define what evidence counts as unstable mastery for Data Science & Statistics::model evaluation.
22.12.6 Define when remediation is required for Data Science & Statistics::model evaluation.
22.12.6 Define when transfer is appropriate for Data Science & Statistics::model evaluation.
22.12.6 Define how the learner strategy modifies instruction for Data Science & Statistics::model evaluation.
22.12.6 Define how a path node represents Data Science & Statistics::model evaluation.
22.12.6 Define the learner-readable reason when Data Science & Statistics::model evaluation becomes the next path target.
22.12.6 Define the evidence needed before Data Science & Statistics::model evaluation can unlock a dependent skill.
22.12.6 Define at least one regression test for Data Science & Statistics::model evaluation.
# 22.13 DEEP OPERATIONAL CONTRACT — Economics
22.13.1 Define the observable outcome for Economics::microeconomics; it must be something a learner can demonstrate.
22.13.1 Define the prerequisite set for Economics::microeconomics; empty is allowed only when the skill is genuinely foundational.
22.13.1 Define at least one misconception or failure mode for Economics::microeconomics.
22.13.1 Define at least one assessment representation for Economics::microeconomics.
22.13.1 Define at least one application task for Economics::microeconomics.
22.13.1 Define at least one progression criterion for Economics::microeconomics.
22.13.1 Define what evidence counts as mastery for Economics::microeconomics.
22.13.1 Define what evidence counts as unstable mastery for Economics::microeconomics.
22.13.1 Define when remediation is required for Economics::microeconomics.
22.13.1 Define when transfer is appropriate for Economics::microeconomics.
22.13.1 Define how the learner strategy modifies instruction for Economics::microeconomics.
22.13.1 Define how a path node represents Economics::microeconomics.
22.13.1 Define the learner-readable reason when Economics::microeconomics becomes the next path target.
22.13.1 Define the evidence needed before Economics::microeconomics can unlock a dependent skill.
22.13.1 Define at least one regression test for Economics::microeconomics.
22.13.2 Define the observable outcome for Economics::macroeconomics; it must be something a learner can demonstrate.
22.13.2 Define the prerequisite set for Economics::macroeconomics; empty is allowed only when the skill is genuinely foundational.
22.13.2 Define at least one misconception or failure mode for Economics::macroeconomics.
22.13.2 Define at least one assessment representation for Economics::macroeconomics.
22.13.2 Define at least one application task for Economics::macroeconomics.
22.13.2 Define at least one progression criterion for Economics::macroeconomics.
22.13.2 Define what evidence counts as mastery for Economics::macroeconomics.
22.13.2 Define what evidence counts as unstable mastery for Economics::macroeconomics.
22.13.2 Define when remediation is required for Economics::macroeconomics.
22.13.2 Define when transfer is appropriate for Economics::macroeconomics.
22.13.2 Define how the learner strategy modifies instruction for Economics::macroeconomics.
22.13.2 Define how a path node represents Economics::macroeconomics.
22.13.2 Define the learner-readable reason when Economics::macroeconomics becomes the next path target.
22.13.2 Define the evidence needed before Economics::macroeconomics can unlock a dependent skill.
22.13.2 Define at least one regression test for Economics::macroeconomics.
22.13.3 Define the observable outcome for Economics::markets; it must be something a learner can demonstrate.
22.13.3 Define the prerequisite set for Economics::markets; empty is allowed only when the skill is genuinely foundational.
22.13.3 Define at least one misconception or failure mode for Economics::markets.
22.13.3 Define at least one assessment representation for Economics::markets.
22.13.3 Define at least one application task for Economics::markets.
22.13.3 Define at least one progression criterion for Economics::markets.
22.13.3 Define what evidence counts as mastery for Economics::markets.
22.13.3 Define what evidence counts as unstable mastery for Economics::markets.
22.13.3 Define when remediation is required for Economics::markets.
22.13.3 Define when transfer is appropriate for Economics::markets.
22.13.3 Define how the learner strategy modifies instruction for Economics::markets.
22.13.3 Define how a path node represents Economics::markets.
22.13.3 Define the learner-readable reason when Economics::markets becomes the next path target.
22.13.3 Define the evidence needed before Economics::markets can unlock a dependent skill.
22.13.3 Define at least one regression test for Economics::markets.
22.13.4 Define the observable outcome for Economics::incentives; it must be something a learner can demonstrate.
22.13.4 Define the prerequisite set for Economics::incentives; empty is allowed only when the skill is genuinely foundational.
22.13.4 Define at least one misconception or failure mode for Economics::incentives.
22.13.4 Define at least one assessment representation for Economics::incentives.
22.13.4 Define at least one application task for Economics::incentives.
22.13.4 Define at least one progression criterion for Economics::incentives.
22.13.4 Define what evidence counts as mastery for Economics::incentives.
22.13.4 Define what evidence counts as unstable mastery for Economics::incentives.
22.13.4 Define when remediation is required for Economics::incentives.
22.13.4 Define when transfer is appropriate for Economics::incentives.
22.13.4 Define how the learner strategy modifies instruction for Economics::incentives.
22.13.4 Define how a path node represents Economics::incentives.
22.13.4 Define the learner-readable reason when Economics::incentives becomes the next path target.
22.13.4 Define the evidence needed before Economics::incentives can unlock a dependent skill.
22.13.4 Define at least one regression test for Economics::incentives.
22.13.5 Define the observable outcome for Economics::econometrics; it must be something a learner can demonstrate.
22.13.5 Define the prerequisite set for Economics::econometrics; empty is allowed only when the skill is genuinely foundational.
22.13.5 Define at least one misconception or failure mode for Economics::econometrics.
22.13.5 Define at least one assessment representation for Economics::econometrics.
22.13.5 Define at least one application task for Economics::econometrics.
22.13.5 Define at least one progression criterion for Economics::econometrics.
22.13.5 Define what evidence counts as mastery for Economics::econometrics.
22.13.5 Define what evidence counts as unstable mastery for Economics::econometrics.
22.13.5 Define when remediation is required for Economics::econometrics.
22.13.5 Define when transfer is appropriate for Economics::econometrics.
22.13.5 Define how the learner strategy modifies instruction for Economics::econometrics.
22.13.5 Define how a path node represents Economics::econometrics.
22.13.5 Define the learner-readable reason when Economics::econometrics becomes the next path target.
22.13.5 Define the evidence needed before Economics::econometrics can unlock a dependent skill.
22.13.5 Define at least one regression test for Economics::econometrics.
22.13.6 Define the observable outcome for Economics::policy analysis; it must be something a learner can demonstrate.
22.13.6 Define the prerequisite set for Economics::policy analysis; empty is allowed only when the skill is genuinely foundational.
22.13.6 Define at least one misconception or failure mode for Economics::policy analysis.
22.13.6 Define at least one assessment representation for Economics::policy analysis.
22.13.6 Define at least one application task for Economics::policy analysis.
22.13.6 Define at least one progression criterion for Economics::policy analysis.
22.13.6 Define what evidence counts as mastery for Economics::policy analysis.
22.13.6 Define what evidence counts as unstable mastery for Economics::policy analysis.
22.13.6 Define when remediation is required for Economics::policy analysis.
22.13.6 Define when transfer is appropriate for Economics::policy analysis.
22.13.6 Define how the learner strategy modifies instruction for Economics::policy analysis.
22.13.6 Define how a path node represents Economics::policy analysis.
22.13.6 Define the learner-readable reason when Economics::policy analysis becomes the next path target.
22.13.6 Define the evidence needed before Economics::policy analysis can unlock a dependent skill.
22.13.6 Define at least one regression test for Economics::policy analysis.
# 22.14 DEEP OPERATIONAL CONTRACT — Education & Teaching
22.14.1 Define the observable outcome for Education & Teaching::learning theory; it must be something a learner can demonstrate.
22.14.1 Define the prerequisite set for Education & Teaching::learning theory; empty is allowed only when the skill is genuinely foundational.
22.14.1 Define at least one misconception or failure mode for Education & Teaching::learning theory.
22.14.1 Define at least one assessment representation for Education & Teaching::learning theory.
22.14.1 Define at least one application task for Education & Teaching::learning theory.
22.14.1 Define at least one progression criterion for Education & Teaching::learning theory.
22.14.1 Define what evidence counts as mastery for Education & Teaching::learning theory.
22.14.1 Define what evidence counts as unstable mastery for Education & Teaching::learning theory.
22.14.1 Define when remediation is required for Education & Teaching::learning theory.
22.14.1 Define when transfer is appropriate for Education & Teaching::learning theory.
22.14.1 Define how the learner strategy modifies instruction for Education & Teaching::learning theory.
22.14.1 Define how a path node represents Education & Teaching::learning theory.
22.14.1 Define the learner-readable reason when Education & Teaching::learning theory becomes the next path target.
22.14.1 Define the evidence needed before Education & Teaching::learning theory can unlock a dependent skill.
22.14.1 Define at least one regression test for Education & Teaching::learning theory.
22.14.2 Define the observable outcome for Education & Teaching::instructional design; it must be something a learner can demonstrate.
22.14.2 Define the prerequisite set for Education & Teaching::instructional design; empty is allowed only when the skill is genuinely foundational.
22.14.2 Define at least one misconception or failure mode for Education & Teaching::instructional design.
22.14.2 Define at least one assessment representation for Education & Teaching::instructional design.
22.14.2 Define at least one application task for Education & Teaching::instructional design.
22.14.2 Define at least one progression criterion for Education & Teaching::instructional design.
22.14.2 Define what evidence counts as mastery for Education & Teaching::instructional design.
22.14.2 Define what evidence counts as unstable mastery for Education & Teaching::instructional design.
22.14.2 Define when remediation is required for Education & Teaching::instructional design.
22.14.2 Define when transfer is appropriate for Education & Teaching::instructional design.
22.14.2 Define how the learner strategy modifies instruction for Education & Teaching::instructional design.
22.14.2 Define how a path node represents Education & Teaching::instructional design.
22.14.2 Define the learner-readable reason when Education & Teaching::instructional design becomes the next path target.
22.14.2 Define the evidence needed before Education & Teaching::instructional design can unlock a dependent skill.
22.14.2 Define at least one regression test for Education & Teaching::instructional design.
22.14.3 Define the observable outcome for Education & Teaching::assessment; it must be something a learner can demonstrate.
22.14.3 Define the prerequisite set for Education & Teaching::assessment; empty is allowed only when the skill is genuinely foundational.
22.14.3 Define at least one misconception or failure mode for Education & Teaching::assessment.
22.14.3 Define at least one assessment representation for Education & Teaching::assessment.
22.14.3 Define at least one application task for Education & Teaching::assessment.
22.14.3 Define at least one progression criterion for Education & Teaching::assessment.
22.14.3 Define what evidence counts as mastery for Education & Teaching::assessment.
22.14.3 Define what evidence counts as unstable mastery for Education & Teaching::assessment.
22.14.3 Define when remediation is required for Education & Teaching::assessment.
22.14.3 Define when transfer is appropriate for Education & Teaching::assessment.
22.14.3 Define how the learner strategy modifies instruction for Education & Teaching::assessment.
22.14.3 Define how a path node represents Education & Teaching::assessment.
22.14.3 Define the learner-readable reason when Education & Teaching::assessment becomes the next path target.
22.14.3 Define the evidence needed before Education & Teaching::assessment can unlock a dependent skill.
22.14.3 Define at least one regression test for Education & Teaching::assessment.
22.14.4 Define the observable outcome for Education & Teaching::classroom practice; it must be something a learner can demonstrate.
22.14.4 Define the prerequisite set for Education & Teaching::classroom practice; empty is allowed only when the skill is genuinely foundational.
22.14.4 Define at least one misconception or failure mode for Education & Teaching::classroom practice.
22.14.4 Define at least one assessment representation for Education & Teaching::classroom practice.
22.14.4 Define at least one application task for Education & Teaching::classroom practice.
22.14.4 Define at least one progression criterion for Education & Teaching::classroom practice.
22.14.4 Define what evidence counts as mastery for Education & Teaching::classroom practice.
22.14.4 Define what evidence counts as unstable mastery for Education & Teaching::classroom practice.
22.14.4 Define when remediation is required for Education & Teaching::classroom practice.
22.14.4 Define when transfer is appropriate for Education & Teaching::classroom practice.
22.14.4 Define how the learner strategy modifies instruction for Education & Teaching::classroom practice.
22.14.4 Define how a path node represents Education & Teaching::classroom practice.
22.14.4 Define the learner-readable reason when Education & Teaching::classroom practice becomes the next path target.
22.14.4 Define the evidence needed before Education & Teaching::classroom practice can unlock a dependent skill.
22.14.4 Define at least one regression test for Education & Teaching::classroom practice.
22.14.5 Define the observable outcome for Education & Teaching::curriculum; it must be something a learner can demonstrate.
22.14.5 Define the prerequisite set for Education & Teaching::curriculum; empty is allowed only when the skill is genuinely foundational.
22.14.5 Define at least one misconception or failure mode for Education & Teaching::curriculum.
22.14.5 Define at least one assessment representation for Education & Teaching::curriculum.
22.14.5 Define at least one application task for Education & Teaching::curriculum.
22.14.5 Define at least one progression criterion for Education & Teaching::curriculum.
22.14.5 Define what evidence counts as mastery for Education & Teaching::curriculum.
22.14.5 Define what evidence counts as unstable mastery for Education & Teaching::curriculum.
22.14.5 Define when remediation is required for Education & Teaching::curriculum.
22.14.5 Define when transfer is appropriate for Education & Teaching::curriculum.
22.14.5 Define how the learner strategy modifies instruction for Education & Teaching::curriculum.
22.14.5 Define how a path node represents Education & Teaching::curriculum.
22.14.5 Define the learner-readable reason when Education & Teaching::curriculum becomes the next path target.
22.14.5 Define the evidence needed before Education & Teaching::curriculum can unlock a dependent skill.
22.14.5 Define at least one regression test for Education & Teaching::curriculum.
22.14.6 Define the observable outcome for Education & Teaching::feedback; it must be something a learner can demonstrate.
22.14.6 Define the prerequisite set for Education & Teaching::feedback; empty is allowed only when the skill is genuinely foundational.
22.14.6 Define at least one misconception or failure mode for Education & Teaching::feedback.
22.14.6 Define at least one assessment representation for Education & Teaching::feedback.
22.14.6 Define at least one application task for Education & Teaching::feedback.
22.14.6 Define at least one progression criterion for Education & Teaching::feedback.
22.14.6 Define what evidence counts as mastery for Education & Teaching::feedback.
22.14.6 Define what evidence counts as unstable mastery for Education & Teaching::feedback.
22.14.6 Define when remediation is required for Education & Teaching::feedback.
22.14.6 Define when transfer is appropriate for Education & Teaching::feedback.
22.14.6 Define how the learner strategy modifies instruction for Education & Teaching::feedback.
22.14.6 Define how a path node represents Education & Teaching::feedback.
22.14.6 Define the learner-readable reason when Education & Teaching::feedback becomes the next path target.
22.14.6 Define the evidence needed before Education & Teaching::feedback can unlock a dependent skill.
22.14.6 Define at least one regression test for Education & Teaching::feedback.
# 22.15 DEEP OPERATIONAL CONTRACT — Electronics & Electrical Engineering
22.15.1 Define the observable outcome for Electronics & Electrical Engineering::circuits; it must be something a learner can demonstrate.
22.15.1 Define the prerequisite set for Electronics & Electrical Engineering::circuits; empty is allowed only when the skill is genuinely foundational.
22.15.1 Define at least one misconception or failure mode for Electronics & Electrical Engineering::circuits.
22.15.1 Define at least one assessment representation for Electronics & Electrical Engineering::circuits.
22.15.1 Define at least one application task for Electronics & Electrical Engineering::circuits.
22.15.1 Define at least one progression criterion for Electronics & Electrical Engineering::circuits.
22.15.1 Define what evidence counts as mastery for Electronics & Electrical Engineering::circuits.
22.15.1 Define what evidence counts as unstable mastery for Electronics & Electrical Engineering::circuits.
22.15.1 Define when remediation is required for Electronics & Electrical Engineering::circuits.
22.15.1 Define when transfer is appropriate for Electronics & Electrical Engineering::circuits.
22.15.1 Define how the learner strategy modifies instruction for Electronics & Electrical Engineering::circuits.
22.15.1 Define how a path node represents Electronics & Electrical Engineering::circuits.
22.15.1 Define the learner-readable reason when Electronics & Electrical Engineering::circuits becomes the next path target.
22.15.1 Define the evidence needed before Electronics & Electrical Engineering::circuits can unlock a dependent skill.
22.15.1 Define at least one regression test for Electronics & Electrical Engineering::circuits.
22.15.2 Define the observable outcome for Electronics & Electrical Engineering::signals; it must be something a learner can demonstrate.
22.15.2 Define the prerequisite set for Electronics & Electrical Engineering::signals; empty is allowed only when the skill is genuinely foundational.
22.15.2 Define at least one misconception or failure mode for Electronics & Electrical Engineering::signals.
22.15.2 Define at least one assessment representation for Electronics & Electrical Engineering::signals.
22.15.2 Define at least one application task for Electronics & Electrical Engineering::signals.
22.15.2 Define at least one progression criterion for Electronics & Electrical Engineering::signals.
22.15.2 Define what evidence counts as mastery for Electronics & Electrical Engineering::signals.
22.15.2 Define what evidence counts as unstable mastery for Electronics & Electrical Engineering::signals.
22.15.2 Define when remediation is required for Electronics & Electrical Engineering::signals.
22.15.2 Define when transfer is appropriate for Electronics & Electrical Engineering::signals.
22.15.2 Define how the learner strategy modifies instruction for Electronics & Electrical Engineering::signals.
22.15.2 Define how a path node represents Electronics & Electrical Engineering::signals.
22.15.2 Define the learner-readable reason when Electronics & Electrical Engineering::signals becomes the next path target.
22.15.2 Define the evidence needed before Electronics & Electrical Engineering::signals can unlock a dependent skill.
22.15.2 Define at least one regression test for Electronics & Electrical Engineering::signals.
22.15.3 Define the observable outcome for Electronics & Electrical Engineering::digital logic; it must be something a learner can demonstrate.
22.15.3 Define the prerequisite set for Electronics & Electrical Engineering::digital logic; empty is allowed only when the skill is genuinely foundational.
22.15.3 Define at least one misconception or failure mode for Electronics & Electrical Engineering::digital logic.
22.15.3 Define at least one assessment representation for Electronics & Electrical Engineering::digital logic.
22.15.3 Define at least one application task for Electronics & Electrical Engineering::digital logic.
22.15.3 Define at least one progression criterion for Electronics & Electrical Engineering::digital logic.
22.15.3 Define what evidence counts as mastery for Electronics & Electrical Engineering::digital logic.
22.15.3 Define what evidence counts as unstable mastery for Electronics & Electrical Engineering::digital logic.
22.15.3 Define when remediation is required for Electronics & Electrical Engineering::digital logic.
22.15.3 Define when transfer is appropriate for Electronics & Electrical Engineering::digital logic.
22.15.3 Define how the learner strategy modifies instruction for Electronics & Electrical Engineering::digital logic.
22.15.3 Define how a path node represents Electronics & Electrical Engineering::digital logic.
22.15.3 Define the learner-readable reason when Electronics & Electrical Engineering::digital logic becomes the next path target.
22.15.3 Define the evidence needed before Electronics & Electrical Engineering::digital logic can unlock a dependent skill.
22.15.3 Define at least one regression test for Electronics & Electrical Engineering::digital logic.
22.15.4 Define the observable outcome for Electronics & Electrical Engineering::electronics; it must be something a learner can demonstrate.
22.15.4 Define the prerequisite set for Electronics & Electrical Engineering::electronics; empty is allowed only when the skill is genuinely foundational.
22.15.4 Define at least one misconception or failure mode for Electronics & Electrical Engineering::electronics.
22.15.4 Define at least one assessment representation for Electronics & Electrical Engineering::electronics.
22.15.4 Define at least one application task for Electronics & Electrical Engineering::electronics.
22.15.4 Define at least one progression criterion for Electronics & Electrical Engineering::electronics.
22.15.4 Define what evidence counts as mastery for Electronics & Electrical Engineering::electronics.
22.15.4 Define what evidence counts as unstable mastery for Electronics & Electrical Engineering::electronics.
22.15.4 Define when remediation is required for Electronics & Electrical Engineering::electronics.
22.15.4 Define when transfer is appropriate for Electronics & Electrical Engineering::electronics.
22.15.4 Define how the learner strategy modifies instruction for Electronics & Electrical Engineering::electronics.
22.15.4 Define how a path node represents Electronics & Electrical Engineering::electronics.
22.15.4 Define the learner-readable reason when Electronics & Electrical Engineering::electronics becomes the next path target.
22.15.4 Define the evidence needed before Electronics & Electrical Engineering::electronics can unlock a dependent skill.
22.15.4 Define at least one regression test for Electronics & Electrical Engineering::electronics.
22.15.5 Define the observable outcome for Electronics & Electrical Engineering::electromagnetism; it must be something a learner can demonstrate.
22.15.5 Define the prerequisite set for Electronics & Electrical Engineering::electromagnetism; empty is allowed only when the skill is genuinely foundational.
22.15.5 Define at least one misconception or failure mode for Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define at least one assessment representation for Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define at least one application task for Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define at least one progression criterion for Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define what evidence counts as mastery for Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define what evidence counts as unstable mastery for Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define when remediation is required for Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define when transfer is appropriate for Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define how the learner strategy modifies instruction for Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define how a path node represents Electronics & Electrical Engineering::electromagnetism.
22.15.5 Define the learner-readable reason when Electronics & Electrical Engineering::electromagnetism becomes the next path target.
22.15.5 Define the evidence needed before Electronics & Electrical Engineering::electromagnetism can unlock a dependent skill.
22.15.5 Define at least one regression test for Electronics & Electrical Engineering::electromagnetism.
22.15.6 Define the observable outcome for Electronics & Electrical Engineering::control; it must be something a learner can demonstrate.
22.15.6 Define the prerequisite set for Electronics & Electrical Engineering::control; empty is allowed only when the skill is genuinely foundational.
22.15.6 Define at least one misconception or failure mode for Electronics & Electrical Engineering::control.
22.15.6 Define at least one assessment representation for Electronics & Electrical Engineering::control.
22.15.6 Define at least one application task for Electronics & Electrical Engineering::control.
22.15.6 Define at least one progression criterion for Electronics & Electrical Engineering::control.
22.15.6 Define what evidence counts as mastery for Electronics & Electrical Engineering::control.
22.15.6 Define what evidence counts as unstable mastery for Electronics & Electrical Engineering::control.
22.15.6 Define when remediation is required for Electronics & Electrical Engineering::control.
22.15.6 Define when transfer is appropriate for Electronics & Electrical Engineering::control.
22.15.6 Define how the learner strategy modifies instruction for Electronics & Electrical Engineering::control.
22.15.6 Define how a path node represents Electronics & Electrical Engineering::control.
22.15.6 Define the learner-readable reason when Electronics & Electrical Engineering::control becomes the next path target.
22.15.6 Define the evidence needed before Electronics & Electrical Engineering::control can unlock a dependent skill.
22.15.6 Define at least one regression test for Electronics & Electrical Engineering::control.
# 22.16 DEEP OPERATIONAL CONTRACT — Environmental Science
22.16.1 Define the observable outcome for Environmental Science::ecology; it must be something a learner can demonstrate.
22.16.1 Define the prerequisite set for Environmental Science::ecology; empty is allowed only when the skill is genuinely foundational.
22.16.1 Define at least one misconception or failure mode for Environmental Science::ecology.
22.16.1 Define at least one assessment representation for Environmental Science::ecology.
22.16.1 Define at least one application task for Environmental Science::ecology.
22.16.1 Define at least one progression criterion for Environmental Science::ecology.
22.16.1 Define what evidence counts as mastery for Environmental Science::ecology.
22.16.1 Define what evidence counts as unstable mastery for Environmental Science::ecology.
22.16.1 Define when remediation is required for Environmental Science::ecology.
22.16.1 Define when transfer is appropriate for Environmental Science::ecology.
22.16.1 Define how the learner strategy modifies instruction for Environmental Science::ecology.
22.16.1 Define how a path node represents Environmental Science::ecology.
22.16.1 Define the learner-readable reason when Environmental Science::ecology becomes the next path target.
22.16.1 Define the evidence needed before Environmental Science::ecology can unlock a dependent skill.
22.16.1 Define at least one regression test for Environmental Science::ecology.
22.16.2 Define the observable outcome for Environmental Science::climate; it must be something a learner can demonstrate.
22.16.2 Define the prerequisite set for Environmental Science::climate; empty is allowed only when the skill is genuinely foundational.
22.16.2 Define at least one misconception or failure mode for Environmental Science::climate.
22.16.2 Define at least one assessment representation for Environmental Science::climate.
22.16.2 Define at least one application task for Environmental Science::climate.
22.16.2 Define at least one progression criterion for Environmental Science::climate.
22.16.2 Define what evidence counts as mastery for Environmental Science::climate.
22.16.2 Define what evidence counts as unstable mastery for Environmental Science::climate.
22.16.2 Define when remediation is required for Environmental Science::climate.
22.16.2 Define when transfer is appropriate for Environmental Science::climate.
22.16.2 Define how the learner strategy modifies instruction for Environmental Science::climate.
22.16.2 Define how a path node represents Environmental Science::climate.
22.16.2 Define the learner-readable reason when Environmental Science::climate becomes the next path target.
22.16.2 Define the evidence needed before Environmental Science::climate can unlock a dependent skill.
22.16.2 Define at least one regression test for Environmental Science::climate.
22.16.3 Define the observable outcome for Environmental Science::water; it must be something a learner can demonstrate.
22.16.3 Define the prerequisite set for Environmental Science::water; empty is allowed only when the skill is genuinely foundational.
22.16.3 Define at least one misconception or failure mode for Environmental Science::water.
22.16.3 Define at least one assessment representation for Environmental Science::water.
22.16.3 Define at least one application task for Environmental Science::water.
22.16.3 Define at least one progression criterion for Environmental Science::water.
22.16.3 Define what evidence counts as mastery for Environmental Science::water.
22.16.3 Define what evidence counts as unstable mastery for Environmental Science::water.
22.16.3 Define when remediation is required for Environmental Science::water.
22.16.3 Define when transfer is appropriate for Environmental Science::water.
22.16.3 Define how the learner strategy modifies instruction for Environmental Science::water.
22.16.3 Define how a path node represents Environmental Science::water.
22.16.3 Define the learner-readable reason when Environmental Science::water becomes the next path target.
22.16.3 Define the evidence needed before Environmental Science::water can unlock a dependent skill.
22.16.3 Define at least one regression test for Environmental Science::water.
22.16.4 Define the observable outcome for Environmental Science::pollution; it must be something a learner can demonstrate.
22.16.4 Define the prerequisite set for Environmental Science::pollution; empty is allowed only when the skill is genuinely foundational.
22.16.4 Define at least one misconception or failure mode for Environmental Science::pollution.
22.16.4 Define at least one assessment representation for Environmental Science::pollution.
22.16.4 Define at least one application task for Environmental Science::pollution.
22.16.4 Define at least one progression criterion for Environmental Science::pollution.
22.16.4 Define what evidence counts as mastery for Environmental Science::pollution.
22.16.4 Define what evidence counts as unstable mastery for Environmental Science::pollution.
22.16.4 Define when remediation is required for Environmental Science::pollution.
22.16.4 Define when transfer is appropriate for Environmental Science::pollution.
22.16.4 Define how the learner strategy modifies instruction for Environmental Science::pollution.
22.16.4 Define how a path node represents Environmental Science::pollution.
22.16.4 Define the learner-readable reason when Environmental Science::pollution becomes the next path target.
22.16.4 Define the evidence needed before Environmental Science::pollution can unlock a dependent skill.
22.16.4 Define at least one regression test for Environmental Science::pollution.
22.16.5 Define the observable outcome for Environmental Science::conservation; it must be something a learner can demonstrate.
22.16.5 Define the prerequisite set for Environmental Science::conservation; empty is allowed only when the skill is genuinely foundational.
22.16.5 Define at least one misconception or failure mode for Environmental Science::conservation.
22.16.5 Define at least one assessment representation for Environmental Science::conservation.
22.16.5 Define at least one application task for Environmental Science::conservation.
22.16.5 Define at least one progression criterion for Environmental Science::conservation.
22.16.5 Define what evidence counts as mastery for Environmental Science::conservation.
22.16.5 Define what evidence counts as unstable mastery for Environmental Science::conservation.
22.16.5 Define when remediation is required for Environmental Science::conservation.
22.16.5 Define when transfer is appropriate for Environmental Science::conservation.
22.16.5 Define how the learner strategy modifies instruction for Environmental Science::conservation.
22.16.5 Define how a path node represents Environmental Science::conservation.
22.16.5 Define the learner-readable reason when Environmental Science::conservation becomes the next path target.
22.16.5 Define the evidence needed before Environmental Science::conservation can unlock a dependent skill.
22.16.5 Define at least one regression test for Environmental Science::conservation.
22.16.6 Define the observable outcome for Environmental Science::environmental policy; it must be something a learner can demonstrate.
22.16.6 Define the prerequisite set for Environmental Science::environmental policy; empty is allowed only when the skill is genuinely foundational.
22.16.6 Define at least one misconception or failure mode for Environmental Science::environmental policy.
22.16.6 Define at least one assessment representation for Environmental Science::environmental policy.
22.16.6 Define at least one application task for Environmental Science::environmental policy.
22.16.6 Define at least one progression criterion for Environmental Science::environmental policy.
22.16.6 Define what evidence counts as mastery for Environmental Science::environmental policy.
22.16.6 Define what evidence counts as unstable mastery for Environmental Science::environmental policy.
22.16.6 Define when remediation is required for Environmental Science::environmental policy.
22.16.6 Define when transfer is appropriate for Environmental Science::environmental policy.
22.16.6 Define how the learner strategy modifies instruction for Environmental Science::environmental policy.
22.16.6 Define how a path node represents Environmental Science::environmental policy.
22.16.6 Define the learner-readable reason when Environmental Science::environmental policy becomes the next path target.
22.16.6 Define the evidence needed before Environmental Science::environmental policy can unlock a dependent skill.
22.16.6 Define at least one regression test for Environmental Science::environmental policy.
# 22.17 DEEP OPERATIONAL CONTRACT — Finance & Accounting
22.17.1 Define the observable outcome for Finance & Accounting::financial statements; it must be something a learner can demonstrate.
22.17.1 Define the prerequisite set for Finance & Accounting::financial statements; empty is allowed only when the skill is genuinely foundational.
22.17.1 Define at least one misconception or failure mode for Finance & Accounting::financial statements.
22.17.1 Define at least one assessment representation for Finance & Accounting::financial statements.
22.17.1 Define at least one application task for Finance & Accounting::financial statements.
22.17.1 Define at least one progression criterion for Finance & Accounting::financial statements.
22.17.1 Define what evidence counts as mastery for Finance & Accounting::financial statements.
22.17.1 Define what evidence counts as unstable mastery for Finance & Accounting::financial statements.
22.17.1 Define when remediation is required for Finance & Accounting::financial statements.
22.17.1 Define when transfer is appropriate for Finance & Accounting::financial statements.
22.17.1 Define how the learner strategy modifies instruction for Finance & Accounting::financial statements.
22.17.1 Define how a path node represents Finance & Accounting::financial statements.
22.17.1 Define the learner-readable reason when Finance & Accounting::financial statements becomes the next path target.
22.17.1 Define the evidence needed before Finance & Accounting::financial statements can unlock a dependent skill.
22.17.1 Define at least one regression test for Finance & Accounting::financial statements.
22.17.2 Define the observable outcome for Finance & Accounting::accounting; it must be something a learner can demonstrate.
22.17.2 Define the prerequisite set for Finance & Accounting::accounting; empty is allowed only when the skill is genuinely foundational.
22.17.2 Define at least one misconception or failure mode for Finance & Accounting::accounting.
22.17.2 Define at least one assessment representation for Finance & Accounting::accounting.
22.17.2 Define at least one application task for Finance & Accounting::accounting.
22.17.2 Define at least one progression criterion for Finance & Accounting::accounting.
22.17.2 Define what evidence counts as mastery for Finance & Accounting::accounting.
22.17.2 Define what evidence counts as unstable mastery for Finance & Accounting::accounting.
22.17.2 Define when remediation is required for Finance & Accounting::accounting.
22.17.2 Define when transfer is appropriate for Finance & Accounting::accounting.
22.17.2 Define how the learner strategy modifies instruction for Finance & Accounting::accounting.
22.17.2 Define how a path node represents Finance & Accounting::accounting.
22.17.2 Define the learner-readable reason when Finance & Accounting::accounting becomes the next path target.
22.17.2 Define the evidence needed before Finance & Accounting::accounting can unlock a dependent skill.
22.17.2 Define at least one regression test for Finance & Accounting::accounting.
22.17.3 Define the observable outcome for Finance & Accounting::valuation; it must be something a learner can demonstrate.
22.17.3 Define the prerequisite set for Finance & Accounting::valuation; empty is allowed only when the skill is genuinely foundational.
22.17.3 Define at least one misconception or failure mode for Finance & Accounting::valuation.
22.17.3 Define at least one assessment representation for Finance & Accounting::valuation.
22.17.3 Define at least one application task for Finance & Accounting::valuation.
22.17.3 Define at least one progression criterion for Finance & Accounting::valuation.
22.17.3 Define what evidence counts as mastery for Finance & Accounting::valuation.
22.17.3 Define what evidence counts as unstable mastery for Finance & Accounting::valuation.
22.17.3 Define when remediation is required for Finance & Accounting::valuation.
22.17.3 Define when transfer is appropriate for Finance & Accounting::valuation.
22.17.3 Define how the learner strategy modifies instruction for Finance & Accounting::valuation.
22.17.3 Define how a path node represents Finance & Accounting::valuation.
22.17.3 Define the learner-readable reason when Finance & Accounting::valuation becomes the next path target.
22.17.3 Define the evidence needed before Finance & Accounting::valuation can unlock a dependent skill.
22.17.3 Define at least one regression test for Finance & Accounting::valuation.
22.17.4 Define the observable outcome for Finance & Accounting::risk; it must be something a learner can demonstrate.
22.17.4 Define the prerequisite set for Finance & Accounting::risk; empty is allowed only when the skill is genuinely foundational.
22.17.4 Define at least one misconception or failure mode for Finance & Accounting::risk.
22.17.4 Define at least one assessment representation for Finance & Accounting::risk.
22.17.4 Define at least one application task for Finance & Accounting::risk.
22.17.4 Define at least one progression criterion for Finance & Accounting::risk.
22.17.4 Define what evidence counts as mastery for Finance & Accounting::risk.
22.17.4 Define what evidence counts as unstable mastery for Finance & Accounting::risk.
22.17.4 Define when remediation is required for Finance & Accounting::risk.
22.17.4 Define when transfer is appropriate for Finance & Accounting::risk.
22.17.4 Define how the learner strategy modifies instruction for Finance & Accounting::risk.
22.17.4 Define how a path node represents Finance & Accounting::risk.
22.17.4 Define the learner-readable reason when Finance & Accounting::risk becomes the next path target.
22.17.4 Define the evidence needed before Finance & Accounting::risk can unlock a dependent skill.
22.17.4 Define at least one regression test for Finance & Accounting::risk.
22.17.5 Define the observable outcome for Finance & Accounting::markets; it must be something a learner can demonstrate.
22.17.5 Define the prerequisite set for Finance & Accounting::markets; empty is allowed only when the skill is genuinely foundational.
22.17.5 Define at least one misconception or failure mode for Finance & Accounting::markets.
22.17.5 Define at least one assessment representation for Finance & Accounting::markets.
22.17.5 Define at least one application task for Finance & Accounting::markets.
22.17.5 Define at least one progression criterion for Finance & Accounting::markets.
22.17.5 Define what evidence counts as mastery for Finance & Accounting::markets.
22.17.5 Define what evidence counts as unstable mastery for Finance & Accounting::markets.
22.17.5 Define when remediation is required for Finance & Accounting::markets.
22.17.5 Define when transfer is appropriate for Finance & Accounting::markets.
22.17.5 Define how the learner strategy modifies instruction for Finance & Accounting::markets.
22.17.5 Define how a path node represents Finance & Accounting::markets.
22.17.5 Define the learner-readable reason when Finance & Accounting::markets becomes the next path target.
22.17.5 Define the evidence needed before Finance & Accounting::markets can unlock a dependent skill.
22.17.5 Define at least one regression test for Finance & Accounting::markets.
22.17.6 Define the observable outcome for Finance & Accounting::corporate finance; it must be something a learner can demonstrate.
22.17.6 Define the prerequisite set for Finance & Accounting::corporate finance; empty is allowed only when the skill is genuinely foundational.
22.17.6 Define at least one misconception or failure mode for Finance & Accounting::corporate finance.
22.17.6 Define at least one assessment representation for Finance & Accounting::corporate finance.
22.17.6 Define at least one application task for Finance & Accounting::corporate finance.
22.17.6 Define at least one progression criterion for Finance & Accounting::corporate finance.
22.17.6 Define what evidence counts as mastery for Finance & Accounting::corporate finance.
22.17.6 Define what evidence counts as unstable mastery for Finance & Accounting::corporate finance.
22.17.6 Define when remediation is required for Finance & Accounting::corporate finance.
22.17.6 Define when transfer is appropriate for Finance & Accounting::corporate finance.
22.17.6 Define how the learner strategy modifies instruction for Finance & Accounting::corporate finance.
22.17.6 Define how a path node represents Finance & Accounting::corporate finance.
22.17.6 Define the learner-readable reason when Finance & Accounting::corporate finance becomes the next path target.
22.17.6 Define the evidence needed before Finance & Accounting::corporate finance can unlock a dependent skill.
22.17.6 Define at least one regression test for Finance & Accounting::corporate finance.
# 22.18 DEEP OPERATIONAL CONTRACT — General Knowledge & Interdisciplinary Studies
22.18.1 Define the observable outcome for General Knowledge & Interdisciplinary Studies::science; it must be something a learner can demonstrate.
22.18.1 Define the prerequisite set for General Knowledge & Interdisciplinary Studies::science; empty is allowed only when the skill is genuinely foundational.
22.18.1 Define at least one misconception or failure mode for General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define at least one assessment representation for General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define at least one application task for General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define at least one progression criterion for General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define what evidence counts as mastery for General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define what evidence counts as unstable mastery for General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define when remediation is required for General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define when transfer is appropriate for General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define how the learner strategy modifies instruction for General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define how a path node represents General Knowledge & Interdisciplinary Studies::science.
22.18.1 Define the learner-readable reason when General Knowledge & Interdisciplinary Studies::science becomes the next path target.
22.18.1 Define the evidence needed before General Knowledge & Interdisciplinary Studies::science can unlock a dependent skill.
22.18.1 Define at least one regression test for General Knowledge & Interdisciplinary Studies::science.
22.18.2 Define the observable outcome for General Knowledge & Interdisciplinary Studies::history; it must be something a learner can demonstrate.
22.18.2 Define the prerequisite set for General Knowledge & Interdisciplinary Studies::history; empty is allowed only when the skill is genuinely foundational.
22.18.2 Define at least one misconception or failure mode for General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define at least one assessment representation for General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define at least one application task for General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define at least one progression criterion for General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define what evidence counts as mastery for General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define what evidence counts as unstable mastery for General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define when remediation is required for General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define when transfer is appropriate for General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define how the learner strategy modifies instruction for General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define how a path node represents General Knowledge & Interdisciplinary Studies::history.
22.18.2 Define the learner-readable reason when General Knowledge & Interdisciplinary Studies::history becomes the next path target.
22.18.2 Define the evidence needed before General Knowledge & Interdisciplinary Studies::history can unlock a dependent skill.
22.18.2 Define at least one regression test for General Knowledge & Interdisciplinary Studies::history.
22.18.3 Define the observable outcome for General Knowledge & Interdisciplinary Studies::society; it must be something a learner can demonstrate.
22.18.3 Define the prerequisite set for General Knowledge & Interdisciplinary Studies::society; empty is allowed only when the skill is genuinely foundational.
22.18.3 Define at least one misconception or failure mode for General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define at least one assessment representation for General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define at least one application task for General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define at least one progression criterion for General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define what evidence counts as mastery for General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define what evidence counts as unstable mastery for General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define when remediation is required for General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define when transfer is appropriate for General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define how the learner strategy modifies instruction for General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define how a path node represents General Knowledge & Interdisciplinary Studies::society.
22.18.3 Define the learner-readable reason when General Knowledge & Interdisciplinary Studies::society becomes the next path target.
22.18.3 Define the evidence needed before General Knowledge & Interdisciplinary Studies::society can unlock a dependent skill.
22.18.3 Define at least one regression test for General Knowledge & Interdisciplinary Studies::society.
22.18.4 Define the observable outcome for General Knowledge & Interdisciplinary Studies::technology; it must be something a learner can demonstrate.
22.18.4 Define the prerequisite set for General Knowledge & Interdisciplinary Studies::technology; empty is allowed only when the skill is genuinely foundational.
22.18.4 Define at least one misconception or failure mode for General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define at least one assessment representation for General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define at least one application task for General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define at least one progression criterion for General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define what evidence counts as mastery for General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define what evidence counts as unstable mastery for General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define when remediation is required for General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define when transfer is appropriate for General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define how the learner strategy modifies instruction for General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define how a path node represents General Knowledge & Interdisciplinary Studies::technology.
22.18.4 Define the learner-readable reason when General Knowledge & Interdisciplinary Studies::technology becomes the next path target.
22.18.4 Define the evidence needed before General Knowledge & Interdisciplinary Studies::technology can unlock a dependent skill.
22.18.4 Define at least one regression test for General Knowledge & Interdisciplinary Studies::technology.
22.18.5 Define the observable outcome for General Knowledge & Interdisciplinary Studies::arts; it must be something a learner can demonstrate.
22.18.5 Define the prerequisite set for General Knowledge & Interdisciplinary Studies::arts; empty is allowed only when the skill is genuinely foundational.
22.18.5 Define at least one misconception or failure mode for General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define at least one assessment representation for General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define at least one application task for General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define at least one progression criterion for General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define what evidence counts as mastery for General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define what evidence counts as unstable mastery for General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define when remediation is required for General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define when transfer is appropriate for General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define how the learner strategy modifies instruction for General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define how a path node represents General Knowledge & Interdisciplinary Studies::arts.
22.18.5 Define the learner-readable reason when General Knowledge & Interdisciplinary Studies::arts becomes the next path target.
22.18.5 Define the evidence needed before General Knowledge & Interdisciplinary Studies::arts can unlock a dependent skill.
22.18.5 Define at least one regression test for General Knowledge & Interdisciplinary Studies::arts.
22.18.6 Define the observable outcome for General Knowledge & Interdisciplinary Studies::cross-domain reasoning; it must be something a learner can demonstrate.
22.18.6 Define the prerequisite set for General Knowledge & Interdisciplinary Studies::cross-domain reasoning; empty is allowed only when the skill is genuinely foundational.
22.18.6 Define at least one misconception or failure mode for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define at least one assessment representation for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define at least one application task for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define at least one progression criterion for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define what evidence counts as mastery for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define what evidence counts as unstable mastery for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define when remediation is required for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define when transfer is appropriate for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define how the learner strategy modifies instruction for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define how a path node represents General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
22.18.6 Define the learner-readable reason when General Knowledge & Interdisciplinary Studies::cross-domain reasoning becomes the next path target.
22.18.6 Define the evidence needed before General Knowledge & Interdisciplinary Studies::cross-domain reasoning can unlock a dependent skill.
22.18.6 Define at least one regression test for General Knowledge & Interdisciplinary Studies::cross-domain reasoning.
# 22.19 DEEP OPERATIONAL CONTRACT — Geography
22.19.1 Define the observable outcome for Geography::physical geography; it must be something a learner can demonstrate.
22.19.1 Define the prerequisite set for Geography::physical geography; empty is allowed only when the skill is genuinely foundational.
22.19.1 Define at least one misconception or failure mode for Geography::physical geography.
22.19.1 Define at least one assessment representation for Geography::physical geography.
22.19.1 Define at least one application task for Geography::physical geography.
22.19.1 Define at least one progression criterion for Geography::physical geography.
22.19.1 Define what evidence counts as mastery for Geography::physical geography.
22.19.1 Define what evidence counts as unstable mastery for Geography::physical geography.
22.19.1 Define when remediation is required for Geography::physical geography.
22.19.1 Define when transfer is appropriate for Geography::physical geography.
22.19.1 Define how the learner strategy modifies instruction for Geography::physical geography.
22.19.1 Define how a path node represents Geography::physical geography.
22.19.1 Define the learner-readable reason when Geography::physical geography becomes the next path target.
22.19.1 Define the evidence needed before Geography::physical geography can unlock a dependent skill.
22.19.1 Define at least one regression test for Geography::physical geography.
22.19.2 Define the observable outcome for Geography::human geography; it must be something a learner can demonstrate.
22.19.2 Define the prerequisite set for Geography::human geography; empty is allowed only when the skill is genuinely foundational.
22.19.2 Define at least one misconception or failure mode for Geography::human geography.
22.19.2 Define at least one assessment representation for Geography::human geography.
22.19.2 Define at least one application task for Geography::human geography.
22.19.2 Define at least one progression criterion for Geography::human geography.
22.19.2 Define what evidence counts as mastery for Geography::human geography.
22.19.2 Define what evidence counts as unstable mastery for Geography::human geography.
22.19.2 Define when remediation is required for Geography::human geography.
22.19.2 Define when transfer is appropriate for Geography::human geography.
22.19.2 Define how the learner strategy modifies instruction for Geography::human geography.
22.19.2 Define how a path node represents Geography::human geography.
22.19.2 Define the learner-readable reason when Geography::human geography becomes the next path target.
22.19.2 Define the evidence needed before Geography::human geography can unlock a dependent skill.
22.19.2 Define at least one regression test for Geography::human geography.
22.19.3 Define the observable outcome for Geography::cartography; it must be something a learner can demonstrate.
22.19.3 Define the prerequisite set for Geography::cartography; empty is allowed only when the skill is genuinely foundational.
22.19.3 Define at least one misconception or failure mode for Geography::cartography.
22.19.3 Define at least one assessment representation for Geography::cartography.
22.19.3 Define at least one application task for Geography::cartography.
22.19.3 Define at least one progression criterion for Geography::cartography.
22.19.3 Define what evidence counts as mastery for Geography::cartography.
22.19.3 Define what evidence counts as unstable mastery for Geography::cartography.
22.19.3 Define when remediation is required for Geography::cartography.
22.19.3 Define when transfer is appropriate for Geography::cartography.
22.19.3 Define how the learner strategy modifies instruction for Geography::cartography.
22.19.3 Define how a path node represents Geography::cartography.
22.19.3 Define the learner-readable reason when Geography::cartography becomes the next path target.
22.19.3 Define the evidence needed before Geography::cartography can unlock a dependent skill.
22.19.3 Define at least one regression test for Geography::cartography.
22.19.4 Define the observable outcome for Geography::GIS; it must be something a learner can demonstrate.
22.19.4 Define the prerequisite set for Geography::GIS; empty is allowed only when the skill is genuinely foundational.
22.19.4 Define at least one misconception or failure mode for Geography::GIS.
22.19.4 Define at least one assessment representation for Geography::GIS.
22.19.4 Define at least one application task for Geography::GIS.
22.19.4 Define at least one progression criterion for Geography::GIS.
22.19.4 Define what evidence counts as mastery for Geography::GIS.
22.19.4 Define what evidence counts as unstable mastery for Geography::GIS.
22.19.4 Define when remediation is required for Geography::GIS.
22.19.4 Define when transfer is appropriate for Geography::GIS.
22.19.4 Define how the learner strategy modifies instruction for Geography::GIS.
22.19.4 Define how a path node represents Geography::GIS.
22.19.4 Define the learner-readable reason when Geography::GIS becomes the next path target.
22.19.4 Define the evidence needed before Geography::GIS can unlock a dependent skill.
22.19.4 Define at least one regression test for Geography::GIS.
22.19.5 Define the observable outcome for Geography::climate; it must be something a learner can demonstrate.
22.19.5 Define the prerequisite set for Geography::climate; empty is allowed only when the skill is genuinely foundational.
22.19.5 Define at least one misconception or failure mode for Geography::climate.
22.19.5 Define at least one assessment representation for Geography::climate.
22.19.5 Define at least one application task for Geography::climate.
22.19.5 Define at least one progression criterion for Geography::climate.
22.19.5 Define what evidence counts as mastery for Geography::climate.
22.19.5 Define what evidence counts as unstable mastery for Geography::climate.
22.19.5 Define when remediation is required for Geography::climate.
22.19.5 Define when transfer is appropriate for Geography::climate.
22.19.5 Define how the learner strategy modifies instruction for Geography::climate.
22.19.5 Define how a path node represents Geography::climate.
22.19.5 Define the learner-readable reason when Geography::climate becomes the next path target.
22.19.5 Define the evidence needed before Geography::climate can unlock a dependent skill.
22.19.5 Define at least one regression test for Geography::climate.
22.19.6 Define the observable outcome for Geography::spatial analysis; it must be something a learner can demonstrate.
22.19.6 Define the prerequisite set for Geography::spatial analysis; empty is allowed only when the skill is genuinely foundational.
22.19.6 Define at least one misconception or failure mode for Geography::spatial analysis.
22.19.6 Define at least one assessment representation for Geography::spatial analysis.
22.19.6 Define at least one application task for Geography::spatial analysis.
22.19.6 Define at least one progression criterion for Geography::spatial analysis.
22.19.6 Define what evidence counts as mastery for Geography::spatial analysis.
22.19.6 Define what evidence counts as unstable mastery for Geography::spatial analysis.
22.19.6 Define when remediation is required for Geography::spatial analysis.
22.19.6 Define when transfer is appropriate for Geography::spatial analysis.
22.19.6 Define how the learner strategy modifies instruction for Geography::spatial analysis.
22.19.6 Define how a path node represents Geography::spatial analysis.
22.19.6 Define the learner-readable reason when Geography::spatial analysis becomes the next path target.
22.19.6 Define the evidence needed before Geography::spatial analysis can unlock a dependent skill.
22.19.6 Define at least one regression test for Geography::spatial analysis.
# 22.20 DEEP OPERATIONAL CONTRACT — History
22.20.1 Define the observable outcome for History::chronology; it must be something a learner can demonstrate.
22.20.1 Define the prerequisite set for History::chronology; empty is allowed only when the skill is genuinely foundational.
22.20.1 Define at least one misconception or failure mode for History::chronology.
22.20.1 Define at least one assessment representation for History::chronology.
22.20.1 Define at least one application task for History::chronology.
22.20.1 Define at least one progression criterion for History::chronology.
22.20.1 Define what evidence counts as mastery for History::chronology.
22.20.1 Define what evidence counts as unstable mastery for History::chronology.
22.20.1 Define when remediation is required for History::chronology.
22.20.1 Define when transfer is appropriate for History::chronology.
22.20.1 Define how the learner strategy modifies instruction for History::chronology.
22.20.1 Define how a path node represents History::chronology.
22.20.1 Define the learner-readable reason when History::chronology becomes the next path target.
22.20.1 Define the evidence needed before History::chronology can unlock a dependent skill.
22.20.1 Define at least one regression test for History::chronology.
22.20.2 Define the observable outcome for History::causation; it must be something a learner can demonstrate.
22.20.2 Define the prerequisite set for History::causation; empty is allowed only when the skill is genuinely foundational.
22.20.2 Define at least one misconception or failure mode for History::causation.
22.20.2 Define at least one assessment representation for History::causation.
22.20.2 Define at least one application task for History::causation.
22.20.2 Define at least one progression criterion for History::causation.
22.20.2 Define what evidence counts as mastery for History::causation.
22.20.2 Define what evidence counts as unstable mastery for History::causation.
22.20.2 Define when remediation is required for History::causation.
22.20.2 Define when transfer is appropriate for History::causation.
22.20.2 Define how the learner strategy modifies instruction for History::causation.
22.20.2 Define how a path node represents History::causation.
22.20.2 Define the learner-readable reason when History::causation becomes the next path target.
22.20.2 Define the evidence needed before History::causation can unlock a dependent skill.
22.20.2 Define at least one regression test for History::causation.
22.20.3 Define the observable outcome for History::source criticism; it must be something a learner can demonstrate.
22.20.3 Define the prerequisite set for History::source criticism; empty is allowed only when the skill is genuinely foundational.
22.20.3 Define at least one misconception or failure mode for History::source criticism.
22.20.3 Define at least one assessment representation for History::source criticism.
22.20.3 Define at least one application task for History::source criticism.
22.20.3 Define at least one progression criterion for History::source criticism.
22.20.3 Define what evidence counts as mastery for History::source criticism.
22.20.3 Define what evidence counts as unstable mastery for History::source criticism.
22.20.3 Define when remediation is required for History::source criticism.
22.20.3 Define when transfer is appropriate for History::source criticism.
22.20.3 Define how the learner strategy modifies instruction for History::source criticism.
22.20.3 Define how a path node represents History::source criticism.
22.20.3 Define the learner-readable reason when History::source criticism becomes the next path target.
22.20.3 Define the evidence needed before History::source criticism can unlock a dependent skill.
22.20.3 Define at least one regression test for History::source criticism.
22.20.4 Define the observable outcome for History::comparative history; it must be something a learner can demonstrate.
22.20.4 Define the prerequisite set for History::comparative history; empty is allowed only when the skill is genuinely foundational.
22.20.4 Define at least one misconception or failure mode for History::comparative history.
22.20.4 Define at least one assessment representation for History::comparative history.
22.20.4 Define at least one application task for History::comparative history.
22.20.4 Define at least one progression criterion for History::comparative history.
22.20.4 Define what evidence counts as mastery for History::comparative history.
22.20.4 Define what evidence counts as unstable mastery for History::comparative history.
22.20.4 Define when remediation is required for History::comparative history.
22.20.4 Define when transfer is appropriate for History::comparative history.
22.20.4 Define how the learner strategy modifies instruction for History::comparative history.
22.20.4 Define how a path node represents History::comparative history.
22.20.4 Define the learner-readable reason when History::comparative history becomes the next path target.
22.20.4 Define the evidence needed before History::comparative history can unlock a dependent skill.
22.20.4 Define at least one regression test for History::comparative history.
22.20.5 Define the observable outcome for History::political history; it must be something a learner can demonstrate.
22.20.5 Define the prerequisite set for History::political history; empty is allowed only when the skill is genuinely foundational.
22.20.5 Define at least one misconception or failure mode for History::political history.
22.20.5 Define at least one assessment representation for History::political history.
22.20.5 Define at least one application task for History::political history.
22.20.5 Define at least one progression criterion for History::political history.
22.20.5 Define what evidence counts as mastery for History::political history.
22.20.5 Define what evidence counts as unstable mastery for History::political history.
22.20.5 Define when remediation is required for History::political history.
22.20.5 Define when transfer is appropriate for History::political history.
22.20.5 Define how the learner strategy modifies instruction for History::political history.
22.20.5 Define how a path node represents History::political history.
22.20.5 Define the learner-readable reason when History::political history becomes the next path target.
22.20.5 Define the evidence needed before History::political history can unlock a dependent skill.
22.20.5 Define at least one regression test for History::political history.
22.20.6 Define the observable outcome for History::social history; it must be something a learner can demonstrate.
22.20.6 Define the prerequisite set for History::social history; empty is allowed only when the skill is genuinely foundational.
22.20.6 Define at least one misconception or failure mode for History::social history.
22.20.6 Define at least one assessment representation for History::social history.
22.20.6 Define at least one application task for History::social history.
22.20.6 Define at least one progression criterion for History::social history.
22.20.6 Define what evidence counts as mastery for History::social history.
22.20.6 Define what evidence counts as unstable mastery for History::social history.
22.20.6 Define when remediation is required for History::social history.
22.20.6 Define when transfer is appropriate for History::social history.
22.20.6 Define how the learner strategy modifies instruction for History::social history.
22.20.6 Define how a path node represents History::social history.
22.20.6 Define the learner-readable reason when History::social history becomes the next path target.
22.20.6 Define the evidence needed before History::social history can unlock a dependent skill.
22.20.6 Define at least one regression test for History::social history.
# 22.21 DEEP OPERATIONAL CONTRACT — Languages & Linguistics
22.21.1 Define the observable outcome for Languages & Linguistics::phonology; it must be something a learner can demonstrate.
22.21.1 Define the prerequisite set for Languages & Linguistics::phonology; empty is allowed only when the skill is genuinely foundational.
22.21.1 Define at least one misconception or failure mode for Languages & Linguistics::phonology.
22.21.1 Define at least one assessment representation for Languages & Linguistics::phonology.
22.21.1 Define at least one application task for Languages & Linguistics::phonology.
22.21.1 Define at least one progression criterion for Languages & Linguistics::phonology.
22.21.1 Define what evidence counts as mastery for Languages & Linguistics::phonology.
22.21.1 Define what evidence counts as unstable mastery for Languages & Linguistics::phonology.
22.21.1 Define when remediation is required for Languages & Linguistics::phonology.
22.21.1 Define when transfer is appropriate for Languages & Linguistics::phonology.
22.21.1 Define how the learner strategy modifies instruction for Languages & Linguistics::phonology.
22.21.1 Define how a path node represents Languages & Linguistics::phonology.
22.21.1 Define the learner-readable reason when Languages & Linguistics::phonology becomes the next path target.
22.21.1 Define the evidence needed before Languages & Linguistics::phonology can unlock a dependent skill.
22.21.1 Define at least one regression test for Languages & Linguistics::phonology.
22.21.2 Define the observable outcome for Languages & Linguistics::morphology; it must be something a learner can demonstrate.
22.21.2 Define the prerequisite set for Languages & Linguistics::morphology; empty is allowed only when the skill is genuinely foundational.
22.21.2 Define at least one misconception or failure mode for Languages & Linguistics::morphology.
22.21.2 Define at least one assessment representation for Languages & Linguistics::morphology.
22.21.2 Define at least one application task for Languages & Linguistics::morphology.
22.21.2 Define at least one progression criterion for Languages & Linguistics::morphology.
22.21.2 Define what evidence counts as mastery for Languages & Linguistics::morphology.
22.21.2 Define what evidence counts as unstable mastery for Languages & Linguistics::morphology.
22.21.2 Define when remediation is required for Languages & Linguistics::morphology.
22.21.2 Define when transfer is appropriate for Languages & Linguistics::morphology.
22.21.2 Define how the learner strategy modifies instruction for Languages & Linguistics::morphology.
22.21.2 Define how a path node represents Languages & Linguistics::morphology.
22.21.2 Define the learner-readable reason when Languages & Linguistics::morphology becomes the next path target.
22.21.2 Define the evidence needed before Languages & Linguistics::morphology can unlock a dependent skill.
22.21.2 Define at least one regression test for Languages & Linguistics::morphology.
22.21.3 Define the observable outcome for Languages & Linguistics::syntax; it must be something a learner can demonstrate.
22.21.3 Define the prerequisite set for Languages & Linguistics::syntax; empty is allowed only when the skill is genuinely foundational.
22.21.3 Define at least one misconception or failure mode for Languages & Linguistics::syntax.
22.21.3 Define at least one assessment representation for Languages & Linguistics::syntax.
22.21.3 Define at least one application task for Languages & Linguistics::syntax.
22.21.3 Define at least one progression criterion for Languages & Linguistics::syntax.
22.21.3 Define what evidence counts as mastery for Languages & Linguistics::syntax.
22.21.3 Define what evidence counts as unstable mastery for Languages & Linguistics::syntax.
22.21.3 Define when remediation is required for Languages & Linguistics::syntax.
22.21.3 Define when transfer is appropriate for Languages & Linguistics::syntax.
22.21.3 Define how the learner strategy modifies instruction for Languages & Linguistics::syntax.
22.21.3 Define how a path node represents Languages & Linguistics::syntax.
22.21.3 Define the learner-readable reason when Languages & Linguistics::syntax becomes the next path target.
22.21.3 Define the evidence needed before Languages & Linguistics::syntax can unlock a dependent skill.
22.21.3 Define at least one regression test for Languages & Linguistics::syntax.
22.21.4 Define the observable outcome for Languages & Linguistics::semantics; it must be something a learner can demonstrate.
22.21.4 Define the prerequisite set for Languages & Linguistics::semantics; empty is allowed only when the skill is genuinely foundational.
22.21.4 Define at least one misconception or failure mode for Languages & Linguistics::semantics.
22.21.4 Define at least one assessment representation for Languages & Linguistics::semantics.
22.21.4 Define at least one application task for Languages & Linguistics::semantics.
22.21.4 Define at least one progression criterion for Languages & Linguistics::semantics.
22.21.4 Define what evidence counts as mastery for Languages & Linguistics::semantics.
22.21.4 Define what evidence counts as unstable mastery for Languages & Linguistics::semantics.
22.21.4 Define when remediation is required for Languages & Linguistics::semantics.
22.21.4 Define when transfer is appropriate for Languages & Linguistics::semantics.
22.21.4 Define how the learner strategy modifies instruction for Languages & Linguistics::semantics.
22.21.4 Define how a path node represents Languages & Linguistics::semantics.
22.21.4 Define the learner-readable reason when Languages & Linguistics::semantics becomes the next path target.
22.21.4 Define the evidence needed before Languages & Linguistics::semantics can unlock a dependent skill.
22.21.4 Define at least one regression test for Languages & Linguistics::semantics.
22.21.5 Define the observable outcome for Languages & Linguistics::pragmatics; it must be something a learner can demonstrate.
22.21.5 Define the prerequisite set for Languages & Linguistics::pragmatics; empty is allowed only when the skill is genuinely foundational.
22.21.5 Define at least one misconception or failure mode for Languages & Linguistics::pragmatics.
22.21.5 Define at least one assessment representation for Languages & Linguistics::pragmatics.
22.21.5 Define at least one application task for Languages & Linguistics::pragmatics.
22.21.5 Define at least one progression criterion for Languages & Linguistics::pragmatics.
22.21.5 Define what evidence counts as mastery for Languages & Linguistics::pragmatics.
22.21.5 Define what evidence counts as unstable mastery for Languages & Linguistics::pragmatics.
22.21.5 Define when remediation is required for Languages & Linguistics::pragmatics.
22.21.5 Define when transfer is appropriate for Languages & Linguistics::pragmatics.
22.21.5 Define how the learner strategy modifies instruction for Languages & Linguistics::pragmatics.
22.21.5 Define how a path node represents Languages & Linguistics::pragmatics.
22.21.5 Define the learner-readable reason when Languages & Linguistics::pragmatics becomes the next path target.
22.21.5 Define the evidence needed before Languages & Linguistics::pragmatics can unlock a dependent skill.
22.21.5 Define at least one regression test for Languages & Linguistics::pragmatics.
22.21.6 Define the observable outcome for Languages & Linguistics::language production; it must be something a learner can demonstrate.
22.21.6 Define the prerequisite set for Languages & Linguistics::language production; empty is allowed only when the skill is genuinely foundational.
22.21.6 Define at least one misconception or failure mode for Languages & Linguistics::language production.
22.21.6 Define at least one assessment representation for Languages & Linguistics::language production.
22.21.6 Define at least one application task for Languages & Linguistics::language production.
22.21.6 Define at least one progression criterion for Languages & Linguistics::language production.
22.21.6 Define what evidence counts as mastery for Languages & Linguistics::language production.
22.21.6 Define what evidence counts as unstable mastery for Languages & Linguistics::language production.
22.21.6 Define when remediation is required for Languages & Linguistics::language production.
22.21.6 Define when transfer is appropriate for Languages & Linguistics::language production.
22.21.6 Define how the learner strategy modifies instruction for Languages & Linguistics::language production.
22.21.6 Define how a path node represents Languages & Linguistics::language production.
22.21.6 Define the learner-readable reason when Languages & Linguistics::language production becomes the next path target.
22.21.6 Define the evidence needed before Languages & Linguistics::language production can unlock a dependent skill.
22.21.6 Define at least one regression test for Languages & Linguistics::language production.
# 22.22 DEEP OPERATIONAL CONTRACT — Law
22.22.1 Define the observable outcome for Law::legal rules; it must be something a learner can demonstrate.
22.22.1 Define the prerequisite set for Law::legal rules; empty is allowed only when the skill is genuinely foundational.
22.22.1 Define at least one misconception or failure mode for Law::legal rules.
22.22.1 Define at least one assessment representation for Law::legal rules.
22.22.1 Define at least one application task for Law::legal rules.
22.22.1 Define at least one progression criterion for Law::legal rules.
22.22.1 Define what evidence counts as mastery for Law::legal rules.
22.22.1 Define what evidence counts as unstable mastery for Law::legal rules.
22.22.1 Define when remediation is required for Law::legal rules.
22.22.1 Define when transfer is appropriate for Law::legal rules.
22.22.1 Define how the learner strategy modifies instruction for Law::legal rules.
22.22.1 Define how a path node represents Law::legal rules.
22.22.1 Define the learner-readable reason when Law::legal rules becomes the next path target.
22.22.1 Define the evidence needed before Law::legal rules can unlock a dependent skill.
22.22.1 Define at least one regression test for Law::legal rules.
22.22.2 Define the observable outcome for Law::case analysis; it must be something a learner can demonstrate.
22.22.2 Define the prerequisite set for Law::case analysis; empty is allowed only when the skill is genuinely foundational.
22.22.2 Define at least one misconception or failure mode for Law::case analysis.
22.22.2 Define at least one assessment representation for Law::case analysis.
22.22.2 Define at least one application task for Law::case analysis.
22.22.2 Define at least one progression criterion for Law::case analysis.
22.22.2 Define what evidence counts as mastery for Law::case analysis.
22.22.2 Define what evidence counts as unstable mastery for Law::case analysis.
22.22.2 Define when remediation is required for Law::case analysis.
22.22.2 Define when transfer is appropriate for Law::case analysis.
22.22.2 Define how the learner strategy modifies instruction for Law::case analysis.
22.22.2 Define how a path node represents Law::case analysis.
22.22.2 Define the learner-readable reason when Law::case analysis becomes the next path target.
22.22.2 Define the evidence needed before Law::case analysis can unlock a dependent skill.
22.22.2 Define at least one regression test for Law::case analysis.
22.22.3 Define the observable outcome for Law::statutory interpretation; it must be something a learner can demonstrate.
22.22.3 Define the prerequisite set for Law::statutory interpretation; empty is allowed only when the skill is genuinely foundational.
22.22.3 Define at least one misconception or failure mode for Law::statutory interpretation.
22.22.3 Define at least one assessment representation for Law::statutory interpretation.
22.22.3 Define at least one application task for Law::statutory interpretation.
22.22.3 Define at least one progression criterion for Law::statutory interpretation.
22.22.3 Define what evidence counts as mastery for Law::statutory interpretation.
22.22.3 Define what evidence counts as unstable mastery for Law::statutory interpretation.
22.22.3 Define when remediation is required for Law::statutory interpretation.
22.22.3 Define when transfer is appropriate for Law::statutory interpretation.
22.22.3 Define how the learner strategy modifies instruction for Law::statutory interpretation.
22.22.3 Define how a path node represents Law::statutory interpretation.
22.22.3 Define the learner-readable reason when Law::statutory interpretation becomes the next path target.
22.22.3 Define the evidence needed before Law::statutory interpretation can unlock a dependent skill.
22.22.3 Define at least one regression test for Law::statutory interpretation.
22.22.4 Define the observable outcome for Law::evidence; it must be something a learner can demonstrate.
22.22.4 Define the prerequisite set for Law::evidence; empty is allowed only when the skill is genuinely foundational.
22.22.4 Define at least one misconception or failure mode for Law::evidence.
22.22.4 Define at least one assessment representation for Law::evidence.
22.22.4 Define at least one application task for Law::evidence.
22.22.4 Define at least one progression criterion for Law::evidence.
22.22.4 Define what evidence counts as mastery for Law::evidence.
22.22.4 Define what evidence counts as unstable mastery for Law::evidence.
22.22.4 Define when remediation is required for Law::evidence.
22.22.4 Define when transfer is appropriate for Law::evidence.
22.22.4 Define how the learner strategy modifies instruction for Law::evidence.
22.22.4 Define how a path node represents Law::evidence.
22.22.4 Define the learner-readable reason when Law::evidence becomes the next path target.
22.22.4 Define the evidence needed before Law::evidence can unlock a dependent skill.
22.22.4 Define at least one regression test for Law::evidence.
22.22.5 Define the observable outcome for Law::reasoning; it must be something a learner can demonstrate.
22.22.5 Define the prerequisite set for Law::reasoning; empty is allowed only when the skill is genuinely foundational.
22.22.5 Define at least one misconception or failure mode for Law::reasoning.
22.22.5 Define at least one assessment representation for Law::reasoning.
22.22.5 Define at least one application task for Law::reasoning.
22.22.5 Define at least one progression criterion for Law::reasoning.
22.22.5 Define what evidence counts as mastery for Law::reasoning.
22.22.5 Define what evidence counts as unstable mastery for Law::reasoning.
22.22.5 Define when remediation is required for Law::reasoning.
22.22.5 Define when transfer is appropriate for Law::reasoning.
22.22.5 Define how the learner strategy modifies instruction for Law::reasoning.
22.22.5 Define how a path node represents Law::reasoning.
22.22.5 Define the learner-readable reason when Law::reasoning becomes the next path target.
22.22.5 Define the evidence needed before Law::reasoning can unlock a dependent skill.
22.22.5 Define at least one regression test for Law::reasoning.
22.22.6 Define the observable outcome for Law::argumentation; it must be something a learner can demonstrate.
22.22.6 Define the prerequisite set for Law::argumentation; empty is allowed only when the skill is genuinely foundational.
22.22.6 Define at least one misconception or failure mode for Law::argumentation.
22.22.6 Define at least one assessment representation for Law::argumentation.
22.22.6 Define at least one application task for Law::argumentation.
22.22.6 Define at least one progression criterion for Law::argumentation.
22.22.6 Define what evidence counts as mastery for Law::argumentation.
22.22.6 Define what evidence counts as unstable mastery for Law::argumentation.
22.22.6 Define when remediation is required for Law::argumentation.
22.22.6 Define when transfer is appropriate for Law::argumentation.
22.22.6 Define how the learner strategy modifies instruction for Law::argumentation.
22.22.6 Define how a path node represents Law::argumentation.
22.22.6 Define the learner-readable reason when Law::argumentation becomes the next path target.
22.22.6 Define the evidence needed before Law::argumentation can unlock a dependent skill.
22.22.6 Define at least one regression test for Law::argumentation.
# 22.23 DEEP OPERATIONAL CONTRACT — Literature & Writing
22.23.1 Define the observable outcome for Literature & Writing::close reading; it must be something a learner can demonstrate.
22.23.1 Define the prerequisite set for Literature & Writing::close reading; empty is allowed only when the skill is genuinely foundational.
22.23.1 Define at least one misconception or failure mode for Literature & Writing::close reading.
22.23.1 Define at least one assessment representation for Literature & Writing::close reading.
22.23.1 Define at least one application task for Literature & Writing::close reading.
22.23.1 Define at least one progression criterion for Literature & Writing::close reading.
22.23.1 Define what evidence counts as mastery for Literature & Writing::close reading.
22.23.1 Define what evidence counts as unstable mastery for Literature & Writing::close reading.
22.23.1 Define when remediation is required for Literature & Writing::close reading.
22.23.1 Define when transfer is appropriate for Literature & Writing::close reading.
22.23.1 Define how the learner strategy modifies instruction for Literature & Writing::close reading.
22.23.1 Define how a path node represents Literature & Writing::close reading.
22.23.1 Define the learner-readable reason when Literature & Writing::close reading becomes the next path target.
22.23.1 Define the evidence needed before Literature & Writing::close reading can unlock a dependent skill.
22.23.1 Define at least one regression test for Literature & Writing::close reading.
22.23.2 Define the observable outcome for Literature & Writing::literary analysis; it must be something a learner can demonstrate.
22.23.2 Define the prerequisite set for Literature & Writing::literary analysis; empty is allowed only when the skill is genuinely foundational.
22.23.2 Define at least one misconception or failure mode for Literature & Writing::literary analysis.
22.23.2 Define at least one assessment representation for Literature & Writing::literary analysis.
22.23.2 Define at least one application task for Literature & Writing::literary analysis.
22.23.2 Define at least one progression criterion for Literature & Writing::literary analysis.
22.23.2 Define what evidence counts as mastery for Literature & Writing::literary analysis.
22.23.2 Define what evidence counts as unstable mastery for Literature & Writing::literary analysis.
22.23.2 Define when remediation is required for Literature & Writing::literary analysis.
22.23.2 Define when transfer is appropriate for Literature & Writing::literary analysis.
22.23.2 Define how the learner strategy modifies instruction for Literature & Writing::literary analysis.
22.23.2 Define how a path node represents Literature & Writing::literary analysis.
22.23.2 Define the learner-readable reason when Literature & Writing::literary analysis becomes the next path target.
22.23.2 Define the evidence needed before Literature & Writing::literary analysis can unlock a dependent skill.
22.23.2 Define at least one regression test for Literature & Writing::literary analysis.
22.23.3 Define the observable outcome for Literature & Writing::argumentation; it must be something a learner can demonstrate.
22.23.3 Define the prerequisite set for Literature & Writing::argumentation; empty is allowed only when the skill is genuinely foundational.
22.23.3 Define at least one misconception or failure mode for Literature & Writing::argumentation.
22.23.3 Define at least one assessment representation for Literature & Writing::argumentation.
22.23.3 Define at least one application task for Literature & Writing::argumentation.
22.23.3 Define at least one progression criterion for Literature & Writing::argumentation.
22.23.3 Define what evidence counts as mastery for Literature & Writing::argumentation.
22.23.3 Define what evidence counts as unstable mastery for Literature & Writing::argumentation.
22.23.3 Define when remediation is required for Literature & Writing::argumentation.
22.23.3 Define when transfer is appropriate for Literature & Writing::argumentation.
22.23.3 Define how the learner strategy modifies instruction for Literature & Writing::argumentation.
22.23.3 Define how a path node represents Literature & Writing::argumentation.
22.23.3 Define the learner-readable reason when Literature & Writing::argumentation becomes the next path target.
22.23.3 Define the evidence needed before Literature & Writing::argumentation can unlock a dependent skill.
22.23.3 Define at least one regression test for Literature & Writing::argumentation.
22.23.4 Define the observable outcome for Literature & Writing::composition; it must be something a learner can demonstrate.
22.23.4 Define the prerequisite set for Literature & Writing::composition; empty is allowed only when the skill is genuinely foundational.
22.23.4 Define at least one misconception or failure mode for Literature & Writing::composition.
22.23.4 Define at least one assessment representation for Literature & Writing::composition.
22.23.4 Define at least one application task for Literature & Writing::composition.
22.23.4 Define at least one progression criterion for Literature & Writing::composition.
22.23.4 Define what evidence counts as mastery for Literature & Writing::composition.
22.23.4 Define what evidence counts as unstable mastery for Literature & Writing::composition.
22.23.4 Define when remediation is required for Literature & Writing::composition.
22.23.4 Define when transfer is appropriate for Literature & Writing::composition.
22.23.4 Define how the learner strategy modifies instruction for Literature & Writing::composition.
22.23.4 Define how a path node represents Literature & Writing::composition.
22.23.4 Define the learner-readable reason when Literature & Writing::composition becomes the next path target.
22.23.4 Define the evidence needed before Literature & Writing::composition can unlock a dependent skill.
22.23.4 Define at least one regression test for Literature & Writing::composition.
22.23.5 Define the observable outcome for Literature & Writing::style; it must be something a learner can demonstrate.
22.23.5 Define the prerequisite set for Literature & Writing::style; empty is allowed only when the skill is genuinely foundational.
22.23.5 Define at least one misconception or failure mode for Literature & Writing::style.
22.23.5 Define at least one assessment representation for Literature & Writing::style.
22.23.5 Define at least one application task for Literature & Writing::style.
22.23.5 Define at least one progression criterion for Literature & Writing::style.
22.23.5 Define what evidence counts as mastery for Literature & Writing::style.
22.23.5 Define what evidence counts as unstable mastery for Literature & Writing::style.
22.23.5 Define when remediation is required for Literature & Writing::style.
22.23.5 Define when transfer is appropriate for Literature & Writing::style.
22.23.5 Define how the learner strategy modifies instruction for Literature & Writing::style.
22.23.5 Define how a path node represents Literature & Writing::style.
22.23.5 Define the learner-readable reason when Literature & Writing::style becomes the next path target.
22.23.5 Define the evidence needed before Literature & Writing::style can unlock a dependent skill.
22.23.5 Define at least one regression test for Literature & Writing::style.
22.23.6 Define the observable outcome for Literature & Writing::revision; it must be something a learner can demonstrate.
22.23.6 Define the prerequisite set for Literature & Writing::revision; empty is allowed only when the skill is genuinely foundational.
22.23.6 Define at least one misconception or failure mode for Literature & Writing::revision.
22.23.6 Define at least one assessment representation for Literature & Writing::revision.
22.23.6 Define at least one application task for Literature & Writing::revision.
22.23.6 Define at least one progression criterion for Literature & Writing::revision.
22.23.6 Define what evidence counts as mastery for Literature & Writing::revision.
22.23.6 Define what evidence counts as unstable mastery for Literature & Writing::revision.
22.23.6 Define when remediation is required for Literature & Writing::revision.
22.23.6 Define when transfer is appropriate for Literature & Writing::revision.
22.23.6 Define how the learner strategy modifies instruction for Literature & Writing::revision.
22.23.6 Define how a path node represents Literature & Writing::revision.
22.23.6 Define the learner-readable reason when Literature & Writing::revision becomes the next path target.
22.23.6 Define the evidence needed before Literature & Writing::revision can unlock a dependent skill.
22.23.6 Define at least one regression test for Literature & Writing::revision.
# 22.24 DEEP OPERATIONAL CONTRACT — Manufacturing & Industrial Technology
22.24.1 Define the observable outcome for Manufacturing & Industrial Technology::materials; it must be something a learner can demonstrate.
22.24.1 Define the prerequisite set for Manufacturing & Industrial Technology::materials; empty is allowed only when the skill is genuinely foundational.
22.24.1 Define at least one misconception or failure mode for Manufacturing & Industrial Technology::materials.
22.24.1 Define at least one assessment representation for Manufacturing & Industrial Technology::materials.
22.24.1 Define at least one application task for Manufacturing & Industrial Technology::materials.
22.24.1 Define at least one progression criterion for Manufacturing & Industrial Technology::materials.
22.24.1 Define what evidence counts as mastery for Manufacturing & Industrial Technology::materials.
22.24.1 Define what evidence counts as unstable mastery for Manufacturing & Industrial Technology::materials.
22.24.1 Define when remediation is required for Manufacturing & Industrial Technology::materials.
22.24.1 Define when transfer is appropriate for Manufacturing & Industrial Technology::materials.
22.24.1 Define how the learner strategy modifies instruction for Manufacturing & Industrial Technology::materials.
22.24.1 Define how a path node represents Manufacturing & Industrial Technology::materials.
22.24.1 Define the learner-readable reason when Manufacturing & Industrial Technology::materials becomes the next path target.
22.24.1 Define the evidence needed before Manufacturing & Industrial Technology::materials can unlock a dependent skill.
22.24.1 Define at least one regression test for Manufacturing & Industrial Technology::materials.
22.24.2 Define the observable outcome for Manufacturing & Industrial Technology::machining; it must be something a learner can demonstrate.
22.24.2 Define the prerequisite set for Manufacturing & Industrial Technology::machining; empty is allowed only when the skill is genuinely foundational.
22.24.2 Define at least one misconception or failure mode for Manufacturing & Industrial Technology::machining.
22.24.2 Define at least one assessment representation for Manufacturing & Industrial Technology::machining.
22.24.2 Define at least one application task for Manufacturing & Industrial Technology::machining.
22.24.2 Define at least one progression criterion for Manufacturing & Industrial Technology::machining.
22.24.2 Define what evidence counts as mastery for Manufacturing & Industrial Technology::machining.
22.24.2 Define what evidence counts as unstable mastery for Manufacturing & Industrial Technology::machining.
22.24.2 Define when remediation is required for Manufacturing & Industrial Technology::machining.
22.24.2 Define when transfer is appropriate for Manufacturing & Industrial Technology::machining.
22.24.2 Define how the learner strategy modifies instruction for Manufacturing & Industrial Technology::machining.
22.24.2 Define how a path node represents Manufacturing & Industrial Technology::machining.
22.24.2 Define the learner-readable reason when Manufacturing & Industrial Technology::machining becomes the next path target.
22.24.2 Define the evidence needed before Manufacturing & Industrial Technology::machining can unlock a dependent skill.
22.24.2 Define at least one regression test for Manufacturing & Industrial Technology::machining.
22.24.3 Define the observable outcome for Manufacturing & Industrial Technology::manufacturing processes; it must be something a learner can demonstrate.
22.24.3 Define the prerequisite set for Manufacturing & Industrial Technology::manufacturing processes; empty is allowed only when the skill is genuinely foundational.
22.24.3 Define at least one misconception or failure mode for Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define at least one assessment representation for Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define at least one application task for Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define at least one progression criterion for Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define what evidence counts as mastery for Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define what evidence counts as unstable mastery for Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define when remediation is required for Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define when transfer is appropriate for Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define how the learner strategy modifies instruction for Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define how a path node represents Manufacturing & Industrial Technology::manufacturing processes.
22.24.3 Define the learner-readable reason when Manufacturing & Industrial Technology::manufacturing processes becomes the next path target.
22.24.3 Define the evidence needed before Manufacturing & Industrial Technology::manufacturing processes can unlock a dependent skill.
22.24.3 Define at least one regression test for Manufacturing & Industrial Technology::manufacturing processes.
22.24.4 Define the observable outcome for Manufacturing & Industrial Technology::quality control; it must be something a learner can demonstrate.
22.24.4 Define the prerequisite set for Manufacturing & Industrial Technology::quality control; empty is allowed only when the skill is genuinely foundational.
22.24.4 Define at least one misconception or failure mode for Manufacturing & Industrial Technology::quality control.
22.24.4 Define at least one assessment representation for Manufacturing & Industrial Technology::quality control.
22.24.4 Define at least one application task for Manufacturing & Industrial Technology::quality control.
22.24.4 Define at least one progression criterion for Manufacturing & Industrial Technology::quality control.
22.24.4 Define what evidence counts as mastery for Manufacturing & Industrial Technology::quality control.
22.24.4 Define what evidence counts as unstable mastery for Manufacturing & Industrial Technology::quality control.
22.24.4 Define when remediation is required for Manufacturing & Industrial Technology::quality control.
22.24.4 Define when transfer is appropriate for Manufacturing & Industrial Technology::quality control.
22.24.4 Define how the learner strategy modifies instruction for Manufacturing & Industrial Technology::quality control.
22.24.4 Define how a path node represents Manufacturing & Industrial Technology::quality control.
22.24.4 Define the learner-readable reason when Manufacturing & Industrial Technology::quality control becomes the next path target.
22.24.4 Define the evidence needed before Manufacturing & Industrial Technology::quality control can unlock a dependent skill.
22.24.4 Define at least one regression test for Manufacturing & Industrial Technology::quality control.
22.24.5 Define the observable outcome for Manufacturing & Industrial Technology::automation; it must be something a learner can demonstrate.
22.24.5 Define the prerequisite set for Manufacturing & Industrial Technology::automation; empty is allowed only when the skill is genuinely foundational.
22.24.5 Define at least one misconception or failure mode for Manufacturing & Industrial Technology::automation.
22.24.5 Define at least one assessment representation for Manufacturing & Industrial Technology::automation.
22.24.5 Define at least one application task for Manufacturing & Industrial Technology::automation.
22.24.5 Define at least one progression criterion for Manufacturing & Industrial Technology::automation.
22.24.5 Define what evidence counts as mastery for Manufacturing & Industrial Technology::automation.
22.24.5 Define what evidence counts as unstable mastery for Manufacturing & Industrial Technology::automation.
22.24.5 Define when remediation is required for Manufacturing & Industrial Technology::automation.
22.24.5 Define when transfer is appropriate for Manufacturing & Industrial Technology::automation.
22.24.5 Define how the learner strategy modifies instruction for Manufacturing & Industrial Technology::automation.
22.24.5 Define how a path node represents Manufacturing & Industrial Technology::automation.
22.24.5 Define the learner-readable reason when Manufacturing & Industrial Technology::automation becomes the next path target.
22.24.5 Define the evidence needed before Manufacturing & Industrial Technology::automation can unlock a dependent skill.
22.24.5 Define at least one regression test for Manufacturing & Industrial Technology::automation.
22.24.6 Define the observable outcome for Manufacturing & Industrial Technology::production systems; it must be something a learner can demonstrate.
22.24.6 Define the prerequisite set for Manufacturing & Industrial Technology::production systems; empty is allowed only when the skill is genuinely foundational.
22.24.6 Define at least one misconception or failure mode for Manufacturing & Industrial Technology::production systems.
22.24.6 Define at least one assessment representation for Manufacturing & Industrial Technology::production systems.
22.24.6 Define at least one application task for Manufacturing & Industrial Technology::production systems.
22.24.6 Define at least one progression criterion for Manufacturing & Industrial Technology::production systems.
22.24.6 Define what evidence counts as mastery for Manufacturing & Industrial Technology::production systems.
22.24.6 Define what evidence counts as unstable mastery for Manufacturing & Industrial Technology::production systems.
22.24.6 Define when remediation is required for Manufacturing & Industrial Technology::production systems.
22.24.6 Define when transfer is appropriate for Manufacturing & Industrial Technology::production systems.
22.24.6 Define how the learner strategy modifies instruction for Manufacturing & Industrial Technology::production systems.
22.24.6 Define how a path node represents Manufacturing & Industrial Technology::production systems.
22.24.6 Define the learner-readable reason when Manufacturing & Industrial Technology::production systems becomes the next path target.
22.24.6 Define the evidence needed before Manufacturing & Industrial Technology::production systems can unlock a dependent skill.
22.24.6 Define at least one regression test for Manufacturing & Industrial Technology::production systems.
# 22.25 DEEP OPERATIONAL CONTRACT — Marketing
22.25.1 Define the observable outcome for Marketing::consumer behavior; it must be something a learner can demonstrate.
22.25.1 Define the prerequisite set for Marketing::consumer behavior; empty is allowed only when the skill is genuinely foundational.
22.25.1 Define at least one misconception or failure mode for Marketing::consumer behavior.
22.25.1 Define at least one assessment representation for Marketing::consumer behavior.
22.25.1 Define at least one application task for Marketing::consumer behavior.
22.25.1 Define at least one progression criterion for Marketing::consumer behavior.
22.25.1 Define what evidence counts as mastery for Marketing::consumer behavior.
22.25.1 Define what evidence counts as unstable mastery for Marketing::consumer behavior.
22.25.1 Define when remediation is required for Marketing::consumer behavior.
22.25.1 Define when transfer is appropriate for Marketing::consumer behavior.
22.25.1 Define how the learner strategy modifies instruction for Marketing::consumer behavior.
22.25.1 Define how a path node represents Marketing::consumer behavior.
22.25.1 Define the learner-readable reason when Marketing::consumer behavior becomes the next path target.
22.25.1 Define the evidence needed before Marketing::consumer behavior can unlock a dependent skill.
22.25.1 Define at least one regression test for Marketing::consumer behavior.
22.25.2 Define the observable outcome for Marketing::market research; it must be something a learner can demonstrate.
22.25.2 Define the prerequisite set for Marketing::market research; empty is allowed only when the skill is genuinely foundational.
22.25.2 Define at least one misconception or failure mode for Marketing::market research.
22.25.2 Define at least one assessment representation for Marketing::market research.
22.25.2 Define at least one application task for Marketing::market research.
22.25.2 Define at least one progression criterion for Marketing::market research.
22.25.2 Define what evidence counts as mastery for Marketing::market research.
22.25.2 Define what evidence counts as unstable mastery for Marketing::market research.
22.25.2 Define when remediation is required for Marketing::market research.
22.25.2 Define when transfer is appropriate for Marketing::market research.
22.25.2 Define how the learner strategy modifies instruction for Marketing::market research.
22.25.2 Define how a path node represents Marketing::market research.
22.25.2 Define the learner-readable reason when Marketing::market research becomes the next path target.
22.25.2 Define the evidence needed before Marketing::market research can unlock a dependent skill.
22.25.2 Define at least one regression test for Marketing::market research.
22.25.3 Define the observable outcome for Marketing::segmentation; it must be something a learner can demonstrate.
22.25.3 Define the prerequisite set for Marketing::segmentation; empty is allowed only when the skill is genuinely foundational.
22.25.3 Define at least one misconception or failure mode for Marketing::segmentation.
22.25.3 Define at least one assessment representation for Marketing::segmentation.
22.25.3 Define at least one application task for Marketing::segmentation.
22.25.3 Define at least one progression criterion for Marketing::segmentation.
22.25.3 Define what evidence counts as mastery for Marketing::segmentation.
22.25.3 Define what evidence counts as unstable mastery for Marketing::segmentation.
22.25.3 Define when remediation is required for Marketing::segmentation.
22.25.3 Define when transfer is appropriate for Marketing::segmentation.
22.25.3 Define how the learner strategy modifies instruction for Marketing::segmentation.
22.25.3 Define how a path node represents Marketing::segmentation.
22.25.3 Define the learner-readable reason when Marketing::segmentation becomes the next path target.
22.25.3 Define the evidence needed before Marketing::segmentation can unlock a dependent skill.
22.25.3 Define at least one regression test for Marketing::segmentation.
22.25.4 Define the observable outcome for Marketing::positioning; it must be something a learner can demonstrate.
22.25.4 Define the prerequisite set for Marketing::positioning; empty is allowed only when the skill is genuinely foundational.
22.25.4 Define at least one misconception or failure mode for Marketing::positioning.
22.25.4 Define at least one assessment representation for Marketing::positioning.
22.25.4 Define at least one application task for Marketing::positioning.
22.25.4 Define at least one progression criterion for Marketing::positioning.
22.25.4 Define what evidence counts as mastery for Marketing::positioning.
22.25.4 Define what evidence counts as unstable mastery for Marketing::positioning.
22.25.4 Define when remediation is required for Marketing::positioning.
22.25.4 Define when transfer is appropriate for Marketing::positioning.
22.25.4 Define how the learner strategy modifies instruction for Marketing::positioning.
22.25.4 Define how a path node represents Marketing::positioning.
22.25.4 Define the learner-readable reason when Marketing::positioning becomes the next path target.
22.25.4 Define the evidence needed before Marketing::positioning can unlock a dependent skill.
22.25.4 Define at least one regression test for Marketing::positioning.
22.25.5 Define the observable outcome for Marketing::branding; it must be something a learner can demonstrate.
22.25.5 Define the prerequisite set for Marketing::branding; empty is allowed only when the skill is genuinely foundational.
22.25.5 Define at least one misconception or failure mode for Marketing::branding.
22.25.5 Define at least one assessment representation for Marketing::branding.
22.25.5 Define at least one application task for Marketing::branding.
22.25.5 Define at least one progression criterion for Marketing::branding.
22.25.5 Define what evidence counts as mastery for Marketing::branding.
22.25.5 Define what evidence counts as unstable mastery for Marketing::branding.
22.25.5 Define when remediation is required for Marketing::branding.
22.25.5 Define when transfer is appropriate for Marketing::branding.
22.25.5 Define how the learner strategy modifies instruction for Marketing::branding.
22.25.5 Define how a path node represents Marketing::branding.
22.25.5 Define the learner-readable reason when Marketing::branding becomes the next path target.
22.25.5 Define the evidence needed before Marketing::branding can unlock a dependent skill.
22.25.5 Define at least one regression test for Marketing::branding.
22.25.6 Define the observable outcome for Marketing::analytics; it must be something a learner can demonstrate.
22.25.6 Define the prerequisite set for Marketing::analytics; empty is allowed only when the skill is genuinely foundational.
22.25.6 Define at least one misconception or failure mode for Marketing::analytics.
22.25.6 Define at least one assessment representation for Marketing::analytics.
22.25.6 Define at least one application task for Marketing::analytics.
22.25.6 Define at least one progression criterion for Marketing::analytics.
22.25.6 Define what evidence counts as mastery for Marketing::analytics.
22.25.6 Define what evidence counts as unstable mastery for Marketing::analytics.
22.25.6 Define when remediation is required for Marketing::analytics.
22.25.6 Define when transfer is appropriate for Marketing::analytics.
22.25.6 Define how the learner strategy modifies instruction for Marketing::analytics.
22.25.6 Define how a path node represents Marketing::analytics.
22.25.6 Define the learner-readable reason when Marketing::analytics becomes the next path target.
22.25.6 Define the evidence needed before Marketing::analytics can unlock a dependent skill.
22.25.6 Define at least one regression test for Marketing::analytics.
# 22.26 DEEP OPERATIONAL CONTRACT — Mathematics
22.26.1 Define the observable outcome for Mathematics::arithmetic; it must be something a learner can demonstrate.
22.26.1 Define the prerequisite set for Mathematics::arithmetic; empty is allowed only when the skill is genuinely foundational.
22.26.1 Define at least one misconception or failure mode for Mathematics::arithmetic.
22.26.1 Define at least one assessment representation for Mathematics::arithmetic.
22.26.1 Define at least one application task for Mathematics::arithmetic.
22.26.1 Define at least one progression criterion for Mathematics::arithmetic.
22.26.1 Define what evidence counts as mastery for Mathematics::arithmetic.
22.26.1 Define what evidence counts as unstable mastery for Mathematics::arithmetic.
22.26.1 Define when remediation is required for Mathematics::arithmetic.
22.26.1 Define when transfer is appropriate for Mathematics::arithmetic.
22.26.1 Define how the learner strategy modifies instruction for Mathematics::arithmetic.
22.26.1 Define how a path node represents Mathematics::arithmetic.
22.26.1 Define the learner-readable reason when Mathematics::arithmetic becomes the next path target.
22.26.1 Define the evidence needed before Mathematics::arithmetic can unlock a dependent skill.
22.26.1 Define at least one regression test for Mathematics::arithmetic.
22.26.2 Define the observable outcome for Mathematics::algebra; it must be something a learner can demonstrate.
22.26.2 Define the prerequisite set for Mathematics::algebra; empty is allowed only when the skill is genuinely foundational.
22.26.2 Define at least one misconception or failure mode for Mathematics::algebra.
22.26.2 Define at least one assessment representation for Mathematics::algebra.
22.26.2 Define at least one application task for Mathematics::algebra.
22.26.2 Define at least one progression criterion for Mathematics::algebra.
22.26.2 Define what evidence counts as mastery for Mathematics::algebra.
22.26.2 Define what evidence counts as unstable mastery for Mathematics::algebra.
22.26.2 Define when remediation is required for Mathematics::algebra.
22.26.2 Define when transfer is appropriate for Mathematics::algebra.
22.26.2 Define how the learner strategy modifies instruction for Mathematics::algebra.
22.26.2 Define how a path node represents Mathematics::algebra.
22.26.2 Define the learner-readable reason when Mathematics::algebra becomes the next path target.
22.26.2 Define the evidence needed before Mathematics::algebra can unlock a dependent skill.
22.26.2 Define at least one regression test for Mathematics::algebra.
22.26.3 Define the observable outcome for Mathematics::geometry; it must be something a learner can demonstrate.
22.26.3 Define the prerequisite set for Mathematics::geometry; empty is allowed only when the skill is genuinely foundational.
22.26.3 Define at least one misconception or failure mode for Mathematics::geometry.
22.26.3 Define at least one assessment representation for Mathematics::geometry.
22.26.3 Define at least one application task for Mathematics::geometry.
22.26.3 Define at least one progression criterion for Mathematics::geometry.
22.26.3 Define what evidence counts as mastery for Mathematics::geometry.
22.26.3 Define what evidence counts as unstable mastery for Mathematics::geometry.
22.26.3 Define when remediation is required for Mathematics::geometry.
22.26.3 Define when transfer is appropriate for Mathematics::geometry.
22.26.3 Define how the learner strategy modifies instruction for Mathematics::geometry.
22.26.3 Define how a path node represents Mathematics::geometry.
22.26.3 Define the learner-readable reason when Mathematics::geometry becomes the next path target.
22.26.3 Define the evidence needed before Mathematics::geometry can unlock a dependent skill.
22.26.3 Define at least one regression test for Mathematics::geometry.
22.26.4 Define the observable outcome for Mathematics::functions; it must be something a learner can demonstrate.
22.26.4 Define the prerequisite set for Mathematics::functions; empty is allowed only when the skill is genuinely foundational.
22.26.4 Define at least one misconception or failure mode for Mathematics::functions.
22.26.4 Define at least one assessment representation for Mathematics::functions.
22.26.4 Define at least one application task for Mathematics::functions.
22.26.4 Define at least one progression criterion for Mathematics::functions.
22.26.4 Define what evidence counts as mastery for Mathematics::functions.
22.26.4 Define what evidence counts as unstable mastery for Mathematics::functions.
22.26.4 Define when remediation is required for Mathematics::functions.
22.26.4 Define when transfer is appropriate for Mathematics::functions.
22.26.4 Define how the learner strategy modifies instruction for Mathematics::functions.
22.26.4 Define how a path node represents Mathematics::functions.
22.26.4 Define the learner-readable reason when Mathematics::functions becomes the next path target.
22.26.4 Define the evidence needed before Mathematics::functions can unlock a dependent skill.
22.26.4 Define at least one regression test for Mathematics::functions.
22.26.5 Define the observable outcome for Mathematics::probability; it must be something a learner can demonstrate.
22.26.5 Define the prerequisite set for Mathematics::probability; empty is allowed only when the skill is genuinely foundational.
22.26.5 Define at least one misconception or failure mode for Mathematics::probability.
22.26.5 Define at least one assessment representation for Mathematics::probability.
22.26.5 Define at least one application task for Mathematics::probability.
22.26.5 Define at least one progression criterion for Mathematics::probability.
22.26.5 Define what evidence counts as mastery for Mathematics::probability.
22.26.5 Define what evidence counts as unstable mastery for Mathematics::probability.
22.26.5 Define when remediation is required for Mathematics::probability.
22.26.5 Define when transfer is appropriate for Mathematics::probability.
22.26.5 Define how the learner strategy modifies instruction for Mathematics::probability.
22.26.5 Define how a path node represents Mathematics::probability.
22.26.5 Define the learner-readable reason when Mathematics::probability becomes the next path target.
22.26.5 Define the evidence needed before Mathematics::probability can unlock a dependent skill.
22.26.5 Define at least one regression test for Mathematics::probability.
22.26.6 Define the observable outcome for Mathematics::proof and reasoning; it must be something a learner can demonstrate.
22.26.6 Define the prerequisite set for Mathematics::proof and reasoning; empty is allowed only when the skill is genuinely foundational.
22.26.6 Define at least one misconception or failure mode for Mathematics::proof and reasoning.
22.26.6 Define at least one assessment representation for Mathematics::proof and reasoning.
22.26.6 Define at least one application task for Mathematics::proof and reasoning.
22.26.6 Define at least one progression criterion for Mathematics::proof and reasoning.
22.26.6 Define what evidence counts as mastery for Mathematics::proof and reasoning.
22.26.6 Define what evidence counts as unstable mastery for Mathematics::proof and reasoning.
22.26.6 Define when remediation is required for Mathematics::proof and reasoning.
22.26.6 Define when transfer is appropriate for Mathematics::proof and reasoning.
22.26.6 Define how the learner strategy modifies instruction for Mathematics::proof and reasoning.
22.26.6 Define how a path node represents Mathematics::proof and reasoning.
22.26.6 Define the learner-readable reason when Mathematics::proof and reasoning becomes the next path target.
22.26.6 Define the evidence needed before Mathematics::proof and reasoning can unlock a dependent skill.
22.26.6 Define at least one regression test for Mathematics::proof and reasoning.
# 22.27 DEEP OPERATIONAL CONTRACT — Mechanical Engineering
22.27.1 Define the observable outcome for Mechanical Engineering::statics; it must be something a learner can demonstrate.
22.27.1 Define the prerequisite set for Mechanical Engineering::statics; empty is allowed only when the skill is genuinely foundational.
22.27.1 Define at least one misconception or failure mode for Mechanical Engineering::statics.
22.27.1 Define at least one assessment representation for Mechanical Engineering::statics.
22.27.1 Define at least one application task for Mechanical Engineering::statics.
22.27.1 Define at least one progression criterion for Mechanical Engineering::statics.
22.27.1 Define what evidence counts as mastery for Mechanical Engineering::statics.
22.27.1 Define what evidence counts as unstable mastery for Mechanical Engineering::statics.
22.27.1 Define when remediation is required for Mechanical Engineering::statics.
22.27.1 Define when transfer is appropriate for Mechanical Engineering::statics.
22.27.1 Define how the learner strategy modifies instruction for Mechanical Engineering::statics.
22.27.1 Define how a path node represents Mechanical Engineering::statics.
22.27.1 Define the learner-readable reason when Mechanical Engineering::statics becomes the next path target.
22.27.1 Define the evidence needed before Mechanical Engineering::statics can unlock a dependent skill.
22.27.1 Define at least one regression test for Mechanical Engineering::statics.
22.27.2 Define the observable outcome for Mechanical Engineering::dynamics; it must be something a learner can demonstrate.
22.27.2 Define the prerequisite set for Mechanical Engineering::dynamics; empty is allowed only when the skill is genuinely foundational.
22.27.2 Define at least one misconception or failure mode for Mechanical Engineering::dynamics.
22.27.2 Define at least one assessment representation for Mechanical Engineering::dynamics.
22.27.2 Define at least one application task for Mechanical Engineering::dynamics.
22.27.2 Define at least one progression criterion for Mechanical Engineering::dynamics.
22.27.2 Define what evidence counts as mastery for Mechanical Engineering::dynamics.
22.27.2 Define what evidence counts as unstable mastery for Mechanical Engineering::dynamics.
22.27.2 Define when remediation is required for Mechanical Engineering::dynamics.
22.27.2 Define when transfer is appropriate for Mechanical Engineering::dynamics.
22.27.2 Define how the learner strategy modifies instruction for Mechanical Engineering::dynamics.
22.27.2 Define how a path node represents Mechanical Engineering::dynamics.
22.27.2 Define the learner-readable reason when Mechanical Engineering::dynamics becomes the next path target.
22.27.2 Define the evidence needed before Mechanical Engineering::dynamics can unlock a dependent skill.
22.27.2 Define at least one regression test for Mechanical Engineering::dynamics.
22.27.3 Define the observable outcome for Mechanical Engineering::mechanics of materials; it must be something a learner can demonstrate.
22.27.3 Define the prerequisite set for Mechanical Engineering::mechanics of materials; empty is allowed only when the skill is genuinely foundational.
22.27.3 Define at least one misconception or failure mode for Mechanical Engineering::mechanics of materials.
22.27.3 Define at least one assessment representation for Mechanical Engineering::mechanics of materials.
22.27.3 Define at least one application task for Mechanical Engineering::mechanics of materials.
22.27.3 Define at least one progression criterion for Mechanical Engineering::mechanics of materials.
22.27.3 Define what evidence counts as mastery for Mechanical Engineering::mechanics of materials.
22.27.3 Define what evidence counts as unstable mastery for Mechanical Engineering::mechanics of materials.
22.27.3 Define when remediation is required for Mechanical Engineering::mechanics of materials.
22.27.3 Define when transfer is appropriate for Mechanical Engineering::mechanics of materials.
22.27.3 Define how the learner strategy modifies instruction for Mechanical Engineering::mechanics of materials.
22.27.3 Define how a path node represents Mechanical Engineering::mechanics of materials.
22.27.3 Define the learner-readable reason when Mechanical Engineering::mechanics of materials becomes the next path target.
22.27.3 Define the evidence needed before Mechanical Engineering::mechanics of materials can unlock a dependent skill.
22.27.3 Define at least one regression test for Mechanical Engineering::mechanics of materials.
22.27.4 Define the observable outcome for Mechanical Engineering::thermodynamics; it must be something a learner can demonstrate.
22.27.4 Define the prerequisite set for Mechanical Engineering::thermodynamics; empty is allowed only when the skill is genuinely foundational.
22.27.4 Define at least one misconception or failure mode for Mechanical Engineering::thermodynamics.
22.27.4 Define at least one assessment representation for Mechanical Engineering::thermodynamics.
22.27.4 Define at least one application task for Mechanical Engineering::thermodynamics.
22.27.4 Define at least one progression criterion for Mechanical Engineering::thermodynamics.
22.27.4 Define what evidence counts as mastery for Mechanical Engineering::thermodynamics.
22.27.4 Define what evidence counts as unstable mastery for Mechanical Engineering::thermodynamics.
22.27.4 Define when remediation is required for Mechanical Engineering::thermodynamics.
22.27.4 Define when transfer is appropriate for Mechanical Engineering::thermodynamics.
22.27.4 Define how the learner strategy modifies instruction for Mechanical Engineering::thermodynamics.
22.27.4 Define how a path node represents Mechanical Engineering::thermodynamics.
22.27.4 Define the learner-readable reason when Mechanical Engineering::thermodynamics becomes the next path target.
22.27.4 Define the evidence needed before Mechanical Engineering::thermodynamics can unlock a dependent skill.
22.27.4 Define at least one regression test for Mechanical Engineering::thermodynamics.
22.27.5 Define the observable outcome for Mechanical Engineering::fluids; it must be something a learner can demonstrate.
22.27.5 Define the prerequisite set for Mechanical Engineering::fluids; empty is allowed only when the skill is genuinely foundational.
22.27.5 Define at least one misconception or failure mode for Mechanical Engineering::fluids.
22.27.5 Define at least one assessment representation for Mechanical Engineering::fluids.
22.27.5 Define at least one application task for Mechanical Engineering::fluids.
22.27.5 Define at least one progression criterion for Mechanical Engineering::fluids.
22.27.5 Define what evidence counts as mastery for Mechanical Engineering::fluids.
22.27.5 Define what evidence counts as unstable mastery for Mechanical Engineering::fluids.
22.27.5 Define when remediation is required for Mechanical Engineering::fluids.
22.27.5 Define when transfer is appropriate for Mechanical Engineering::fluids.
22.27.5 Define how the learner strategy modifies instruction for Mechanical Engineering::fluids.
22.27.5 Define how a path node represents Mechanical Engineering::fluids.
22.27.5 Define the learner-readable reason when Mechanical Engineering::fluids becomes the next path target.
22.27.5 Define the evidence needed before Mechanical Engineering::fluids can unlock a dependent skill.
22.27.5 Define at least one regression test for Mechanical Engineering::fluids.
22.27.6 Define the observable outcome for Mechanical Engineering::machine design; it must be something a learner can demonstrate.
22.27.6 Define the prerequisite set for Mechanical Engineering::machine design; empty is allowed only when the skill is genuinely foundational.
22.27.6 Define at least one misconception or failure mode for Mechanical Engineering::machine design.
22.27.6 Define at least one assessment representation for Mechanical Engineering::machine design.
22.27.6 Define at least one application task for Mechanical Engineering::machine design.
22.27.6 Define at least one progression criterion for Mechanical Engineering::machine design.
22.27.6 Define what evidence counts as mastery for Mechanical Engineering::machine design.
22.27.6 Define what evidence counts as unstable mastery for Mechanical Engineering::machine design.
22.27.6 Define when remediation is required for Mechanical Engineering::machine design.
22.27.6 Define when transfer is appropriate for Mechanical Engineering::machine design.
22.27.6 Define how the learner strategy modifies instruction for Mechanical Engineering::machine design.
22.27.6 Define how a path node represents Mechanical Engineering::machine design.
22.27.6 Define the learner-readable reason when Mechanical Engineering::machine design becomes the next path target.
22.27.6 Define the evidence needed before Mechanical Engineering::machine design can unlock a dependent skill.
22.27.6 Define at least one regression test for Mechanical Engineering::machine design.
# 22.28 DEEP OPERATIONAL CONTRACT — Media & Communication
22.28.1 Define the observable outcome for Media & Communication::communication theory; it must be something a learner can demonstrate.
22.28.1 Define the prerequisite set for Media & Communication::communication theory; empty is allowed only when the skill is genuinely foundational.
22.28.1 Define at least one misconception or failure mode for Media & Communication::communication theory.
22.28.1 Define at least one assessment representation for Media & Communication::communication theory.
22.28.1 Define at least one application task for Media & Communication::communication theory.
22.28.1 Define at least one progression criterion for Media & Communication::communication theory.
22.28.1 Define what evidence counts as mastery for Media & Communication::communication theory.
22.28.1 Define what evidence counts as unstable mastery for Media & Communication::communication theory.
22.28.1 Define when remediation is required for Media & Communication::communication theory.
22.28.1 Define when transfer is appropriate for Media & Communication::communication theory.
22.28.1 Define how the learner strategy modifies instruction for Media & Communication::communication theory.
22.28.1 Define how a path node represents Media & Communication::communication theory.
22.28.1 Define the learner-readable reason when Media & Communication::communication theory becomes the next path target.
22.28.1 Define the evidence needed before Media & Communication::communication theory can unlock a dependent skill.
22.28.1 Define at least one regression test for Media & Communication::communication theory.
22.28.2 Define the observable outcome for Media & Communication::journalism; it must be something a learner can demonstrate.
22.28.2 Define the prerequisite set for Media & Communication::journalism; empty is allowed only when the skill is genuinely foundational.
22.28.2 Define at least one misconception or failure mode for Media & Communication::journalism.
22.28.2 Define at least one assessment representation for Media & Communication::journalism.
22.28.2 Define at least one application task for Media & Communication::journalism.
22.28.2 Define at least one progression criterion for Media & Communication::journalism.
22.28.2 Define what evidence counts as mastery for Media & Communication::journalism.
22.28.2 Define what evidence counts as unstable mastery for Media & Communication::journalism.
22.28.2 Define when remediation is required for Media & Communication::journalism.
22.28.2 Define when transfer is appropriate for Media & Communication::journalism.
22.28.2 Define how the learner strategy modifies instruction for Media & Communication::journalism.
22.28.2 Define how a path node represents Media & Communication::journalism.
22.28.2 Define the learner-readable reason when Media & Communication::journalism becomes the next path target.
22.28.2 Define the evidence needed before Media & Communication::journalism can unlock a dependent skill.
22.28.2 Define at least one regression test for Media & Communication::journalism.
22.28.3 Define the observable outcome for Media & Communication::media production; it must be something a learner can demonstrate.
22.28.3 Define the prerequisite set for Media & Communication::media production; empty is allowed only when the skill is genuinely foundational.
22.28.3 Define at least one misconception or failure mode for Media & Communication::media production.
22.28.3 Define at least one assessment representation for Media & Communication::media production.
22.28.3 Define at least one application task for Media & Communication::media production.
22.28.3 Define at least one progression criterion for Media & Communication::media production.
22.28.3 Define what evidence counts as mastery for Media & Communication::media production.
22.28.3 Define what evidence counts as unstable mastery for Media & Communication::media production.
22.28.3 Define when remediation is required for Media & Communication::media production.
22.28.3 Define when transfer is appropriate for Media & Communication::media production.
22.28.3 Define how the learner strategy modifies instruction for Media & Communication::media production.
22.28.3 Define how a path node represents Media & Communication::media production.
22.28.3 Define the learner-readable reason when Media & Communication::media production becomes the next path target.
22.28.3 Define the evidence needed before Media & Communication::media production can unlock a dependent skill.
22.28.3 Define at least one regression test for Media & Communication::media production.
22.28.4 Define the observable outcome for Media & Communication::audience analysis; it must be something a learner can demonstrate.
22.28.4 Define the prerequisite set for Media & Communication::audience analysis; empty is allowed only when the skill is genuinely foundational.
22.28.4 Define at least one misconception or failure mode for Media & Communication::audience analysis.
22.28.4 Define at least one assessment representation for Media & Communication::audience analysis.
22.28.4 Define at least one application task for Media & Communication::audience analysis.
22.28.4 Define at least one progression criterion for Media & Communication::audience analysis.
22.28.4 Define what evidence counts as mastery for Media & Communication::audience analysis.
22.28.4 Define what evidence counts as unstable mastery for Media & Communication::audience analysis.
22.28.4 Define when remediation is required for Media & Communication::audience analysis.
22.28.4 Define when transfer is appropriate for Media & Communication::audience analysis.
22.28.4 Define how the learner strategy modifies instruction for Media & Communication::audience analysis.
22.28.4 Define how a path node represents Media & Communication::audience analysis.
22.28.4 Define the learner-readable reason when Media & Communication::audience analysis becomes the next path target.
22.28.4 Define the evidence needed before Media & Communication::audience analysis can unlock a dependent skill.
22.28.4 Define at least one regression test for Media & Communication::audience analysis.
22.28.5 Define the observable outcome for Media & Communication::digital media; it must be something a learner can demonstrate.
22.28.5 Define the prerequisite set for Media & Communication::digital media; empty is allowed only when the skill is genuinely foundational.
22.28.5 Define at least one misconception or failure mode for Media & Communication::digital media.
22.28.5 Define at least one assessment representation for Media & Communication::digital media.
22.28.5 Define at least one application task for Media & Communication::digital media.
22.28.5 Define at least one progression criterion for Media & Communication::digital media.
22.28.5 Define what evidence counts as mastery for Media & Communication::digital media.
22.28.5 Define what evidence counts as unstable mastery for Media & Communication::digital media.
22.28.5 Define when remediation is required for Media & Communication::digital media.
22.28.5 Define when transfer is appropriate for Media & Communication::digital media.
22.28.5 Define how the learner strategy modifies instruction for Media & Communication::digital media.
22.28.5 Define how a path node represents Media & Communication::digital media.
22.28.5 Define the learner-readable reason when Media & Communication::digital media becomes the next path target.
22.28.5 Define the evidence needed before Media & Communication::digital media can unlock a dependent skill.
22.28.5 Define at least one regression test for Media & Communication::digital media.
22.28.6 Define the observable outcome for Media & Communication::ethics; it must be something a learner can demonstrate.
22.28.6 Define the prerequisite set for Media & Communication::ethics; empty is allowed only when the skill is genuinely foundational.
22.28.6 Define at least one misconception or failure mode for Media & Communication::ethics.
22.28.6 Define at least one assessment representation for Media & Communication::ethics.
22.28.6 Define at least one application task for Media & Communication::ethics.
22.28.6 Define at least one progression criterion for Media & Communication::ethics.
22.28.6 Define what evidence counts as mastery for Media & Communication::ethics.
22.28.6 Define what evidence counts as unstable mastery for Media & Communication::ethics.
22.28.6 Define when remediation is required for Media & Communication::ethics.
22.28.6 Define when transfer is appropriate for Media & Communication::ethics.
22.28.6 Define how the learner strategy modifies instruction for Media & Communication::ethics.
22.28.6 Define how a path node represents Media & Communication::ethics.
22.28.6 Define the learner-readable reason when Media & Communication::ethics becomes the next path target.
22.28.6 Define the evidence needed before Media & Communication::ethics can unlock a dependent skill.
22.28.6 Define at least one regression test for Media & Communication::ethics.
# 22.29 DEEP OPERATIONAL CONTRACT — Medicine & Health Sciences
22.29.1 Define the observable outcome for Medicine & Health Sciences::anatomy; it must be something a learner can demonstrate.
22.29.1 Define the prerequisite set for Medicine & Health Sciences::anatomy; empty is allowed only when the skill is genuinely foundational.
22.29.1 Define at least one misconception or failure mode for Medicine & Health Sciences::anatomy.
22.29.1 Define at least one assessment representation for Medicine & Health Sciences::anatomy.
22.29.1 Define at least one application task for Medicine & Health Sciences::anatomy.
22.29.1 Define at least one progression criterion for Medicine & Health Sciences::anatomy.
22.29.1 Define what evidence counts as mastery for Medicine & Health Sciences::anatomy.
22.29.1 Define what evidence counts as unstable mastery for Medicine & Health Sciences::anatomy.
22.29.1 Define when remediation is required for Medicine & Health Sciences::anatomy.
22.29.1 Define when transfer is appropriate for Medicine & Health Sciences::anatomy.
22.29.1 Define how the learner strategy modifies instruction for Medicine & Health Sciences::anatomy.
22.29.1 Define how a path node represents Medicine & Health Sciences::anatomy.
22.29.1 Define the learner-readable reason when Medicine & Health Sciences::anatomy becomes the next path target.
22.29.1 Define the evidence needed before Medicine & Health Sciences::anatomy can unlock a dependent skill.
22.29.1 Define at least one regression test for Medicine & Health Sciences::anatomy.
22.29.2 Define the observable outcome for Medicine & Health Sciences::physiology; it must be something a learner can demonstrate.
22.29.2 Define the prerequisite set for Medicine & Health Sciences::physiology; empty is allowed only when the skill is genuinely foundational.
22.29.2 Define at least one misconception or failure mode for Medicine & Health Sciences::physiology.
22.29.2 Define at least one assessment representation for Medicine & Health Sciences::physiology.
22.29.2 Define at least one application task for Medicine & Health Sciences::physiology.
22.29.2 Define at least one progression criterion for Medicine & Health Sciences::physiology.
22.29.2 Define what evidence counts as mastery for Medicine & Health Sciences::physiology.
22.29.2 Define what evidence counts as unstable mastery for Medicine & Health Sciences::physiology.
22.29.2 Define when remediation is required for Medicine & Health Sciences::physiology.
22.29.2 Define when transfer is appropriate for Medicine & Health Sciences::physiology.
22.29.2 Define how the learner strategy modifies instruction for Medicine & Health Sciences::physiology.
22.29.2 Define how a path node represents Medicine & Health Sciences::physiology.
22.29.2 Define the learner-readable reason when Medicine & Health Sciences::physiology becomes the next path target.
22.29.2 Define the evidence needed before Medicine & Health Sciences::physiology can unlock a dependent skill.
22.29.2 Define at least one regression test for Medicine & Health Sciences::physiology.
22.29.3 Define the observable outcome for Medicine & Health Sciences::pathology; it must be something a learner can demonstrate.
22.29.3 Define the prerequisite set for Medicine & Health Sciences::pathology; empty is allowed only when the skill is genuinely foundational.
22.29.3 Define at least one misconception or failure mode for Medicine & Health Sciences::pathology.
22.29.3 Define at least one assessment representation for Medicine & Health Sciences::pathology.
22.29.3 Define at least one application task for Medicine & Health Sciences::pathology.
22.29.3 Define at least one progression criterion for Medicine & Health Sciences::pathology.
22.29.3 Define what evidence counts as mastery for Medicine & Health Sciences::pathology.
22.29.3 Define what evidence counts as unstable mastery for Medicine & Health Sciences::pathology.
22.29.3 Define when remediation is required for Medicine & Health Sciences::pathology.
22.29.3 Define when transfer is appropriate for Medicine & Health Sciences::pathology.
22.29.3 Define how the learner strategy modifies instruction for Medicine & Health Sciences::pathology.
22.29.3 Define how a path node represents Medicine & Health Sciences::pathology.
22.29.3 Define the learner-readable reason when Medicine & Health Sciences::pathology becomes the next path target.
22.29.3 Define the evidence needed before Medicine & Health Sciences::pathology can unlock a dependent skill.
22.29.3 Define at least one regression test for Medicine & Health Sciences::pathology.
22.29.4 Define the observable outcome for Medicine & Health Sciences::pharmacology; it must be something a learner can demonstrate.
22.29.4 Define the prerequisite set for Medicine & Health Sciences::pharmacology; empty is allowed only when the skill is genuinely foundational.
22.29.4 Define at least one misconception or failure mode for Medicine & Health Sciences::pharmacology.
22.29.4 Define at least one assessment representation for Medicine & Health Sciences::pharmacology.
22.29.4 Define at least one application task for Medicine & Health Sciences::pharmacology.
22.29.4 Define at least one progression criterion for Medicine & Health Sciences::pharmacology.
22.29.4 Define what evidence counts as mastery for Medicine & Health Sciences::pharmacology.
22.29.4 Define what evidence counts as unstable mastery for Medicine & Health Sciences::pharmacology.
22.29.4 Define when remediation is required for Medicine & Health Sciences::pharmacology.
22.29.4 Define when transfer is appropriate for Medicine & Health Sciences::pharmacology.
22.29.4 Define how the learner strategy modifies instruction for Medicine & Health Sciences::pharmacology.
22.29.4 Define how a path node represents Medicine & Health Sciences::pharmacology.
22.29.4 Define the learner-readable reason when Medicine & Health Sciences::pharmacology becomes the next path target.
22.29.4 Define the evidence needed before Medicine & Health Sciences::pharmacology can unlock a dependent skill.
22.29.4 Define at least one regression test for Medicine & Health Sciences::pharmacology.
22.29.5 Define the observable outcome for Medicine & Health Sciences::clinical reasoning; it must be something a learner can demonstrate.
22.29.5 Define the prerequisite set for Medicine & Health Sciences::clinical reasoning; empty is allowed only when the skill is genuinely foundational.
22.29.5 Define at least one misconception or failure mode for Medicine & Health Sciences::clinical reasoning.
22.29.5 Define at least one assessment representation for Medicine & Health Sciences::clinical reasoning.
22.29.5 Define at least one application task for Medicine & Health Sciences::clinical reasoning.
22.29.5 Define at least one progression criterion for Medicine & Health Sciences::clinical reasoning.
22.29.5 Define what evidence counts as mastery for Medicine & Health Sciences::clinical reasoning.
22.29.5 Define what evidence counts as unstable mastery for Medicine & Health Sciences::clinical reasoning.
22.29.5 Define when remediation is required for Medicine & Health Sciences::clinical reasoning.
22.29.5 Define when transfer is appropriate for Medicine & Health Sciences::clinical reasoning.
22.29.5 Define how the learner strategy modifies instruction for Medicine & Health Sciences::clinical reasoning.
22.29.5 Define how a path node represents Medicine & Health Sciences::clinical reasoning.
22.29.5 Define the learner-readable reason when Medicine & Health Sciences::clinical reasoning becomes the next path target.
22.29.5 Define the evidence needed before Medicine & Health Sciences::clinical reasoning can unlock a dependent skill.
22.29.5 Define at least one regression test for Medicine & Health Sciences::clinical reasoning.
22.29.6 Define the observable outcome for Medicine & Health Sciences::public health; it must be something a learner can demonstrate.
22.29.6 Define the prerequisite set for Medicine & Health Sciences::public health; empty is allowed only when the skill is genuinely foundational.
22.29.6 Define at least one misconception or failure mode for Medicine & Health Sciences::public health.
22.29.6 Define at least one assessment representation for Medicine & Health Sciences::public health.
22.29.6 Define at least one application task for Medicine & Health Sciences::public health.
22.29.6 Define at least one progression criterion for Medicine & Health Sciences::public health.
22.29.6 Define what evidence counts as mastery for Medicine & Health Sciences::public health.
22.29.6 Define what evidence counts as unstable mastery for Medicine & Health Sciences::public health.
22.29.6 Define when remediation is required for Medicine & Health Sciences::public health.
22.29.6 Define when transfer is appropriate for Medicine & Health Sciences::public health.
22.29.6 Define how the learner strategy modifies instruction for Medicine & Health Sciences::public health.
22.29.6 Define how a path node represents Medicine & Health Sciences::public health.
22.29.6 Define the learner-readable reason when Medicine & Health Sciences::public health becomes the next path target.
22.29.6 Define the evidence needed before Medicine & Health Sciences::public health can unlock a dependent skill.
22.29.6 Define at least one regression test for Medicine & Health Sciences::public health.
# 22.30 DEEP OPERATIONAL CONTRACT — Music
22.30.1 Define the observable outcome for Music::rhythm; it must be something a learner can demonstrate.
22.30.1 Define the prerequisite set for Music::rhythm; empty is allowed only when the skill is genuinely foundational.
22.30.1 Define at least one misconception or failure mode for Music::rhythm.
22.30.1 Define at least one assessment representation for Music::rhythm.
22.30.1 Define at least one application task for Music::rhythm.
22.30.1 Define at least one progression criterion for Music::rhythm.
22.30.1 Define what evidence counts as mastery for Music::rhythm.
22.30.1 Define what evidence counts as unstable mastery for Music::rhythm.
22.30.1 Define when remediation is required for Music::rhythm.
22.30.1 Define when transfer is appropriate for Music::rhythm.
22.30.1 Define how the learner strategy modifies instruction for Music::rhythm.
22.30.1 Define how a path node represents Music::rhythm.
22.30.1 Define the learner-readable reason when Music::rhythm becomes the next path target.
22.30.1 Define the evidence needed before Music::rhythm can unlock a dependent skill.
22.30.1 Define at least one regression test for Music::rhythm.
22.30.2 Define the observable outcome for Music::harmony; it must be something a learner can demonstrate.
22.30.2 Define the prerequisite set for Music::harmony; empty is allowed only when the skill is genuinely foundational.
22.30.2 Define at least one misconception or failure mode for Music::harmony.
22.30.2 Define at least one assessment representation for Music::harmony.
22.30.2 Define at least one application task for Music::harmony.
22.30.2 Define at least one progression criterion for Music::harmony.
22.30.2 Define what evidence counts as mastery for Music::harmony.
22.30.2 Define what evidence counts as unstable mastery for Music::harmony.
22.30.2 Define when remediation is required for Music::harmony.
22.30.2 Define when transfer is appropriate for Music::harmony.
22.30.2 Define how the learner strategy modifies instruction for Music::harmony.
22.30.2 Define how a path node represents Music::harmony.
22.30.2 Define the learner-readable reason when Music::harmony becomes the next path target.
22.30.2 Define the evidence needed before Music::harmony can unlock a dependent skill.
22.30.2 Define at least one regression test for Music::harmony.
22.30.3 Define the observable outcome for Music::melody; it must be something a learner can demonstrate.
22.30.3 Define the prerequisite set for Music::melody; empty is allowed only when the skill is genuinely foundational.
22.30.3 Define at least one misconception or failure mode for Music::melody.
22.30.3 Define at least one assessment representation for Music::melody.
22.30.3 Define at least one application task for Music::melody.
22.30.3 Define at least one progression criterion for Music::melody.
22.30.3 Define what evidence counts as mastery for Music::melody.
22.30.3 Define what evidence counts as unstable mastery for Music::melody.
22.30.3 Define when remediation is required for Music::melody.
22.30.3 Define when transfer is appropriate for Music::melody.
22.30.3 Define how the learner strategy modifies instruction for Music::melody.
22.30.3 Define how a path node represents Music::melody.
22.30.3 Define the learner-readable reason when Music::melody becomes the next path target.
22.30.3 Define the evidence needed before Music::melody can unlock a dependent skill.
22.30.3 Define at least one regression test for Music::melody.
22.30.4 Define the observable outcome for Music::ear training; it must be something a learner can demonstrate.
22.30.4 Define the prerequisite set for Music::ear training; empty is allowed only when the skill is genuinely foundational.
22.30.4 Define at least one misconception or failure mode for Music::ear training.
22.30.4 Define at least one assessment representation for Music::ear training.
22.30.4 Define at least one application task for Music::ear training.
22.30.4 Define at least one progression criterion for Music::ear training.
22.30.4 Define what evidence counts as mastery for Music::ear training.
22.30.4 Define what evidence counts as unstable mastery for Music::ear training.
22.30.4 Define when remediation is required for Music::ear training.
22.30.4 Define when transfer is appropriate for Music::ear training.
22.30.4 Define how the learner strategy modifies instruction for Music::ear training.
22.30.4 Define how a path node represents Music::ear training.
22.30.4 Define the learner-readable reason when Music::ear training becomes the next path target.
22.30.4 Define the evidence needed before Music::ear training can unlock a dependent skill.
22.30.4 Define at least one regression test for Music::ear training.
22.30.5 Define the observable outcome for Music::composition; it must be something a learner can demonstrate.
22.30.5 Define the prerequisite set for Music::composition; empty is allowed only when the skill is genuinely foundational.
22.30.5 Define at least one misconception or failure mode for Music::composition.
22.30.5 Define at least one assessment representation for Music::composition.
22.30.5 Define at least one application task for Music::composition.
22.30.5 Define at least one progression criterion for Music::composition.
22.30.5 Define what evidence counts as mastery for Music::composition.
22.30.5 Define what evidence counts as unstable mastery for Music::composition.
22.30.5 Define when remediation is required for Music::composition.
22.30.5 Define when transfer is appropriate for Music::composition.
22.30.5 Define how the learner strategy modifies instruction for Music::composition.
22.30.5 Define how a path node represents Music::composition.
22.30.5 Define the learner-readable reason when Music::composition becomes the next path target.
22.30.5 Define the evidence needed before Music::composition can unlock a dependent skill.
22.30.5 Define at least one regression test for Music::composition.
22.30.6 Define the observable outcome for Music::music history; it must be something a learner can demonstrate.
22.30.6 Define the prerequisite set for Music::music history; empty is allowed only when the skill is genuinely foundational.
22.30.6 Define at least one misconception or failure mode for Music::music history.
22.30.6 Define at least one assessment representation for Music::music history.
22.30.6 Define at least one application task for Music::music history.
22.30.6 Define at least one progression criterion for Music::music history.
22.30.6 Define what evidence counts as mastery for Music::music history.
22.30.6 Define what evidence counts as unstable mastery for Music::music history.
22.30.6 Define when remediation is required for Music::music history.
22.30.6 Define when transfer is appropriate for Music::music history.
22.30.6 Define how the learner strategy modifies instruction for Music::music history.
22.30.6 Define how a path node represents Music::music history.
22.30.6 Define the learner-readable reason when Music::music history becomes the next path target.
22.30.6 Define the evidence needed before Music::music history can unlock a dependent skill.
22.30.6 Define at least one regression test for Music::music history.
# 22.31 DEEP OPERATIONAL CONTRACT — Philosophy
22.31.1 Define the observable outcome for Philosophy::logic; it must be something a learner can demonstrate.
22.31.1 Define the prerequisite set for Philosophy::logic; empty is allowed only when the skill is genuinely foundational.
22.31.1 Define at least one misconception or failure mode for Philosophy::logic.
22.31.1 Define at least one assessment representation for Philosophy::logic.
22.31.1 Define at least one application task for Philosophy::logic.
22.31.1 Define at least one progression criterion for Philosophy::logic.
22.31.1 Define what evidence counts as mastery for Philosophy::logic.
22.31.1 Define what evidence counts as unstable mastery for Philosophy::logic.
22.31.1 Define when remediation is required for Philosophy::logic.
22.31.1 Define when transfer is appropriate for Philosophy::logic.
22.31.1 Define how the learner strategy modifies instruction for Philosophy::logic.
22.31.1 Define how a path node represents Philosophy::logic.
22.31.1 Define the learner-readable reason when Philosophy::logic becomes the next path target.
22.31.1 Define the evidence needed before Philosophy::logic can unlock a dependent skill.
22.31.1 Define at least one regression test for Philosophy::logic.
22.31.2 Define the observable outcome for Philosophy::epistemology; it must be something a learner can demonstrate.
22.31.2 Define the prerequisite set for Philosophy::epistemology; empty is allowed only when the skill is genuinely foundational.
22.31.2 Define at least one misconception or failure mode for Philosophy::epistemology.
22.31.2 Define at least one assessment representation for Philosophy::epistemology.
22.31.2 Define at least one application task for Philosophy::epistemology.
22.31.2 Define at least one progression criterion for Philosophy::epistemology.
22.31.2 Define what evidence counts as mastery for Philosophy::epistemology.
22.31.2 Define what evidence counts as unstable mastery for Philosophy::epistemology.
22.31.2 Define when remediation is required for Philosophy::epistemology.
22.31.2 Define when transfer is appropriate for Philosophy::epistemology.
22.31.2 Define how the learner strategy modifies instruction for Philosophy::epistemology.
22.31.2 Define how a path node represents Philosophy::epistemology.
22.31.2 Define the learner-readable reason when Philosophy::epistemology becomes the next path target.
22.31.2 Define the evidence needed before Philosophy::epistemology can unlock a dependent skill.
22.31.2 Define at least one regression test for Philosophy::epistemology.
22.31.3 Define the observable outcome for Philosophy::ethics; it must be something a learner can demonstrate.
22.31.3 Define the prerequisite set for Philosophy::ethics; empty is allowed only when the skill is genuinely foundational.
22.31.3 Define at least one misconception or failure mode for Philosophy::ethics.
22.31.3 Define at least one assessment representation for Philosophy::ethics.
22.31.3 Define at least one application task for Philosophy::ethics.
22.31.3 Define at least one progression criterion for Philosophy::ethics.
22.31.3 Define what evidence counts as mastery for Philosophy::ethics.
22.31.3 Define what evidence counts as unstable mastery for Philosophy::ethics.
22.31.3 Define when remediation is required for Philosophy::ethics.
22.31.3 Define when transfer is appropriate for Philosophy::ethics.
22.31.3 Define how the learner strategy modifies instruction for Philosophy::ethics.
22.31.3 Define how a path node represents Philosophy::ethics.
22.31.3 Define the learner-readable reason when Philosophy::ethics becomes the next path target.
22.31.3 Define the evidence needed before Philosophy::ethics can unlock a dependent skill.
22.31.3 Define at least one regression test for Philosophy::ethics.
22.31.4 Define the observable outcome for Philosophy::metaphysics; it must be something a learner can demonstrate.
22.31.4 Define the prerequisite set for Philosophy::metaphysics; empty is allowed only when the skill is genuinely foundational.
22.31.4 Define at least one misconception or failure mode for Philosophy::metaphysics.
22.31.4 Define at least one assessment representation for Philosophy::metaphysics.
22.31.4 Define at least one application task for Philosophy::metaphysics.
22.31.4 Define at least one progression criterion for Philosophy::metaphysics.
22.31.4 Define what evidence counts as mastery for Philosophy::metaphysics.
22.31.4 Define what evidence counts as unstable mastery for Philosophy::metaphysics.
22.31.4 Define when remediation is required for Philosophy::metaphysics.
22.31.4 Define when transfer is appropriate for Philosophy::metaphysics.
22.31.4 Define how the learner strategy modifies instruction for Philosophy::metaphysics.
22.31.4 Define how a path node represents Philosophy::metaphysics.
22.31.4 Define the learner-readable reason when Philosophy::metaphysics becomes the next path target.
22.31.4 Define the evidence needed before Philosophy::metaphysics can unlock a dependent skill.
22.31.4 Define at least one regression test for Philosophy::metaphysics.
22.31.5 Define the observable outcome for Philosophy::argument analysis; it must be something a learner can demonstrate.
22.31.5 Define the prerequisite set for Philosophy::argument analysis; empty is allowed only when the skill is genuinely foundational.
22.31.5 Define at least one misconception or failure mode for Philosophy::argument analysis.
22.31.5 Define at least one assessment representation for Philosophy::argument analysis.
22.31.5 Define at least one application task for Philosophy::argument analysis.
22.31.5 Define at least one progression criterion for Philosophy::argument analysis.
22.31.5 Define what evidence counts as mastery for Philosophy::argument analysis.
22.31.5 Define what evidence counts as unstable mastery for Philosophy::argument analysis.
22.31.5 Define when remediation is required for Philosophy::argument analysis.
22.31.5 Define when transfer is appropriate for Philosophy::argument analysis.
22.31.5 Define how the learner strategy modifies instruction for Philosophy::argument analysis.
22.31.5 Define how a path node represents Philosophy::argument analysis.
22.31.5 Define the learner-readable reason when Philosophy::argument analysis becomes the next path target.
22.31.5 Define the evidence needed before Philosophy::argument analysis can unlock a dependent skill.
22.31.5 Define at least one regression test for Philosophy::argument analysis.
22.31.6 Define the observable outcome for Philosophy::philosophy of mind; it must be something a learner can demonstrate.
22.31.6 Define the prerequisite set for Philosophy::philosophy of mind; empty is allowed only when the skill is genuinely foundational.
22.31.6 Define at least one misconception or failure mode for Philosophy::philosophy of mind.
22.31.6 Define at least one assessment representation for Philosophy::philosophy of mind.
22.31.6 Define at least one application task for Philosophy::philosophy of mind.
22.31.6 Define at least one progression criterion for Philosophy::philosophy of mind.
22.31.6 Define what evidence counts as mastery for Philosophy::philosophy of mind.
22.31.6 Define what evidence counts as unstable mastery for Philosophy::philosophy of mind.
22.31.6 Define when remediation is required for Philosophy::philosophy of mind.
22.31.6 Define when transfer is appropriate for Philosophy::philosophy of mind.
22.31.6 Define how the learner strategy modifies instruction for Philosophy::philosophy of mind.
22.31.6 Define how a path node represents Philosophy::philosophy of mind.
22.31.6 Define the learner-readable reason when Philosophy::philosophy of mind becomes the next path target.
22.31.6 Define the evidence needed before Philosophy::philosophy of mind can unlock a dependent skill.
22.31.6 Define at least one regression test for Philosophy::philosophy of mind.
# 22.32 DEEP OPERATIONAL CONTRACT — Physics
22.32.1 Define the observable outcome for Physics::mechanics; it must be something a learner can demonstrate.
22.32.1 Define the prerequisite set for Physics::mechanics; empty is allowed only when the skill is genuinely foundational.
22.32.1 Define at least one misconception or failure mode for Physics::mechanics.
22.32.1 Define at least one assessment representation for Physics::mechanics.
22.32.1 Define at least one application task for Physics::mechanics.
22.32.1 Define at least one progression criterion for Physics::mechanics.
22.32.1 Define what evidence counts as mastery for Physics::mechanics.
22.32.1 Define what evidence counts as unstable mastery for Physics::mechanics.
22.32.1 Define when remediation is required for Physics::mechanics.
22.32.1 Define when transfer is appropriate for Physics::mechanics.
22.32.1 Define how the learner strategy modifies instruction for Physics::mechanics.
22.32.1 Define how a path node represents Physics::mechanics.
22.32.1 Define the learner-readable reason when Physics::mechanics becomes the next path target.
22.32.1 Define the evidence needed before Physics::mechanics can unlock a dependent skill.
22.32.1 Define at least one regression test for Physics::mechanics.
22.32.2 Define the observable outcome for Physics::energy; it must be something a learner can demonstrate.
22.32.2 Define the prerequisite set for Physics::energy; empty is allowed only when the skill is genuinely foundational.
22.32.2 Define at least one misconception or failure mode for Physics::energy.
22.32.2 Define at least one assessment representation for Physics::energy.
22.32.2 Define at least one application task for Physics::energy.
22.32.2 Define at least one progression criterion for Physics::energy.
22.32.2 Define what evidence counts as mastery for Physics::energy.
22.32.2 Define what evidence counts as unstable mastery for Physics::energy.
22.32.2 Define when remediation is required for Physics::energy.
22.32.2 Define when transfer is appropriate for Physics::energy.
22.32.2 Define how the learner strategy modifies instruction for Physics::energy.
22.32.2 Define how a path node represents Physics::energy.
22.32.2 Define the learner-readable reason when Physics::energy becomes the next path target.
22.32.2 Define the evidence needed before Physics::energy can unlock a dependent skill.
22.32.2 Define at least one regression test for Physics::energy.
22.32.3 Define the observable outcome for Physics::waves; it must be something a learner can demonstrate.
22.32.3 Define the prerequisite set for Physics::waves; empty is allowed only when the skill is genuinely foundational.
22.32.3 Define at least one misconception or failure mode for Physics::waves.
22.32.3 Define at least one assessment representation for Physics::waves.
22.32.3 Define at least one application task for Physics::waves.
22.32.3 Define at least one progression criterion for Physics::waves.
22.32.3 Define what evidence counts as mastery for Physics::waves.
22.32.3 Define what evidence counts as unstable mastery for Physics::waves.
22.32.3 Define when remediation is required for Physics::waves.
22.32.3 Define when transfer is appropriate for Physics::waves.
22.32.3 Define how the learner strategy modifies instruction for Physics::waves.
22.32.3 Define how a path node represents Physics::waves.
22.32.3 Define the learner-readable reason when Physics::waves becomes the next path target.
22.32.3 Define the evidence needed before Physics::waves can unlock a dependent skill.
22.32.3 Define at least one regression test for Physics::waves.
22.32.4 Define the observable outcome for Physics::electricity; it must be something a learner can demonstrate.
22.32.4 Define the prerequisite set for Physics::electricity; empty is allowed only when the skill is genuinely foundational.
22.32.4 Define at least one misconception or failure mode for Physics::electricity.
22.32.4 Define at least one assessment representation for Physics::electricity.
22.32.4 Define at least one application task for Physics::electricity.
22.32.4 Define at least one progression criterion for Physics::electricity.
22.32.4 Define what evidence counts as mastery for Physics::electricity.
22.32.4 Define what evidence counts as unstable mastery for Physics::electricity.
22.32.4 Define when remediation is required for Physics::electricity.
22.32.4 Define when transfer is appropriate for Physics::electricity.
22.32.4 Define how the learner strategy modifies instruction for Physics::electricity.
22.32.4 Define how a path node represents Physics::electricity.
22.32.4 Define the learner-readable reason when Physics::electricity becomes the next path target.
22.32.4 Define the evidence needed before Physics::electricity can unlock a dependent skill.
22.32.4 Define at least one regression test for Physics::electricity.
22.32.5 Define the observable outcome for Physics::thermodynamics; it must be something a learner can demonstrate.
22.32.5 Define the prerequisite set for Physics::thermodynamics; empty is allowed only when the skill is genuinely foundational.
22.32.5 Define at least one misconception or failure mode for Physics::thermodynamics.
22.32.5 Define at least one assessment representation for Physics::thermodynamics.
22.32.5 Define at least one application task for Physics::thermodynamics.
22.32.5 Define at least one progression criterion for Physics::thermodynamics.
22.32.5 Define what evidence counts as mastery for Physics::thermodynamics.
22.32.5 Define what evidence counts as unstable mastery for Physics::thermodynamics.
22.32.5 Define when remediation is required for Physics::thermodynamics.
22.32.5 Define when transfer is appropriate for Physics::thermodynamics.
22.32.5 Define how the learner strategy modifies instruction for Physics::thermodynamics.
22.32.5 Define how a path node represents Physics::thermodynamics.
22.32.5 Define the learner-readable reason when Physics::thermodynamics becomes the next path target.
22.32.5 Define the evidence needed before Physics::thermodynamics can unlock a dependent skill.
22.32.5 Define at least one regression test for Physics::thermodynamics.
22.32.6 Define the observable outcome for Physics::modern physics; it must be something a learner can demonstrate.
22.32.6 Define the prerequisite set for Physics::modern physics; empty is allowed only when the skill is genuinely foundational.
22.32.6 Define at least one misconception or failure mode for Physics::modern physics.
22.32.6 Define at least one assessment representation for Physics::modern physics.
22.32.6 Define at least one application task for Physics::modern physics.
22.32.6 Define at least one progression criterion for Physics::modern physics.
22.32.6 Define what evidence counts as mastery for Physics::modern physics.
22.32.6 Define what evidence counts as unstable mastery for Physics::modern physics.
22.32.6 Define when remediation is required for Physics::modern physics.
22.32.6 Define when transfer is appropriate for Physics::modern physics.
22.32.6 Define how the learner strategy modifies instruction for Physics::modern physics.
22.32.6 Define how a path node represents Physics::modern physics.
22.32.6 Define the learner-readable reason when Physics::modern physics becomes the next path target.
22.32.6 Define the evidence needed before Physics::modern physics can unlock a dependent skill.
22.32.6 Define at least one regression test for Physics::modern physics.
# 22.33 DEEP OPERATIONAL CONTRACT — Political Science & Civics
22.33.1 Define the observable outcome for Political Science & Civics::institutions; it must be something a learner can demonstrate.
22.33.1 Define the prerequisite set for Political Science & Civics::institutions; empty is allowed only when the skill is genuinely foundational.
22.33.1 Define at least one misconception or failure mode for Political Science & Civics::institutions.
22.33.1 Define at least one assessment representation for Political Science & Civics::institutions.
22.33.1 Define at least one application task for Political Science & Civics::institutions.
22.33.1 Define at least one progression criterion for Political Science & Civics::institutions.
22.33.1 Define what evidence counts as mastery for Political Science & Civics::institutions.
22.33.1 Define what evidence counts as unstable mastery for Political Science & Civics::institutions.
22.33.1 Define when remediation is required for Political Science & Civics::institutions.
22.33.1 Define when transfer is appropriate for Political Science & Civics::institutions.
22.33.1 Define how the learner strategy modifies instruction for Political Science & Civics::institutions.
22.33.1 Define how a path node represents Political Science & Civics::institutions.
22.33.1 Define the learner-readable reason when Political Science & Civics::institutions becomes the next path target.
22.33.1 Define the evidence needed before Political Science & Civics::institutions can unlock a dependent skill.
22.33.1 Define at least one regression test for Political Science & Civics::institutions.
22.33.2 Define the observable outcome for Political Science & Civics::political theory; it must be something a learner can demonstrate.
22.33.2 Define the prerequisite set for Political Science & Civics::political theory; empty is allowed only when the skill is genuinely foundational.
22.33.2 Define at least one misconception or failure mode for Political Science & Civics::political theory.
22.33.2 Define at least one assessment representation for Political Science & Civics::political theory.
22.33.2 Define at least one application task for Political Science & Civics::political theory.
22.33.2 Define at least one progression criterion for Political Science & Civics::political theory.
22.33.2 Define what evidence counts as mastery for Political Science & Civics::political theory.
22.33.2 Define what evidence counts as unstable mastery for Political Science & Civics::political theory.
22.33.2 Define when remediation is required for Political Science & Civics::political theory.
22.33.2 Define when transfer is appropriate for Political Science & Civics::political theory.
22.33.2 Define how the learner strategy modifies instruction for Political Science & Civics::political theory.
22.33.2 Define how a path node represents Political Science & Civics::political theory.
22.33.2 Define the learner-readable reason when Political Science & Civics::political theory becomes the next path target.
22.33.2 Define the evidence needed before Political Science & Civics::political theory can unlock a dependent skill.
22.33.2 Define at least one regression test for Political Science & Civics::political theory.
22.33.3 Define the observable outcome for Political Science & Civics::comparative politics; it must be something a learner can demonstrate.
22.33.3 Define the prerequisite set for Political Science & Civics::comparative politics; empty is allowed only when the skill is genuinely foundational.
22.33.3 Define at least one misconception or failure mode for Political Science & Civics::comparative politics.
22.33.3 Define at least one assessment representation for Political Science & Civics::comparative politics.
22.33.3 Define at least one application task for Political Science & Civics::comparative politics.
22.33.3 Define at least one progression criterion for Political Science & Civics::comparative politics.
22.33.3 Define what evidence counts as mastery for Political Science & Civics::comparative politics.
22.33.3 Define what evidence counts as unstable mastery for Political Science & Civics::comparative politics.
22.33.3 Define when remediation is required for Political Science & Civics::comparative politics.
22.33.3 Define when transfer is appropriate for Political Science & Civics::comparative politics.
22.33.3 Define how the learner strategy modifies instruction for Political Science & Civics::comparative politics.
22.33.3 Define how a path node represents Political Science & Civics::comparative politics.
22.33.3 Define the learner-readable reason when Political Science & Civics::comparative politics becomes the next path target.
22.33.3 Define the evidence needed before Political Science & Civics::comparative politics can unlock a dependent skill.
22.33.3 Define at least one regression test for Political Science & Civics::comparative politics.
22.33.4 Define the observable outcome for Political Science & Civics::public policy; it must be something a learner can demonstrate.
22.33.4 Define the prerequisite set for Political Science & Civics::public policy; empty is allowed only when the skill is genuinely foundational.
22.33.4 Define at least one misconception or failure mode for Political Science & Civics::public policy.
22.33.4 Define at least one assessment representation for Political Science & Civics::public policy.
22.33.4 Define at least one application task for Political Science & Civics::public policy.
22.33.4 Define at least one progression criterion for Political Science & Civics::public policy.
22.33.4 Define what evidence counts as mastery for Political Science & Civics::public policy.
22.33.4 Define what evidence counts as unstable mastery for Political Science & Civics::public policy.
22.33.4 Define when remediation is required for Political Science & Civics::public policy.
22.33.4 Define when transfer is appropriate for Political Science & Civics::public policy.
22.33.4 Define how the learner strategy modifies instruction for Political Science & Civics::public policy.
22.33.4 Define how a path node represents Political Science & Civics::public policy.
22.33.4 Define the learner-readable reason when Political Science & Civics::public policy becomes the next path target.
22.33.4 Define the evidence needed before Political Science & Civics::public policy can unlock a dependent skill.
22.33.4 Define at least one regression test for Political Science & Civics::public policy.
22.33.5 Define the observable outcome for Political Science & Civics::citizenship; it must be something a learner can demonstrate.
22.33.5 Define the prerequisite set for Political Science & Civics::citizenship; empty is allowed only when the skill is genuinely foundational.
22.33.5 Define at least one misconception or failure mode for Political Science & Civics::citizenship.
22.33.5 Define at least one assessment representation for Political Science & Civics::citizenship.
22.33.5 Define at least one application task for Political Science & Civics::citizenship.
22.33.5 Define at least one progression criterion for Political Science & Civics::citizenship.
22.33.5 Define what evidence counts as mastery for Political Science & Civics::citizenship.
22.33.5 Define what evidence counts as unstable mastery for Political Science & Civics::citizenship.
22.33.5 Define when remediation is required for Political Science & Civics::citizenship.
22.33.5 Define when transfer is appropriate for Political Science & Civics::citizenship.
22.33.5 Define how the learner strategy modifies instruction for Political Science & Civics::citizenship.
22.33.5 Define how a path node represents Political Science & Civics::citizenship.
22.33.5 Define the learner-readable reason when Political Science & Civics::citizenship becomes the next path target.
22.33.5 Define the evidence needed before Political Science & Civics::citizenship can unlock a dependent skill.
22.33.5 Define at least one regression test for Political Science & Civics::citizenship.
22.33.6 Define the observable outcome for Political Science & Civics::political economy; it must be something a learner can demonstrate.
22.33.6 Define the prerequisite set for Political Science & Civics::political economy; empty is allowed only when the skill is genuinely foundational.
22.33.6 Define at least one misconception or failure mode for Political Science & Civics::political economy.
22.33.6 Define at least one assessment representation for Political Science & Civics::political economy.
22.33.6 Define at least one application task for Political Science & Civics::political economy.
22.33.6 Define at least one progression criterion for Political Science & Civics::political economy.
22.33.6 Define what evidence counts as mastery for Political Science & Civics::political economy.
22.33.6 Define what evidence counts as unstable mastery for Political Science & Civics::political economy.
22.33.6 Define when remediation is required for Political Science & Civics::political economy.
22.33.6 Define when transfer is appropriate for Political Science & Civics::political economy.
22.33.6 Define how the learner strategy modifies instruction for Political Science & Civics::political economy.
22.33.6 Define how a path node represents Political Science & Civics::political economy.
22.33.6 Define the learner-readable reason when Political Science & Civics::political economy becomes the next path target.
22.33.6 Define the evidence needed before Political Science & Civics::political economy can unlock a dependent skill.
22.33.6 Define at least one regression test for Political Science & Civics::political economy.
# 22.34 DEEP OPERATIONAL CONTRACT — Psychology
22.34.1 Define the observable outcome for Psychology::cognition; it must be something a learner can demonstrate.
22.34.1 Define the prerequisite set for Psychology::cognition; empty is allowed only when the skill is genuinely foundational.
22.34.1 Define at least one misconception or failure mode for Psychology::cognition.
22.34.1 Define at least one assessment representation for Psychology::cognition.
22.34.1 Define at least one application task for Psychology::cognition.
22.34.1 Define at least one progression criterion for Psychology::cognition.
22.34.1 Define what evidence counts as mastery for Psychology::cognition.
22.34.1 Define what evidence counts as unstable mastery for Psychology::cognition.
22.34.1 Define when remediation is required for Psychology::cognition.
22.34.1 Define when transfer is appropriate for Psychology::cognition.
22.34.1 Define how the learner strategy modifies instruction for Psychology::cognition.
22.34.1 Define how a path node represents Psychology::cognition.
22.34.1 Define the learner-readable reason when Psychology::cognition becomes the next path target.
22.34.1 Define the evidence needed before Psychology::cognition can unlock a dependent skill.
22.34.1 Define at least one regression test for Psychology::cognition.
22.34.2 Define the observable outcome for Psychology::development; it must be something a learner can demonstrate.
22.34.2 Define the prerequisite set for Psychology::development; empty is allowed only when the skill is genuinely foundational.
22.34.2 Define at least one misconception or failure mode for Psychology::development.
22.34.2 Define at least one assessment representation for Psychology::development.
22.34.2 Define at least one application task for Psychology::development.
22.34.2 Define at least one progression criterion for Psychology::development.
22.34.2 Define what evidence counts as mastery for Psychology::development.
22.34.2 Define what evidence counts as unstable mastery for Psychology::development.
22.34.2 Define when remediation is required for Psychology::development.
22.34.2 Define when transfer is appropriate for Psychology::development.
22.34.2 Define how the learner strategy modifies instruction for Psychology::development.
22.34.2 Define how a path node represents Psychology::development.
22.34.2 Define the learner-readable reason when Psychology::development becomes the next path target.
22.34.2 Define the evidence needed before Psychology::development can unlock a dependent skill.
22.34.2 Define at least one regression test for Psychology::development.
22.34.3 Define the observable outcome for Psychology::social psychology; it must be something a learner can demonstrate.
22.34.3 Define the prerequisite set for Psychology::social psychology; empty is allowed only when the skill is genuinely foundational.
22.34.3 Define at least one misconception or failure mode for Psychology::social psychology.
22.34.3 Define at least one assessment representation for Psychology::social psychology.
22.34.3 Define at least one application task for Psychology::social psychology.
22.34.3 Define at least one progression criterion for Psychology::social psychology.
22.34.3 Define what evidence counts as mastery for Psychology::social psychology.
22.34.3 Define what evidence counts as unstable mastery for Psychology::social psychology.
22.34.3 Define when remediation is required for Psychology::social psychology.
22.34.3 Define when transfer is appropriate for Psychology::social psychology.
22.34.3 Define how the learner strategy modifies instruction for Psychology::social psychology.
22.34.3 Define how a path node represents Psychology::social psychology.
22.34.3 Define the learner-readable reason when Psychology::social psychology becomes the next path target.
22.34.3 Define the evidence needed before Psychology::social psychology can unlock a dependent skill.
22.34.3 Define at least one regression test for Psychology::social psychology.
22.34.4 Define the observable outcome for Psychology::behavior; it must be something a learner can demonstrate.
22.34.4 Define the prerequisite set for Psychology::behavior; empty is allowed only when the skill is genuinely foundational.
22.34.4 Define at least one misconception or failure mode for Psychology::behavior.
22.34.4 Define at least one assessment representation for Psychology::behavior.
22.34.4 Define at least one application task for Psychology::behavior.
22.34.4 Define at least one progression criterion for Psychology::behavior.
22.34.4 Define what evidence counts as mastery for Psychology::behavior.
22.34.4 Define what evidence counts as unstable mastery for Psychology::behavior.
22.34.4 Define when remediation is required for Psychology::behavior.
22.34.4 Define when transfer is appropriate for Psychology::behavior.
22.34.4 Define how the learner strategy modifies instruction for Psychology::behavior.
22.34.4 Define how a path node represents Psychology::behavior.
22.34.4 Define the learner-readable reason when Psychology::behavior becomes the next path target.
22.34.4 Define the evidence needed before Psychology::behavior can unlock a dependent skill.
22.34.4 Define at least one regression test for Psychology::behavior.
22.34.5 Define the observable outcome for Psychology::research methods; it must be something a learner can demonstrate.
22.34.5 Define the prerequisite set for Psychology::research methods; empty is allowed only when the skill is genuinely foundational.
22.34.5 Define at least one misconception or failure mode for Psychology::research methods.
22.34.5 Define at least one assessment representation for Psychology::research methods.
22.34.5 Define at least one application task for Psychology::research methods.
22.34.5 Define at least one progression criterion for Psychology::research methods.
22.34.5 Define what evidence counts as mastery for Psychology::research methods.
22.34.5 Define what evidence counts as unstable mastery for Psychology::research methods.
22.34.5 Define when remediation is required for Psychology::research methods.
22.34.5 Define when transfer is appropriate for Psychology::research methods.
22.34.5 Define how the learner strategy modifies instruction for Psychology::research methods.
22.34.5 Define how a path node represents Psychology::research methods.
22.34.5 Define the learner-readable reason when Psychology::research methods becomes the next path target.
22.34.5 Define the evidence needed before Psychology::research methods can unlock a dependent skill.
22.34.5 Define at least one regression test for Psychology::research methods.
22.34.6 Define the observable outcome for Psychology::neuroscience; it must be something a learner can demonstrate.
22.34.6 Define the prerequisite set for Psychology::neuroscience; empty is allowed only when the skill is genuinely foundational.
22.34.6 Define at least one misconception or failure mode for Psychology::neuroscience.
22.34.6 Define at least one assessment representation for Psychology::neuroscience.
22.34.6 Define at least one application task for Psychology::neuroscience.
22.34.6 Define at least one progression criterion for Psychology::neuroscience.
22.34.6 Define what evidence counts as mastery for Psychology::neuroscience.
22.34.6 Define what evidence counts as unstable mastery for Psychology::neuroscience.
22.34.6 Define when remediation is required for Psychology::neuroscience.
22.34.6 Define when transfer is appropriate for Psychology::neuroscience.
22.34.6 Define how the learner strategy modifies instruction for Psychology::neuroscience.
22.34.6 Define how a path node represents Psychology::neuroscience.
22.34.6 Define the learner-readable reason when Psychology::neuroscience becomes the next path target.
22.34.6 Define the evidence needed before Psychology::neuroscience can unlock a dependent skill.
22.34.6 Define at least one regression test for Psychology::neuroscience.
# 22.35 DEEP OPERATIONAL CONTRACT — Robotics & Automation
22.35.1 Define the observable outcome for Robotics & Automation::mechanics; it must be something a learner can demonstrate.
22.35.1 Define the prerequisite set for Robotics & Automation::mechanics; empty is allowed only when the skill is genuinely foundational.
22.35.1 Define at least one misconception or failure mode for Robotics & Automation::mechanics.
22.35.1 Define at least one assessment representation for Robotics & Automation::mechanics.
22.35.1 Define at least one application task for Robotics & Automation::mechanics.
22.35.1 Define at least one progression criterion for Robotics & Automation::mechanics.
22.35.1 Define what evidence counts as mastery for Robotics & Automation::mechanics.
22.35.1 Define what evidence counts as unstable mastery for Robotics & Automation::mechanics.
22.35.1 Define when remediation is required for Robotics & Automation::mechanics.
22.35.1 Define when transfer is appropriate for Robotics & Automation::mechanics.
22.35.1 Define how the learner strategy modifies instruction for Robotics & Automation::mechanics.
22.35.1 Define how a path node represents Robotics & Automation::mechanics.
22.35.1 Define the learner-readable reason when Robotics & Automation::mechanics becomes the next path target.
22.35.1 Define the evidence needed before Robotics & Automation::mechanics can unlock a dependent skill.
22.35.1 Define at least one regression test for Robotics & Automation::mechanics.
22.35.2 Define the observable outcome for Robotics & Automation::electronics; it must be something a learner can demonstrate.
22.35.2 Define the prerequisite set for Robotics & Automation::electronics; empty is allowed only when the skill is genuinely foundational.
22.35.2 Define at least one misconception or failure mode for Robotics & Automation::electronics.
22.35.2 Define at least one assessment representation for Robotics & Automation::electronics.
22.35.2 Define at least one application task for Robotics & Automation::electronics.
22.35.2 Define at least one progression criterion for Robotics & Automation::electronics.
22.35.2 Define what evidence counts as mastery for Robotics & Automation::electronics.
22.35.2 Define what evidence counts as unstable mastery for Robotics & Automation::electronics.
22.35.2 Define when remediation is required for Robotics & Automation::electronics.
22.35.2 Define when transfer is appropriate for Robotics & Automation::electronics.
22.35.2 Define how the learner strategy modifies instruction for Robotics & Automation::electronics.
22.35.2 Define how a path node represents Robotics & Automation::electronics.
22.35.2 Define the learner-readable reason when Robotics & Automation::electronics becomes the next path target.
22.35.2 Define the evidence needed before Robotics & Automation::electronics can unlock a dependent skill.
22.35.2 Define at least one regression test for Robotics & Automation::electronics.
22.35.3 Define the observable outcome for Robotics & Automation::control; it must be something a learner can demonstrate.
22.35.3 Define the prerequisite set for Robotics & Automation::control; empty is allowed only when the skill is genuinely foundational.
22.35.3 Define at least one misconception or failure mode for Robotics & Automation::control.
22.35.3 Define at least one assessment representation for Robotics & Automation::control.
22.35.3 Define at least one application task for Robotics & Automation::control.
22.35.3 Define at least one progression criterion for Robotics & Automation::control.
22.35.3 Define what evidence counts as mastery for Robotics & Automation::control.
22.35.3 Define what evidence counts as unstable mastery for Robotics & Automation::control.
22.35.3 Define when remediation is required for Robotics & Automation::control.
22.35.3 Define when transfer is appropriate for Robotics & Automation::control.
22.35.3 Define how the learner strategy modifies instruction for Robotics & Automation::control.
22.35.3 Define how a path node represents Robotics & Automation::control.
22.35.3 Define the learner-readable reason when Robotics & Automation::control becomes the next path target.
22.35.3 Define the evidence needed before Robotics & Automation::control can unlock a dependent skill.
22.35.3 Define at least one regression test for Robotics & Automation::control.
22.35.4 Define the observable outcome for Robotics & Automation::sensing; it must be something a learner can demonstrate.
22.35.4 Define the prerequisite set for Robotics & Automation::sensing; empty is allowed only when the skill is genuinely foundational.
22.35.4 Define at least one misconception or failure mode for Robotics & Automation::sensing.
22.35.4 Define at least one assessment representation for Robotics & Automation::sensing.
22.35.4 Define at least one application task for Robotics & Automation::sensing.
22.35.4 Define at least one progression criterion for Robotics & Automation::sensing.
22.35.4 Define what evidence counts as mastery for Robotics & Automation::sensing.
22.35.4 Define what evidence counts as unstable mastery for Robotics & Automation::sensing.
22.35.4 Define when remediation is required for Robotics & Automation::sensing.
22.35.4 Define when transfer is appropriate for Robotics & Automation::sensing.
22.35.4 Define how the learner strategy modifies instruction for Robotics & Automation::sensing.
22.35.4 Define how a path node represents Robotics & Automation::sensing.
22.35.4 Define the learner-readable reason when Robotics & Automation::sensing becomes the next path target.
22.35.4 Define the evidence needed before Robotics & Automation::sensing can unlock a dependent skill.
22.35.4 Define at least one regression test for Robotics & Automation::sensing.
22.35.5 Define the observable outcome for Robotics & Automation::programming; it must be something a learner can demonstrate.
22.35.5 Define the prerequisite set for Robotics & Automation::programming; empty is allowed only when the skill is genuinely foundational.
22.35.5 Define at least one misconception or failure mode for Robotics & Automation::programming.
22.35.5 Define at least one assessment representation for Robotics & Automation::programming.
22.35.5 Define at least one application task for Robotics & Automation::programming.
22.35.5 Define at least one progression criterion for Robotics & Automation::programming.
22.35.5 Define what evidence counts as mastery for Robotics & Automation::programming.
22.35.5 Define what evidence counts as unstable mastery for Robotics & Automation::programming.
22.35.5 Define when remediation is required for Robotics & Automation::programming.
22.35.5 Define when transfer is appropriate for Robotics & Automation::programming.
22.35.5 Define how the learner strategy modifies instruction for Robotics & Automation::programming.
22.35.5 Define how a path node represents Robotics & Automation::programming.
22.35.5 Define the learner-readable reason when Robotics & Automation::programming becomes the next path target.
22.35.5 Define the evidence needed before Robotics & Automation::programming can unlock a dependent skill.
22.35.5 Define at least one regression test for Robotics & Automation::programming.
22.35.6 Define the observable outcome for Robotics & Automation::robot planning; it must be something a learner can demonstrate.
22.35.6 Define the prerequisite set for Robotics & Automation::robot planning; empty is allowed only when the skill is genuinely foundational.
22.35.6 Define at least one misconception or failure mode for Robotics & Automation::robot planning.
22.35.6 Define at least one assessment representation for Robotics & Automation::robot planning.
22.35.6 Define at least one application task for Robotics & Automation::robot planning.
22.35.6 Define at least one progression criterion for Robotics & Automation::robot planning.
22.35.6 Define what evidence counts as mastery for Robotics & Automation::robot planning.
22.35.6 Define what evidence counts as unstable mastery for Robotics & Automation::robot planning.
22.35.6 Define when remediation is required for Robotics & Automation::robot planning.
22.35.6 Define when transfer is appropriate for Robotics & Automation::robot planning.
22.35.6 Define how the learner strategy modifies instruction for Robotics & Automation::robot planning.
22.35.6 Define how a path node represents Robotics & Automation::robot planning.
22.35.6 Define the learner-readable reason when Robotics & Automation::robot planning becomes the next path target.
22.35.6 Define the evidence needed before Robotics & Automation::robot planning can unlock a dependent skill.
22.35.6 Define at least one regression test for Robotics & Automation::robot planning.
# 22.36 DEEP OPERATIONAL CONTRACT — Skilled Trades & Craftsmanship
22.36.1 Define the observable outcome for Skilled Trades & Craftsmanship::materials; it must be something a learner can demonstrate.
22.36.1 Define the prerequisite set for Skilled Trades & Craftsmanship::materials; empty is allowed only when the skill is genuinely foundational.
22.36.1 Define at least one misconception or failure mode for Skilled Trades & Craftsmanship::materials.
22.36.1 Define at least one assessment representation for Skilled Trades & Craftsmanship::materials.
22.36.1 Define at least one application task for Skilled Trades & Craftsmanship::materials.
22.36.1 Define at least one progression criterion for Skilled Trades & Craftsmanship::materials.
22.36.1 Define what evidence counts as mastery for Skilled Trades & Craftsmanship::materials.
22.36.1 Define what evidence counts as unstable mastery for Skilled Trades & Craftsmanship::materials.
22.36.1 Define when remediation is required for Skilled Trades & Craftsmanship::materials.
22.36.1 Define when transfer is appropriate for Skilled Trades & Craftsmanship::materials.
22.36.1 Define how the learner strategy modifies instruction for Skilled Trades & Craftsmanship::materials.
22.36.1 Define how a path node represents Skilled Trades & Craftsmanship::materials.
22.36.1 Define the learner-readable reason when Skilled Trades & Craftsmanship::materials becomes the next path target.
22.36.1 Define the evidence needed before Skilled Trades & Craftsmanship::materials can unlock a dependent skill.
22.36.1 Define at least one regression test for Skilled Trades & Craftsmanship::materials.
22.36.2 Define the observable outcome for Skilled Trades & Craftsmanship::tools; it must be something a learner can demonstrate.
22.36.2 Define the prerequisite set for Skilled Trades & Craftsmanship::tools; empty is allowed only when the skill is genuinely foundational.
22.36.2 Define at least one misconception or failure mode for Skilled Trades & Craftsmanship::tools.
22.36.2 Define at least one assessment representation for Skilled Trades & Craftsmanship::tools.
22.36.2 Define at least one application task for Skilled Trades & Craftsmanship::tools.
22.36.2 Define at least one progression criterion for Skilled Trades & Craftsmanship::tools.
22.36.2 Define what evidence counts as mastery for Skilled Trades & Craftsmanship::tools.
22.36.2 Define what evidence counts as unstable mastery for Skilled Trades & Craftsmanship::tools.
22.36.2 Define when remediation is required for Skilled Trades & Craftsmanship::tools.
22.36.2 Define when transfer is appropriate for Skilled Trades & Craftsmanship::tools.
22.36.2 Define how the learner strategy modifies instruction for Skilled Trades & Craftsmanship::tools.
22.36.2 Define how a path node represents Skilled Trades & Craftsmanship::tools.
22.36.2 Define the learner-readable reason when Skilled Trades & Craftsmanship::tools becomes the next path target.
22.36.2 Define the evidence needed before Skilled Trades & Craftsmanship::tools can unlock a dependent skill.
22.36.2 Define at least one regression test for Skilled Trades & Craftsmanship::tools.
22.36.3 Define the observable outcome for Skilled Trades & Craftsmanship::measurement; it must be something a learner can demonstrate.
22.36.3 Define the prerequisite set for Skilled Trades & Craftsmanship::measurement; empty is allowed only when the skill is genuinely foundational.
22.36.3 Define at least one misconception or failure mode for Skilled Trades & Craftsmanship::measurement.
22.36.3 Define at least one assessment representation for Skilled Trades & Craftsmanship::measurement.
22.36.3 Define at least one application task for Skilled Trades & Craftsmanship::measurement.
22.36.3 Define at least one progression criterion for Skilled Trades & Craftsmanship::measurement.
22.36.3 Define what evidence counts as mastery for Skilled Trades & Craftsmanship::measurement.
22.36.3 Define what evidence counts as unstable mastery for Skilled Trades & Craftsmanship::measurement.
22.36.3 Define when remediation is required for Skilled Trades & Craftsmanship::measurement.
22.36.3 Define when transfer is appropriate for Skilled Trades & Craftsmanship::measurement.
22.36.3 Define how the learner strategy modifies instruction for Skilled Trades & Craftsmanship::measurement.
22.36.3 Define how a path node represents Skilled Trades & Craftsmanship::measurement.
22.36.3 Define the learner-readable reason when Skilled Trades & Craftsmanship::measurement becomes the next path target.
22.36.3 Define the evidence needed before Skilled Trades & Craftsmanship::measurement can unlock a dependent skill.
22.36.3 Define at least one regression test for Skilled Trades & Craftsmanship::measurement.
22.36.4 Define the observable outcome for Skilled Trades & Craftsmanship::process sequencing; it must be something a learner can demonstrate.
22.36.4 Define the prerequisite set for Skilled Trades & Craftsmanship::process sequencing; empty is allowed only when the skill is genuinely foundational.
22.36.4 Define at least one misconception or failure mode for Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define at least one assessment representation for Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define at least one application task for Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define at least one progression criterion for Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define what evidence counts as mastery for Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define what evidence counts as unstable mastery for Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define when remediation is required for Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define when transfer is appropriate for Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define how the learner strategy modifies instruction for Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define how a path node represents Skilled Trades & Craftsmanship::process sequencing.
22.36.4 Define the learner-readable reason when Skilled Trades & Craftsmanship::process sequencing becomes the next path target.
22.36.4 Define the evidence needed before Skilled Trades & Craftsmanship::process sequencing can unlock a dependent skill.
22.36.4 Define at least one regression test for Skilled Trades & Craftsmanship::process sequencing.
22.36.5 Define the observable outcome for Skilled Trades & Craftsmanship::safety; it must be something a learner can demonstrate.
22.36.5 Define the prerequisite set for Skilled Trades & Craftsmanship::safety; empty is allowed only when the skill is genuinely foundational.
22.36.5 Define at least one misconception or failure mode for Skilled Trades & Craftsmanship::safety.
22.36.5 Define at least one assessment representation for Skilled Trades & Craftsmanship::safety.
22.36.5 Define at least one application task for Skilled Trades & Craftsmanship::safety.
22.36.5 Define at least one progression criterion for Skilled Trades & Craftsmanship::safety.
22.36.5 Define what evidence counts as mastery for Skilled Trades & Craftsmanship::safety.
22.36.5 Define what evidence counts as unstable mastery for Skilled Trades & Craftsmanship::safety.
22.36.5 Define when remediation is required for Skilled Trades & Craftsmanship::safety.
22.36.5 Define when transfer is appropriate for Skilled Trades & Craftsmanship::safety.
22.36.5 Define how the learner strategy modifies instruction for Skilled Trades & Craftsmanship::safety.
22.36.5 Define how a path node represents Skilled Trades & Craftsmanship::safety.
22.36.5 Define the learner-readable reason when Skilled Trades & Craftsmanship::safety becomes the next path target.
22.36.5 Define the evidence needed before Skilled Trades & Craftsmanship::safety can unlock a dependent skill.
22.36.5 Define at least one regression test for Skilled Trades & Craftsmanship::safety.
22.36.6 Define the observable outcome for Skilled Trades & Craftsmanship::quality; it must be something a learner can demonstrate.
22.36.6 Define the prerequisite set for Skilled Trades & Craftsmanship::quality; empty is allowed only when the skill is genuinely foundational.
22.36.6 Define at least one misconception or failure mode for Skilled Trades & Craftsmanship::quality.
22.36.6 Define at least one assessment representation for Skilled Trades & Craftsmanship::quality.
22.36.6 Define at least one application task for Skilled Trades & Craftsmanship::quality.
22.36.6 Define at least one progression criterion for Skilled Trades & Craftsmanship::quality.
22.36.6 Define what evidence counts as mastery for Skilled Trades & Craftsmanship::quality.
22.36.6 Define what evidence counts as unstable mastery for Skilled Trades & Craftsmanship::quality.
22.36.6 Define when remediation is required for Skilled Trades & Craftsmanship::quality.
22.36.6 Define when transfer is appropriate for Skilled Trades & Craftsmanship::quality.
22.36.6 Define how the learner strategy modifies instruction for Skilled Trades & Craftsmanship::quality.
22.36.6 Define how a path node represents Skilled Trades & Craftsmanship::quality.
22.36.6 Define the learner-readable reason when Skilled Trades & Craftsmanship::quality becomes the next path target.
22.36.6 Define the evidence needed before Skilled Trades & Craftsmanship::quality can unlock a dependent skill.
22.36.6 Define at least one regression test for Skilled Trades & Craftsmanship::quality.
# 22.37 DEEP OPERATIONAL CONTRACT — Sociology
22.37.1 Define the observable outcome for Sociology::social structure; it must be something a learner can demonstrate.
22.37.1 Define the prerequisite set for Sociology::social structure; empty is allowed only when the skill is genuinely foundational.
22.37.1 Define at least one misconception or failure mode for Sociology::social structure.
22.37.1 Define at least one assessment representation for Sociology::social structure.
22.37.1 Define at least one application task for Sociology::social structure.
22.37.1 Define at least one progression criterion for Sociology::social structure.
22.37.1 Define what evidence counts as mastery for Sociology::social structure.
22.37.1 Define what evidence counts as unstable mastery for Sociology::social structure.
22.37.1 Define when remediation is required for Sociology::social structure.
22.37.1 Define when transfer is appropriate for Sociology::social structure.
22.37.1 Define how the learner strategy modifies instruction for Sociology::social structure.
22.37.1 Define how a path node represents Sociology::social structure.
22.37.1 Define the learner-readable reason when Sociology::social structure becomes the next path target.
22.37.1 Define the evidence needed before Sociology::social structure can unlock a dependent skill.
22.37.1 Define at least one regression test for Sociology::social structure.
22.37.2 Define the observable outcome for Sociology::institutions; it must be something a learner can demonstrate.
22.37.2 Define the prerequisite set for Sociology::institutions; empty is allowed only when the skill is genuinely foundational.
22.37.2 Define at least one misconception or failure mode for Sociology::institutions.
22.37.2 Define at least one assessment representation for Sociology::institutions.
22.37.2 Define at least one application task for Sociology::institutions.
22.37.2 Define at least one progression criterion for Sociology::institutions.
22.37.2 Define what evidence counts as mastery for Sociology::institutions.
22.37.2 Define what evidence counts as unstable mastery for Sociology::institutions.
22.37.2 Define when remediation is required for Sociology::institutions.
22.37.2 Define when transfer is appropriate for Sociology::institutions.
22.37.2 Define how the learner strategy modifies instruction for Sociology::institutions.
22.37.2 Define how a path node represents Sociology::institutions.
22.37.2 Define the learner-readable reason when Sociology::institutions becomes the next path target.
22.37.2 Define the evidence needed before Sociology::institutions can unlock a dependent skill.
22.37.2 Define at least one regression test for Sociology::institutions.
22.37.3 Define the observable outcome for Sociology::culture; it must be something a learner can demonstrate.
22.37.3 Define the prerequisite set for Sociology::culture; empty is allowed only when the skill is genuinely foundational.
22.37.3 Define at least one misconception or failure mode for Sociology::culture.
22.37.3 Define at least one assessment representation for Sociology::culture.
22.37.3 Define at least one application task for Sociology::culture.
22.37.3 Define at least one progression criterion for Sociology::culture.
22.37.3 Define what evidence counts as mastery for Sociology::culture.
22.37.3 Define what evidence counts as unstable mastery for Sociology::culture.
22.37.3 Define when remediation is required for Sociology::culture.
22.37.3 Define when transfer is appropriate for Sociology::culture.
22.37.3 Define how the learner strategy modifies instruction for Sociology::culture.
22.37.3 Define how a path node represents Sociology::culture.
22.37.3 Define the learner-readable reason when Sociology::culture becomes the next path target.
22.37.3 Define the evidence needed before Sociology::culture can unlock a dependent skill.
22.37.3 Define at least one regression test for Sociology::culture.
22.37.4 Define the observable outcome for Sociology::inequality; it must be something a learner can demonstrate.
22.37.4 Define the prerequisite set for Sociology::inequality; empty is allowed only when the skill is genuinely foundational.
22.37.4 Define at least one misconception or failure mode for Sociology::inequality.
22.37.4 Define at least one assessment representation for Sociology::inequality.
22.37.4 Define at least one application task for Sociology::inequality.
22.37.4 Define at least one progression criterion for Sociology::inequality.
22.37.4 Define what evidence counts as mastery for Sociology::inequality.
22.37.4 Define what evidence counts as unstable mastery for Sociology::inequality.
22.37.4 Define when remediation is required for Sociology::inequality.
22.37.4 Define when transfer is appropriate for Sociology::inequality.
22.37.4 Define how the learner strategy modifies instruction for Sociology::inequality.
22.37.4 Define how a path node represents Sociology::inequality.
22.37.4 Define the learner-readable reason when Sociology::inequality becomes the next path target.
22.37.4 Define the evidence needed before Sociology::inequality can unlock a dependent skill.
22.37.4 Define at least one regression test for Sociology::inequality.
22.37.5 Define the observable outcome for Sociology::research methods; it must be something a learner can demonstrate.
22.37.5 Define the prerequisite set for Sociology::research methods; empty is allowed only when the skill is genuinely foundational.
22.37.5 Define at least one misconception or failure mode for Sociology::research methods.
22.37.5 Define at least one assessment representation for Sociology::research methods.
22.37.5 Define at least one application task for Sociology::research methods.
22.37.5 Define at least one progression criterion for Sociology::research methods.
22.37.5 Define what evidence counts as mastery for Sociology::research methods.
22.37.5 Define what evidence counts as unstable mastery for Sociology::research methods.
22.37.5 Define when remediation is required for Sociology::research methods.
22.37.5 Define when transfer is appropriate for Sociology::research methods.
22.37.5 Define how the learner strategy modifies instruction for Sociology::research methods.
22.37.5 Define how a path node represents Sociology::research methods.
22.37.5 Define the learner-readable reason when Sociology::research methods becomes the next path target.
22.37.5 Define the evidence needed before Sociology::research methods can unlock a dependent skill.
22.37.5 Define at least one regression test for Sociology::research methods.
22.37.6 Define the observable outcome for Sociology::social interaction; it must be something a learner can demonstrate.
22.37.6 Define the prerequisite set for Sociology::social interaction; empty is allowed only when the skill is genuinely foundational.
22.37.6 Define at least one misconception or failure mode for Sociology::social interaction.
22.37.6 Define at least one assessment representation for Sociology::social interaction.
22.37.6 Define at least one application task for Sociology::social interaction.
22.37.6 Define at least one progression criterion for Sociology::social interaction.
22.37.6 Define what evidence counts as mastery for Sociology::social interaction.
22.37.6 Define what evidence counts as unstable mastery for Sociology::social interaction.
22.37.6 Define when remediation is required for Sociology::social interaction.
22.37.6 Define when transfer is appropriate for Sociology::social interaction.
22.37.6 Define how the learner strategy modifies instruction for Sociology::social interaction.
22.37.6 Define how a path node represents Sociology::social interaction.
22.37.6 Define the learner-readable reason when Sociology::social interaction becomes the next path target.
22.37.6 Define the evidence needed before Sociology::social interaction can unlock a dependent skill.
22.37.6 Define at least one regression test for Sociology::social interaction.
# 22.38 DEEP OPERATIONAL CONTRACT — Software Engineering
22.38.1 Define the observable outcome for Software Engineering::requirements; it must be something a learner can demonstrate.
22.38.1 Define the prerequisite set for Software Engineering::requirements; empty is allowed only when the skill is genuinely foundational.
22.38.1 Define at least one misconception or failure mode for Software Engineering::requirements.
22.38.1 Define at least one assessment representation for Software Engineering::requirements.
22.38.1 Define at least one application task for Software Engineering::requirements.
22.38.1 Define at least one progression criterion for Software Engineering::requirements.
22.38.1 Define what evidence counts as mastery for Software Engineering::requirements.
22.38.1 Define what evidence counts as unstable mastery for Software Engineering::requirements.
22.38.1 Define when remediation is required for Software Engineering::requirements.
22.38.1 Define when transfer is appropriate for Software Engineering::requirements.
22.38.1 Define how the learner strategy modifies instruction for Software Engineering::requirements.
22.38.1 Define how a path node represents Software Engineering::requirements.
22.38.1 Define the learner-readable reason when Software Engineering::requirements becomes the next path target.
22.38.1 Define the evidence needed before Software Engineering::requirements can unlock a dependent skill.
22.38.1 Define at least one regression test for Software Engineering::requirements.
22.38.2 Define the observable outcome for Software Engineering::architecture; it must be something a learner can demonstrate.
22.38.2 Define the prerequisite set for Software Engineering::architecture; empty is allowed only when the skill is genuinely foundational.
22.38.2 Define at least one misconception or failure mode for Software Engineering::architecture.
22.38.2 Define at least one assessment representation for Software Engineering::architecture.
22.38.2 Define at least one application task for Software Engineering::architecture.
22.38.2 Define at least one progression criterion for Software Engineering::architecture.
22.38.2 Define what evidence counts as mastery for Software Engineering::architecture.
22.38.2 Define what evidence counts as unstable mastery for Software Engineering::architecture.
22.38.2 Define when remediation is required for Software Engineering::architecture.
22.38.2 Define when transfer is appropriate for Software Engineering::architecture.
22.38.2 Define how the learner strategy modifies instruction for Software Engineering::architecture.
22.38.2 Define how a path node represents Software Engineering::architecture.
22.38.2 Define the learner-readable reason when Software Engineering::architecture becomes the next path target.
22.38.2 Define the evidence needed before Software Engineering::architecture can unlock a dependent skill.
22.38.2 Define at least one regression test for Software Engineering::architecture.
22.38.3 Define the observable outcome for Software Engineering::design; it must be something a learner can demonstrate.
22.38.3 Define the prerequisite set for Software Engineering::design; empty is allowed only when the skill is genuinely foundational.
22.38.3 Define at least one misconception or failure mode for Software Engineering::design.
22.38.3 Define at least one assessment representation for Software Engineering::design.
22.38.3 Define at least one application task for Software Engineering::design.
22.38.3 Define at least one progression criterion for Software Engineering::design.
22.38.3 Define what evidence counts as mastery for Software Engineering::design.
22.38.3 Define what evidence counts as unstable mastery for Software Engineering::design.
22.38.3 Define when remediation is required for Software Engineering::design.
22.38.3 Define when transfer is appropriate for Software Engineering::design.
22.38.3 Define how the learner strategy modifies instruction for Software Engineering::design.
22.38.3 Define how a path node represents Software Engineering::design.
22.38.3 Define the learner-readable reason when Software Engineering::design becomes the next path target.
22.38.3 Define the evidence needed before Software Engineering::design can unlock a dependent skill.
22.38.3 Define at least one regression test for Software Engineering::design.
22.38.4 Define the observable outcome for Software Engineering::testing; it must be something a learner can demonstrate.
22.38.4 Define the prerequisite set for Software Engineering::testing; empty is allowed only when the skill is genuinely foundational.
22.38.4 Define at least one misconception or failure mode for Software Engineering::testing.
22.38.4 Define at least one assessment representation for Software Engineering::testing.
22.38.4 Define at least one application task for Software Engineering::testing.
22.38.4 Define at least one progression criterion for Software Engineering::testing.
22.38.4 Define what evidence counts as mastery for Software Engineering::testing.
22.38.4 Define what evidence counts as unstable mastery for Software Engineering::testing.
22.38.4 Define when remediation is required for Software Engineering::testing.
22.38.4 Define when transfer is appropriate for Software Engineering::testing.
22.38.4 Define how the learner strategy modifies instruction for Software Engineering::testing.
22.38.4 Define how a path node represents Software Engineering::testing.
22.38.4 Define the learner-readable reason when Software Engineering::testing becomes the next path target.
22.38.4 Define the evidence needed before Software Engineering::testing can unlock a dependent skill.
22.38.4 Define at least one regression test for Software Engineering::testing.
22.38.5 Define the observable outcome for Software Engineering::debugging; it must be something a learner can demonstrate.
22.38.5 Define the prerequisite set for Software Engineering::debugging; empty is allowed only when the skill is genuinely foundational.
22.38.5 Define at least one misconception or failure mode for Software Engineering::debugging.
22.38.5 Define at least one assessment representation for Software Engineering::debugging.
22.38.5 Define at least one application task for Software Engineering::debugging.
22.38.5 Define at least one progression criterion for Software Engineering::debugging.
22.38.5 Define what evidence counts as mastery for Software Engineering::debugging.
22.38.5 Define what evidence counts as unstable mastery for Software Engineering::debugging.
22.38.5 Define when remediation is required for Software Engineering::debugging.
22.38.5 Define when transfer is appropriate for Software Engineering::debugging.
22.38.5 Define how the learner strategy modifies instruction for Software Engineering::debugging.
22.38.5 Define how a path node represents Software Engineering::debugging.
22.38.5 Define the learner-readable reason when Software Engineering::debugging becomes the next path target.
22.38.5 Define the evidence needed before Software Engineering::debugging can unlock a dependent skill.
22.38.5 Define at least one regression test for Software Engineering::debugging.
22.38.6 Define the observable outcome for Software Engineering::maintenance; it must be something a learner can demonstrate.
22.38.6 Define the prerequisite set for Software Engineering::maintenance; empty is allowed only when the skill is genuinely foundational.
22.38.6 Define at least one misconception or failure mode for Software Engineering::maintenance.
22.38.6 Define at least one assessment representation for Software Engineering::maintenance.
22.38.6 Define at least one application task for Software Engineering::maintenance.
22.38.6 Define at least one progression criterion for Software Engineering::maintenance.
22.38.6 Define what evidence counts as mastery for Software Engineering::maintenance.
22.38.6 Define what evidence counts as unstable mastery for Software Engineering::maintenance.
22.38.6 Define when remediation is required for Software Engineering::maintenance.
22.38.6 Define when transfer is appropriate for Software Engineering::maintenance.
22.38.6 Define how the learner strategy modifies instruction for Software Engineering::maintenance.
22.38.6 Define how a path node represents Software Engineering::maintenance.
22.38.6 Define the learner-readable reason when Software Engineering::maintenance becomes the next path target.
22.38.6 Define the evidence needed before Software Engineering::maintenance can unlock a dependent skill.
22.38.6 Define at least one regression test for Software Engineering::maintenance.
# 22.39 DEEP OPERATIONAL CONTRACT — Sports Science & Physical Performance
22.39.1 Define the observable outcome for Sports Science & Physical Performance::biomechanics; it must be something a learner can demonstrate.
22.39.1 Define the prerequisite set for Sports Science & Physical Performance::biomechanics; empty is allowed only when the skill is genuinely foundational.
22.39.1 Define at least one misconception or failure mode for Sports Science & Physical Performance::biomechanics.
22.39.1 Define at least one assessment representation for Sports Science & Physical Performance::biomechanics.
22.39.1 Define at least one application task for Sports Science & Physical Performance::biomechanics.
22.39.1 Define at least one progression criterion for Sports Science & Physical Performance::biomechanics.
22.39.1 Define what evidence counts as mastery for Sports Science & Physical Performance::biomechanics.
22.39.1 Define what evidence counts as unstable mastery for Sports Science & Physical Performance::biomechanics.
22.39.1 Define when remediation is required for Sports Science & Physical Performance::biomechanics.
22.39.1 Define when transfer is appropriate for Sports Science & Physical Performance::biomechanics.
22.39.1 Define how the learner strategy modifies instruction for Sports Science & Physical Performance::biomechanics.
22.39.1 Define how a path node represents Sports Science & Physical Performance::biomechanics.
22.39.1 Define the learner-readable reason when Sports Science & Physical Performance::biomechanics becomes the next path target.
22.39.1 Define the evidence needed before Sports Science & Physical Performance::biomechanics can unlock a dependent skill.
22.39.1 Define at least one regression test for Sports Science & Physical Performance::biomechanics.
22.39.2 Define the observable outcome for Sports Science & Physical Performance::physiology; it must be something a learner can demonstrate.
22.39.2 Define the prerequisite set for Sports Science & Physical Performance::physiology; empty is allowed only when the skill is genuinely foundational.
22.39.2 Define at least one misconception or failure mode for Sports Science & Physical Performance::physiology.
22.39.2 Define at least one assessment representation for Sports Science & Physical Performance::physiology.
22.39.2 Define at least one application task for Sports Science & Physical Performance::physiology.
22.39.2 Define at least one progression criterion for Sports Science & Physical Performance::physiology.
22.39.2 Define what evidence counts as mastery for Sports Science & Physical Performance::physiology.
22.39.2 Define what evidence counts as unstable mastery for Sports Science & Physical Performance::physiology.
22.39.2 Define when remediation is required for Sports Science & Physical Performance::physiology.
22.39.2 Define when transfer is appropriate for Sports Science & Physical Performance::physiology.
22.39.2 Define how the learner strategy modifies instruction for Sports Science & Physical Performance::physiology.
22.39.2 Define how a path node represents Sports Science & Physical Performance::physiology.
22.39.2 Define the learner-readable reason when Sports Science & Physical Performance::physiology becomes the next path target.
22.39.2 Define the evidence needed before Sports Science & Physical Performance::physiology can unlock a dependent skill.
22.39.2 Define at least one regression test for Sports Science & Physical Performance::physiology.
22.39.3 Define the observable outcome for Sports Science & Physical Performance::training; it must be something a learner can demonstrate.
22.39.3 Define the prerequisite set for Sports Science & Physical Performance::training; empty is allowed only when the skill is genuinely foundational.
22.39.3 Define at least one misconception or failure mode for Sports Science & Physical Performance::training.
22.39.3 Define at least one assessment representation for Sports Science & Physical Performance::training.
22.39.3 Define at least one application task for Sports Science & Physical Performance::training.
22.39.3 Define at least one progression criterion for Sports Science & Physical Performance::training.
22.39.3 Define what evidence counts as mastery for Sports Science & Physical Performance::training.
22.39.3 Define what evidence counts as unstable mastery for Sports Science & Physical Performance::training.
22.39.3 Define when remediation is required for Sports Science & Physical Performance::training.
22.39.3 Define when transfer is appropriate for Sports Science & Physical Performance::training.
22.39.3 Define how the learner strategy modifies instruction for Sports Science & Physical Performance::training.
22.39.3 Define how a path node represents Sports Science & Physical Performance::training.
22.39.3 Define the learner-readable reason when Sports Science & Physical Performance::training becomes the next path target.
22.39.3 Define the evidence needed before Sports Science & Physical Performance::training can unlock a dependent skill.
22.39.3 Define at least one regression test for Sports Science & Physical Performance::training.
22.39.4 Define the observable outcome for Sports Science & Physical Performance::recovery; it must be something a learner can demonstrate.
22.39.4 Define the prerequisite set for Sports Science & Physical Performance::recovery; empty is allowed only when the skill is genuinely foundational.
22.39.4 Define at least one misconception or failure mode for Sports Science & Physical Performance::recovery.
22.39.4 Define at least one assessment representation for Sports Science & Physical Performance::recovery.
22.39.4 Define at least one application task for Sports Science & Physical Performance::recovery.
22.39.4 Define at least one progression criterion for Sports Science & Physical Performance::recovery.
22.39.4 Define what evidence counts as mastery for Sports Science & Physical Performance::recovery.
22.39.4 Define what evidence counts as unstable mastery for Sports Science & Physical Performance::recovery.
22.39.4 Define when remediation is required for Sports Science & Physical Performance::recovery.
22.39.4 Define when transfer is appropriate for Sports Science & Physical Performance::recovery.
22.39.4 Define how the learner strategy modifies instruction for Sports Science & Physical Performance::recovery.
22.39.4 Define how a path node represents Sports Science & Physical Performance::recovery.
22.39.4 Define the learner-readable reason when Sports Science & Physical Performance::recovery becomes the next path target.
22.39.4 Define the evidence needed before Sports Science & Physical Performance::recovery can unlock a dependent skill.
22.39.4 Define at least one regression test for Sports Science & Physical Performance::recovery.
22.39.5 Define the observable outcome for Sports Science & Physical Performance::nutrition; it must be something a learner can demonstrate.
22.39.5 Define the prerequisite set for Sports Science & Physical Performance::nutrition; empty is allowed only when the skill is genuinely foundational.
22.39.5 Define at least one misconception or failure mode for Sports Science & Physical Performance::nutrition.
22.39.5 Define at least one assessment representation for Sports Science & Physical Performance::nutrition.
22.39.5 Define at least one application task for Sports Science & Physical Performance::nutrition.
22.39.5 Define at least one progression criterion for Sports Science & Physical Performance::nutrition.
22.39.5 Define what evidence counts as mastery for Sports Science & Physical Performance::nutrition.
22.39.5 Define what evidence counts as unstable mastery for Sports Science & Physical Performance::nutrition.
22.39.5 Define when remediation is required for Sports Science & Physical Performance::nutrition.
22.39.5 Define when transfer is appropriate for Sports Science & Physical Performance::nutrition.
22.39.5 Define how the learner strategy modifies instruction for Sports Science & Physical Performance::nutrition.
22.39.5 Define how a path node represents Sports Science & Physical Performance::nutrition.
22.39.5 Define the learner-readable reason when Sports Science & Physical Performance::nutrition becomes the next path target.
22.39.5 Define the evidence needed before Sports Science & Physical Performance::nutrition can unlock a dependent skill.
22.39.5 Define at least one regression test for Sports Science & Physical Performance::nutrition.
22.39.6 Define the observable outcome for Sports Science & Physical Performance::performance analysis; it must be something a learner can demonstrate.
22.39.6 Define the prerequisite set for Sports Science & Physical Performance::performance analysis; empty is allowed only when the skill is genuinely foundational.
22.39.6 Define at least one misconception or failure mode for Sports Science & Physical Performance::performance analysis.
22.39.6 Define at least one assessment representation for Sports Science & Physical Performance::performance analysis.
22.39.6 Define at least one application task for Sports Science & Physical Performance::performance analysis.
22.39.6 Define at least one progression criterion for Sports Science & Physical Performance::performance analysis.
22.39.6 Define what evidence counts as mastery for Sports Science & Physical Performance::performance analysis.
22.39.6 Define what evidence counts as unstable mastery for Sports Science & Physical Performance::performance analysis.
22.39.6 Define when remediation is required for Sports Science & Physical Performance::performance analysis.
22.39.6 Define when transfer is appropriate for Sports Science & Physical Performance::performance analysis.
22.39.6 Define how the learner strategy modifies instruction for Sports Science & Physical Performance::performance analysis.
22.39.6 Define how a path node represents Sports Science & Physical Performance::performance analysis.
22.39.6 Define the learner-readable reason when Sports Science & Physical Performance::performance analysis becomes the next path target.
22.39.6 Define the evidence needed before Sports Science & Physical Performance::performance analysis can unlock a dependent skill.
22.39.6 Define at least one regression test for Sports Science & Physical Performance::performance analysis.
# 22.40 DEEP OPERATIONAL CONTRACT — Visual Arts & Design
22.40.1 Define the observable outcome for Visual Arts & Design::composition; it must be something a learner can demonstrate.
22.40.1 Define the prerequisite set for Visual Arts & Design::composition; empty is allowed only when the skill is genuinely foundational.
22.40.1 Define at least one misconception or failure mode for Visual Arts & Design::composition.
22.40.1 Define at least one assessment representation for Visual Arts & Design::composition.
22.40.1 Define at least one application task for Visual Arts & Design::composition.
22.40.1 Define at least one progression criterion for Visual Arts & Design::composition.
22.40.1 Define what evidence counts as mastery for Visual Arts & Design::composition.
22.40.1 Define what evidence counts as unstable mastery for Visual Arts & Design::composition.
22.40.1 Define when remediation is required for Visual Arts & Design::composition.
22.40.1 Define when transfer is appropriate for Visual Arts & Design::composition.
22.40.1 Define how the learner strategy modifies instruction for Visual Arts & Design::composition.
22.40.1 Define how a path node represents Visual Arts & Design::composition.
22.40.1 Define the learner-readable reason when Visual Arts & Design::composition becomes the next path target.
22.40.1 Define the evidence needed before Visual Arts & Design::composition can unlock a dependent skill.
22.40.1 Define at least one regression test for Visual Arts & Design::composition.
22.40.2 Define the observable outcome for Visual Arts & Design::color; it must be something a learner can demonstrate.
22.40.2 Define the prerequisite set for Visual Arts & Design::color; empty is allowed only when the skill is genuinely foundational.
22.40.2 Define at least one misconception or failure mode for Visual Arts & Design::color.
22.40.2 Define at least one assessment representation for Visual Arts & Design::color.
22.40.2 Define at least one application task for Visual Arts & Design::color.
22.40.2 Define at least one progression criterion for Visual Arts & Design::color.
22.40.2 Define what evidence counts as mastery for Visual Arts & Design::color.
22.40.2 Define what evidence counts as unstable mastery for Visual Arts & Design::color.
22.40.2 Define when remediation is required for Visual Arts & Design::color.
22.40.2 Define when transfer is appropriate for Visual Arts & Design::color.
22.40.2 Define how the learner strategy modifies instruction for Visual Arts & Design::color.
22.40.2 Define how a path node represents Visual Arts & Design::color.
22.40.2 Define the learner-readable reason when Visual Arts & Design::color becomes the next path target.
22.40.2 Define the evidence needed before Visual Arts & Design::color can unlock a dependent skill.
22.40.2 Define at least one regression test for Visual Arts & Design::color.
22.40.3 Define the observable outcome for Visual Arts & Design::form; it must be something a learner can demonstrate.
22.40.3 Define the prerequisite set for Visual Arts & Design::form; empty is allowed only when the skill is genuinely foundational.
22.40.3 Define at least one misconception or failure mode for Visual Arts & Design::form.
22.40.3 Define at least one assessment representation for Visual Arts & Design::form.
22.40.3 Define at least one application task for Visual Arts & Design::form.
22.40.3 Define at least one progression criterion for Visual Arts & Design::form.
22.40.3 Define what evidence counts as mastery for Visual Arts & Design::form.
22.40.3 Define what evidence counts as unstable mastery for Visual Arts & Design::form.
22.40.3 Define when remediation is required for Visual Arts & Design::form.
22.40.3 Define when transfer is appropriate for Visual Arts & Design::form.
22.40.3 Define how the learner strategy modifies instruction for Visual Arts & Design::form.
22.40.3 Define how a path node represents Visual Arts & Design::form.
22.40.3 Define the learner-readable reason when Visual Arts & Design::form becomes the next path target.
22.40.3 Define the evidence needed before Visual Arts & Design::form can unlock a dependent skill.
22.40.3 Define at least one regression test for Visual Arts & Design::form.
22.40.4 Define the observable outcome for Visual Arts & Design::visual hierarchy; it must be something a learner can demonstrate.
22.40.4 Define the prerequisite set for Visual Arts & Design::visual hierarchy; empty is allowed only when the skill is genuinely foundational.
22.40.4 Define at least one misconception or failure mode for Visual Arts & Design::visual hierarchy.
22.40.4 Define at least one assessment representation for Visual Arts & Design::visual hierarchy.
22.40.4 Define at least one application task for Visual Arts & Design::visual hierarchy.
22.40.4 Define at least one progression criterion for Visual Arts & Design::visual hierarchy.
22.40.4 Define what evidence counts as mastery for Visual Arts & Design::visual hierarchy.
22.40.4 Define what evidence counts as unstable mastery for Visual Arts & Design::visual hierarchy.
22.40.4 Define when remediation is required for Visual Arts & Design::visual hierarchy.
22.40.4 Define when transfer is appropriate for Visual Arts & Design::visual hierarchy.
22.40.4 Define how the learner strategy modifies instruction for Visual Arts & Design::visual hierarchy.
22.40.4 Define how a path node represents Visual Arts & Design::visual hierarchy.
22.40.4 Define the learner-readable reason when Visual Arts & Design::visual hierarchy becomes the next path target.
22.40.4 Define the evidence needed before Visual Arts & Design::visual hierarchy can unlock a dependent skill.
22.40.4 Define at least one regression test for Visual Arts & Design::visual hierarchy.
22.40.5 Define the observable outcome for Visual Arts & Design::design process; it must be something a learner can demonstrate.
22.40.5 Define the prerequisite set for Visual Arts & Design::design process; empty is allowed only when the skill is genuinely foundational.
22.40.5 Define at least one misconception or failure mode for Visual Arts & Design::design process.
22.40.5 Define at least one assessment representation for Visual Arts & Design::design process.
22.40.5 Define at least one application task for Visual Arts & Design::design process.
22.40.5 Define at least one progression criterion for Visual Arts & Design::design process.
22.40.5 Define what evidence counts as mastery for Visual Arts & Design::design process.
22.40.5 Define what evidence counts as unstable mastery for Visual Arts & Design::design process.
22.40.5 Define when remediation is required for Visual Arts & Design::design process.
22.40.5 Define when transfer is appropriate for Visual Arts & Design::design process.
22.40.5 Define how the learner strategy modifies instruction for Visual Arts & Design::design process.
22.40.5 Define how a path node represents Visual Arts & Design::design process.
22.40.5 Define the learner-readable reason when Visual Arts & Design::design process becomes the next path target.
22.40.5 Define the evidence needed before Visual Arts & Design::design process can unlock a dependent skill.
22.40.5 Define at least one regression test for Visual Arts & Design::design process.
22.40.6 Define the observable outcome for Visual Arts & Design::critique; it must be something a learner can demonstrate.
22.40.6 Define the prerequisite set for Visual Arts & Design::critique; empty is allowed only when the skill is genuinely foundational.
22.40.6 Define at least one misconception or failure mode for Visual Arts & Design::critique.
22.40.6 Define at least one assessment representation for Visual Arts & Design::critique.
22.40.6 Define at least one application task for Visual Arts & Design::critique.
22.40.6 Define at least one progression criterion for Visual Arts & Design::critique.
22.40.6 Define what evidence counts as mastery for Visual Arts & Design::critique.
22.40.6 Define what evidence counts as unstable mastery for Visual Arts & Design::critique.
22.40.6 Define when remediation is required for Visual Arts & Design::critique.
22.40.6 Define when transfer is appropriate for Visual Arts & Design::critique.
22.40.6 Define how the learner strategy modifies instruction for Visual Arts & Design::critique.
22.40.6 Define how a path node represents Visual Arts & Design::critique.
22.40.6 Define the learner-readable reason when Visual Arts & Design::critique becomes the next path target.
22.40.6 Define the evidence needed before Visual Arts & Design::critique can unlock a dependent skill.
22.40.6 Define at least one regression test for Visual Arts & Design::critique.
# 23. SYSTEM INVARIANTS
23.1 INVARIANT: Same inputs and same configuration produce the same diagnostic score.
23.2 INVARIANT: Same evidence produces the same profile classification.
23.3 INVARIANT: Same learner state produces the same strategy parameters.
23.4 INVARIANT: Same learner state and graph produce the same path ordering.
23.5 INVARIANT: Historical diagnostic responses do not mutate when later learning occurs.
23.6 INVARIANT: Later learning may update current mastery but does not rewrite original answers.
23.7 INVARIANT: Stage remains governed by assessment policy.
23.8 INVARIANT: Level may evolve under the configured mastery rule.
23.9 INVARIANT: Question answer keys remain server-side.
23.10 INVARIANT: First answer remains authoritative.
23.11 INVARIANT: Every personalized decision has an evidence or configuration reason.
23.12 INVARIANT: Insufficient evidence is a valid result.
23.13 INVARIANT: Unimplemented domain coverage is never represented as successful diagnostic coverage.
23.14 INVARIANT: LLM output cannot silently mutate authoritative R1 state.
23.15 INVARIANT: Database constraints enforce the uniqueness assumptions used by application code.
