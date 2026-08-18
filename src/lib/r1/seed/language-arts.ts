import { q, sk, st, impossible, type R1SeedDomain } from './types.ts';

const phiSkills = [
  sk('phi-logic', 'Logic & Argumentation', 'Validity, soundness and argument structure.', 1, 1),
  sk('phi-epistemology', 'Epistemology', 'Knowledge, belief, evidence and justification.', 1, 2),
  sk('phi-metaphysics', 'Metaphysics', 'Reality, identity, free will and time.', 2, 1),
  sk('phi-ethics', 'Ethics', 'Moral theories and ethical reasoning.', 2, 2),
  sk('phi-political-philosophy', 'Political Philosophy', 'Justice, rights, authority and the state.', 3, 1),
  sk('phi-history-philosophy', 'History of Philosophy', 'Key thinkers and traditions.', 3, 2),
  sk('phi-aesthetics', 'Aesthetics', 'Beauty, art and taste.', 4, 1),
  sk('phi-applied-philosophy', 'Applied Philosophy', 'Philosophy of mind, science and everyday dilemmas.', 4, 2),
];

const phiQuestions = [
  // ���� Logic & Argumentation ����������������������������������������������������������������������������������������������������
  q('phi-logic', 1, 'An argument is:', ['A set of claims where premises support a conclusion', 'A disagreement', 'A question', 'An insult'], 0, 'Arguments give reasons.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-logic', 2, 'A valid argument guarantees:', ['That true premises yield a true conclusion', 'True premises', 'True conclusions always', 'Nothing'], 0, 'Validity preserves truth.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-logic', 3, 'A sound argument is:', ['Valid with true premises', 'Persuasive', 'Long', 'Popular'], 0, 'Soundness = validity + truth.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-logic', 4, '"All swans are white; this is a swan; so it is white." If a black swan exists, the argument has:', ['A false premise', 'Invalid logic', 'No conclusion', 'No premises'], 0, 'A false premise ruins soundness.', { reasoning: 1, knowledge: 1 }, 45),
  q('phi-logic', 5, 'An argument from a past experience to a general rule is:', ['Inductive', 'Deductively valid', 'Sound', 'A definition'], 0, 'Experience-based generalisation is induction.', { knowledge: 1, reasoning: 1 }, 40),
  // ���� Epistemology ����������������������������������������������������������������������������������������������������������������������
  q('phi-epistemology', 1, 'Justified true belief is a classic account of:', ['Knowledge', 'Opinion', 'Faith', 'Habit'], 0, 'JTB is the standard analysis.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-epistemology', 2, 'A belief can be true but:', ['Unjustified', 'Always justified', 'Always knowledge', 'Never wrong'], 0, 'Truth alone is not knowledge.', { knowledge: 1, reasoning: 1 }, 40),
  q('phi-epistemology', 3, 'Scepticism doubts:', ['Whether knowledge is possible', 'That people exist', 'Only mathematics', 'Nothing'], 0, 'Scepticism questions justification.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-epistemology', 4, 'A witness\'s testimony is stronger when:', ['It matches independent evidence', 'It is dramatic', 'It is repeated loudly', 'It is short'], 0, 'Corroboration boosts justification.', { reasoning: 1, knowledge: 1 }, 40),
  q('phi-epistemology', 5, 'A gambler wins after a "lucky number" and claims the number caused the win. The problem is:', ['Mistaking coincidence for cause', 'The number was wrong', 'Gambling is illegal', 'No problem'], 0, 'Post hoc reasoning misattributes cause.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Metaphysics ������������������������������������������������������������������������������������������������������������������������
  q('phi-metaphysics', 1, 'Metaphysics studies:', ['Reality beyond the physical sciences', 'Only ethics', 'Only language', 'Only history'], 0, 'Metaphysics asks what exists.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-metaphysics', 2, 'Free will debates centre on:', ['Whether choices are genuinely free', 'Whether people exist', 'Time zones', 'Nothing'], 0, 'Agency and determinism are the issue.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-metaphysics', 3, 'The ship of Theseus puzzles about:', ['Identity across change', 'Navigation', 'Building materials', 'Trade'], 0, 'Replacement tests identity.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-metaphysics', 4, 'If all events are determined, praising a hero seems odd to:', ['Hard determinists', 'No one', 'Only scientists', 'Only children'], 0, 'Determinism strains responsibility.', { reasoning: 1, knowledge: 1 }, 45),
  q('phi-metaphysics', 5, 'A materialist claims the mind is:', ['The brain and its functions', 'A soul', 'An illusion entirely', 'A spirit'], 0, 'Materialism identifies mind with brain.', { knowledge: 1, memory: 0.8 }, 35),
  // ���� Ethics ����������������������������������������������������������������������������������������������������������������������������������
  q('phi-ethics', 1, 'Utilitarianism judges actions by:', ['Their consequences', 'Their motives', 'Their rules', 'Their age'], 0, 'Consequentialism maximises good.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-ethics', 2, 'Deontology judges actions by:', ['Following duties and rules', 'Outcomes only', 'Feelings only', 'Popularity'], 0, 'Duty ethics focuses on acts.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-ethics', 3, 'Virtue ethics asks:', ['What would a virtuous person do?', 'What maximises profit?', 'What is legal?', 'What is fast?'], 0, 'Character anchors virtue ethics.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-ethics', 4, 'A trolley problem tests the tension between:', ['Consequences and duties', 'Trams and trains', 'Speed and safety', 'Nothing'], 0, 'Killing vs letting die is the crux.', { reasoning: 1, knowledge: 1 }, 40),
  q('phi-ethics', 5, 'A policy helps 99 people but harms 1. A utilitarian might approve it, while a rights theorist:', ['Might object that rights protect the one', 'Always agrees', 'Never cares', 'Has no view'], 0, 'Rights constrain aggregation.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Political Philosophy ������������������������������������������������������������������������������������������������������
  q('phi-political-philosophy', 1, 'Social contract theory explains the state as:', ['An agreement among people', 'A divine creation', 'A family', 'An accident'], 0, 'Contract theory grounds authority.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-political-philosophy', 2, 'Rawls\'s original position uses:', ['A veil of ignorance', 'A lottery', 'An election', 'A court'], 0, 'Ignorance of position yields fairness.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-political-philosophy', 3, 'Libertarianism prioritises:', ['Individual liberty and property', 'Equality of outcome', 'Tradition', 'The collective'], 0, 'Libertarians stress freedom.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-political-philosophy', 4, 'A state taxes the rich to fund schooling for all. Rawls would likely:', ['Approve if it benefits the least advantaged', 'Always reject it', 'Ignore it', 'Find it irrelevant'], 0, 'The difference principle guides policy.', { reasoning: 1, knowledge: 1 }, 45),
  q('phi-political-philosophy', 5, 'Civil disobedience involves:', ['Breaking a law to protest injustice', 'Secret voting', 'Armed rebellion', 'Tax evasion'], 0, 'Disobedience signals conscience.', { knowledge: 1, memory: 0.8 }, 35),
  // ���� History of Philosophy ����������������������������������������������������������������������������������������������������
  q('phi-history-philosophy', 1, 'Socrates is known for:', ['The Socratic method', 'The categorical imperative', 'The social contract', 'The monad'], 0, 'Socrates questioned through dialogue.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-history-philosophy', 2, 'Descartes doubted everything to find:', ['Certainty', 'Happiness', 'Power', 'Wealth'], 0, 'Methodical doubt sought foundations.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-history-philosophy', 3, 'Kant\'s categorical imperative is:', ['A universal moral law', 'A political treaty', 'A scientific law', 'An aesthetic rule'], 0, 'Kant formulates duty universally.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-history-philosophy', 4, 'A student quotes Plato to justify a claim without checking context. The weakness is:', ['Decontextualised citation', 'Reading Plato', 'Quoting at all', 'No weakness'], 0, 'Context gives meaning.', { reasoning: 1, knowledge: 1 }, 40),
  q('phi-history-philosophy', 5, 'Two traditions reach opposite conclusions about ethics. The responsible stance is:', ['Compare arguments and evidence', 'Pick one blindly', 'Dismiss both', 'Flip a coin'], 0, 'Philosophy weighs reasons.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Aesthetics ��������������������������������������������������������������������������������������������������������������������������
  q('phi-aesthetics', 1, 'Aesthetics studies:', ['Beauty, art and taste', 'Only paintings', 'Only music', 'Only fashion'], 0, 'Aesthetics covers the arts broadly.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-aesthetics', 2, 'The question "is beauty objective or subjective?" is:', ['A live philosophical debate', 'Settled', 'Meaningless', 'A fact'], 0, 'Objectivity of taste is contested.', { knowledge: 1, reasoning: 1 }, 35),
  q('phi-aesthetics', 3, 'A work is art partly because of:', ['Its context and interpretation', 'Its price', 'Its age', 'Its size'], 0, 'Institutional and interpretive factors matter.', { reasoning: 1, knowledge: 1 }, 40),
  q('phi-aesthetics', 4, 'Two critics disagree violently about a film. Both can be:', ['Offering defensible readings', 'Wrong', 'Facts', 'Scientists'], 0, 'Plural interpretations coexist.', { reasoning: 1, knowledge: 1 }, 40),
  q('phi-aesthetics', 5, 'A once-scorned painting becomes a masterpiece. This shift shows:', ['Taste is historically formed', 'The painting changed', 'Critics lied', 'Nothing'], 0, 'Canons evolve socially.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Applied Philosophy ����������������������������������������������������������������������������������������������������������
  q('phi-applied-philosophy', 1, 'Philosophy of mind asks:', ['How mind relates to brain', 'How to invest', 'How to cook', 'How to build'], 0, 'Mind�body is the core question.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-applied-philosophy', 2, 'Philosophy of science examines:', ['What makes a claim scientific', 'Laboratory equipment', 'Research funding', 'Lab safety'], 0, 'Demarcation and method are central.', { knowledge: 1, memory: 0.8 }, 30),
  q('phi-applied-philosophy', 3, 'A self-driving car must choose between pedestrians and passengers. This is:', ['A moral design decision', 'A technical bug', 'A legal formality', 'A weather issue'], 0, 'Moral choices enter engineering.', { reasoning: 1, knowledge: 1 }, 40),
  q('phi-applied-philosophy', 4, 'A chatbot claims to "feel pain". The philosophical question is:', ['Whether machines can genuinely feel', 'Its processing speed', 'Its price', 'Nothing'], 0, 'Phenomenal experience is debated.', { reasoning: 1, knowledge: 1 }, 45),
  impossible('phi-applied-philosophy', 'An AI system denies loans using biased data. Construct the applied ethical analysis: the moral frameworks at stake (consequentialist, deontological, virtue-based), the empirical facts that matter, the design changes each framework requires, and the argument for the position you defend.', 'A complete answer applies each framework to the case (consequences, duties and rights, character of the institution), identifies the empirical facts that matter (discrimination metrics, irrelevance of protected attributes, transparency), derives the design changes each framework requires, and defends a position with structured arguments.', 'applied-ethics-and-argument-construction', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const philosophy: R1SeedDomain = {
  slug: 'philosophy',
  stages: [
    st(1, 'Tools of Thought', 'Logic and knowledge.'),
    st(2, 'Reality & Ethics', 'Metaphysics and moral theory.'),
    st(3, 'Society & History', 'Political philosophy and tradition.'),
    st(4, 'Contemporary Philosophy', 'Aesthetics and applied questions.'),
  ],
  skills: phiSkills,
  questions: phiQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const lanSkills = [
  sk('lan-phonetics', 'Phonetics & Phonology', 'Sounds, syllables and pronunciation systems.', 1, 1),
  sk('lan-morphology', 'Morphology', 'How words are built from morphemes.', 1, 2),
  sk('lan-syntax', 'Syntax', 'How words combine into sentences.', 2, 1),
  sk('lan-semantics', 'Semantics & Pragmatics', 'Meaning in words and context.', 2, 2),
  sk('lan-sociolinguistics', 'Sociolinguistics', 'Language in society, dialects and variation.', 3, 1),
  sk('lan-language-acquisition', 'Language Acquisition', 'How humans learn language.', 3, 2),
  sk('lan-historical-linguistics', 'Historical Linguistics', 'Language families and change over time.', 4, 1),
  sk('lan-typology', 'Typology & Applied Linguistics', 'Language types, writing systems and teaching.', 4, 2),
];

const lanQuestions = [
  // ���� Phonetics & Phonology ����������������������������������������������������������������������������������������������������
  q('lan-phonetics', 1, 'A phoneme is:', ['A distinctive sound unit', 'A letter', 'A word', 'A sentence'], 0, 'Phonemes differentiate meaning.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-phonetics', 2, 'Vowels are produced:', ['With an open vocal tract', 'By stopping airflow', 'With no voice', 'By the teeth'], 0, 'Vowels lack closure.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-phonetics', 3, 'Syllables are built around:', ['A nucleus, usually a vowel', 'A consonant only', 'A punctuation mark', 'A tone'], 0, 'Syllables need a peak.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-phonetics', 4, 'A speaker pronounces "pin" and "bin" differently. The difference is:', ['Voicing', 'Spelling', 'Length of letters', 'Punctuation'], 0, 'Voicing distinguishes p/b.', { knowledge: 1, reasoning: 1 }, 40),
  q('lan-phonetics', 5, 'Two words differ by one phoneme ("cat"/"cap"). They are a:', ['Minimal pair', 'Homophone', 'Synonym', 'Collocation'], 0, 'Minimal pairs isolate phonemes.', { knowledge: 1, memory: 0.8 }, 30),
  // ���� Morphology ��������������������������������������������������������������������������������������������������������������������������
  q('lan-morphology', 1, 'A morpheme is:', ['The smallest meaning-bearing unit', 'A letter', 'A syllable', 'A sentence'], 0, 'Morphemes carry meaning.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-morphology', 2, '"Unhappiness" contains:', ['Three morphemes', 'One morpheme', 'No morphemes', 'Ten morphemes'], 0, 'un- + happy + -ness.', { knowledge: 1, reasoning: 1 }, 40),
  q('lan-morphology', 3, 'A prefix attaches:', ['Before the root', 'After the root', 'Inside the root', 'Nowhere'], 0, 'Prefixes lead the root.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-morphology', 4, 'Adding "-s" to "dog" marks:', ['Plurality', 'Tense', 'Case', 'Mood'], 0, 'The suffix marks plural.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('lan-morphology', 5, 'A word like "children" shows irregular:', ['Plural marking', 'Prefixing', 'Compounding', 'Negation'], 0, 'Irregular forms break rules.', { knowledge: 1, reasoning: 1 }, 35),
  // ���� Syntax ����������������������������������������������������������������������������������������������������������������������������������
  q('lan-syntax', 1, 'Syntax governs:', ['How words combine into sentences', 'Word meanings', 'Speech sounds', 'Writing style'], 0, 'Syntax is sentence structure.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-syntax', 2, 'In "The cat chased the mouse", the subject is:', ['The cat', 'chased', 'The mouse', 'The'], 0, 'The subject performs the action.', { knowledge: 1, reasoning: 1 }, 35),
  q('lan-syntax', 3, '"The cat chased the mouse" is:', ['Grammatical', 'Ungrammatical', 'A question', 'A fragment'], 0, 'The sentence is well-formed.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('lan-syntax', 4, 'A passive sentence emphasises:', ['The receiver of the action', 'The actor', 'The verb only', 'The time'], 0, 'Passive frontstages the patient.', { knowledge: 1, reasoning: 1 }, 35),
  q('lan-syntax', 5, '"Colourless green ideas sleep furiously" is grammatically:', ['Well-formed but meaningless', 'Ungrammatical', 'A poem', 'False'], 0, 'Grammar and sense are separable.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Semantics & Pragmatics ��������������������������������������������������������������������������������������������������
  q('lan-semantics', 1, 'Semantics studies:', ['Meaning in language', 'Sounds', 'Spelling', 'Dialects'], 0, 'Semantics is about meaning.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-semantics', 2, '"I am boiling" in hot weather means:', ['The speaker is very hot', 'The speaker cooks', 'The speaker swims', 'Nothing'], 0, 'Context extends literal meaning.', { knowledge: 1, reasoning: 1 }, 40),
  q('lan-semantics', 3, 'Pragmatics studies:', ['Meaning in context', 'Word roots', 'Syllables', 'Grammar rules'], 0, 'Pragmatics is contextual meaning.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-semantics', 4, 'A word with multiple meanings is:', ['Polysemous', 'A phoneme', 'A morpheme', 'Ungrammatical'], 0, 'Polysemy enriches language.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-semantics', 5, '"Nice weather!" said during a storm is understood as:', ['Sarcasm through context', 'Literal praise', 'A question', 'Nonsense'], 0, 'Context flips interpretation.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Sociolinguistics ��������������������������������������������������������������������������������������������������������������
  q('lan-sociolinguistics', 1, 'A dialect is:', ['A regional variety of a language', 'An incorrect language', 'A foreign tongue', 'A slang word'], 0, 'Dialects are systematic varieties.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-sociolinguistics', 2, 'People switch speech styles between settings. This is:', ['Code-switching and style-shifting', 'Laziness', 'Error', 'Noise'], 0, 'Style adapts to audience.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-sociolinguistics', 3, 'Labov\'s department store study showed speech varies with:', ['Social class', 'Store size', 'Weather', 'Age only'], 0, 'Class correlates with variants.', { knowledge: 1, memory: 0.8 }, 35),
  q('lan-sociolinguistics', 4, 'A boss calls a worker "you lot" while the worker says "sir". The interaction signals:', ['Power and status differences', 'Dialect mixing only', 'Nothing', 'Grammar errors'], 0, 'Address forms encode hierarchy.', { reasoning: 1, knowledge: 1 }, 45),
  q('lan-sociolinguistics', 5, 'A rural dialect is branded "lazy" by city speakers. Linguists would say:', ['All dialects are rule-governed systems', 'Rural speech is broken', 'Cities are correct', 'Nothing'], 0, 'No dialect is substandard.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Language Acquisition ������������������������������������������������������������������������������������������������������
  q('lan-language-acquisition', 1, 'Babies acquire their first language:', ['Without formal instruction', 'Only in school', 'By memorising grammar', 'Never'], 0, 'Natural exposure drives acquisition.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-language-acquisition', 2, 'A child says "goed" instead of "went". This shows:', ['Rule generalisation', 'A disorder', 'Laziness', 'Poor hearing'], 0, 'Overgeneralisation reveals rules.', { knowledge: 1, reasoning: 1 }, 40),
  q('lan-language-acquisition', 3, 'The critical period hypothesis says:', ['Language is easiest to acquire early', 'Language is learned at any age equally', 'Adults learn fastest', 'Children cannot learn'], 0, 'Sensitive periods shape acquisition.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-language-acquisition', 4, 'Children learn vocabulary best through:', ['Rich interaction and exposure', 'Flashcard drills only', 'Punishment', 'Isolation'], 0, 'Input and interaction drive growth.', { knowledge: 1, reasoning: 1 }, 35),
  q('lan-language-acquisition', 5, 'A bilingual child mixes languages in one sentence. Parents worry; linguists say:', ['Mixing is normal bilingual development', 'It signals damage', 'It must be punished', 'It is rare'], 0, 'Code-mixing is typical.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Historical Linguistics ��������������������������������������������������������������������������������������������������
  q('lan-historical-linguistics', 1, 'English is a member of the:', ['Germanic family', 'Romance family', 'Slavic family', 'Sino-Tibetan family'], 0, 'English is Germanic.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-historical-linguistics', 2, 'Languages change over time:', ['Through regular sound shifts', 'Not at all', 'By decree', 'Only in writing'], 0, 'Sound change is systematic.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-historical-linguistics', 3, 'Related languages share:', ['A common ancestor', 'A common alphabet', 'The same speakers', 'No history'], 0, 'Families descend from proto-languages.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-historical-linguistics', 4, 'French loanwords in English reveal:', ['Historical contact between cultures', 'Genetic relation', 'Sound laws', 'Nothing'], 0, 'Borrowing tracks contact.', { knowledge: 1, reasoning: 1 }, 40),
  q('lan-historical-linguistics', 5, 'A linguist reconstructs a proto-sound by comparing related words. The method is:', ['The comparative method', 'Random guessing', 'Translation', 'Spelling'], 0, 'Comparison reconstructs history.', { knowledge: 1, memory: 0.8 }, 35),
  // ���� Typology & Applied Linguistics ����������������������������������������������������������������������������������
  q('lan-typology', 1, 'Languages are classified by word order into:', ['SVO, SOV, VSO and more', 'Only two types', 'No types', 'Alphabet order'], 0, 'Typology sorts by structure.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-typology', 2, 'A writing system that represents sounds is:', ['An alphabet', 'Pictographs only', 'Emoji', 'Logos'], 0, 'Alphabets map sounds.', { knowledge: 1, memory: 0.8 }, 30),
  q('lan-typology', 3, 'ESL teaching uses:', ['Communicative methods and input', 'Only translation', 'No methods', 'Silence'], 0, 'Communicative approaches dominate.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('lan-typology', 4, 'A learner says "I have 20 years" after translating from their L1. This shows:', ['Language transfer from the first language', 'Genius', 'A hearing problem', 'Nothing'], 0, 'Transfer shapes learner errors.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('lan-typology', 'A school punishes students for speaking their home language. Analyse this through sociolinguistics: the evidence on first-language maintenance and academic transfer, the policy design that respects both the school\'s goals and linguistic rights, and the evaluation criteria for success.', 'A complete answer marshals the sociolinguistic evidence (transfer of literacy skills, identity and attainment effects), designs an additive bilingual policy that serves the school\'s goals while respecting linguistic rights, and defines evaluation criteria for success (attainment, language maintenance, wellbeing).', 'evidence-synthesis-and-policy-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const languages: R1SeedDomain = {
  slug: 'languages-and-linguistics',
  stages: [
    st(1, 'Sound & Form', 'Phonetics and morphology.'),
    st(2, 'Structure & Meaning', 'Syntax, semantics and pragmatics.'),
    st(3, 'Language in Society', 'Variation, acquisition and change.'),
    st(4, 'Languages of the World', 'Typology, writing and teaching.'),
  ],
  skills: lanSkills,
  questions: lanQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const litSkills = [
  sk('lit-reading', 'Reading & Interpretation', 'Comprehension, inference and close reading.', 1, 1),
  sk('lit-narrative', 'Narrative & Genre', 'Plot, structure, genre and storytelling.', 1, 2),
  sk('lit-literary-devices', 'Literary Devices', 'Imagery, metaphor, irony and voice.', 2, 1),
  sk('lit-character', 'Character & Perspective', 'Characters, narrators and point of view.', 2, 2),
  sk('lit-essay', 'Essay & Argument', 'Theses, structure and persuasive prose.', 3, 1),
  sk('lit-style', 'Style & Voice', 'Syntax, diction and sentence craft.', 3, 2),
  sk('lit-criticism', 'Critical Perspectives', 'Reading through theory and context.', 4, 1),
  sk('lit-creative', 'Creative Writing', 'Crafting original stories and poems.', 4, 2),
];

const litQuestions = [
  // ���� Reading & Interpretation ����������������������������������������������������������������������������������������������
  q('lit-reading', 1, 'Comprehension is:', ['Understanding what a text says', 'Memorising words', 'Skipping pages', 'Counting lines'], 0, 'Comprehension grasps meaning.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-reading', 2, 'Inference means:', ['Reading between the lines', 'Repeating the text', 'Quoting exactly', 'Ignoring clues'], 0, 'Inference builds on clues.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-reading', 3, 'A character\'s shivering hands suggest:', ['Nervousness or cold', 'Nothing', 'The plot ending', 'A new chapter'], 0, 'Details imply states.', { reasoning: 1, knowledge: 1 }, 35),
  q('lit-reading', 4, 'Two readers interpret a poem differently. This is:', ['Valid if grounded in the text', 'Always wrong', 'A mistake', 'Illegal'], 0, 'Grounded interpretations vary.', { reasoning: 1, knowledge: 1 }, 40),
  q('lit-reading', 5, 'A reader claims a symbol means one thing without quoting evidence. The weakness is:', ['Lack of textual support', 'Too much reading', 'Long words', 'No weakness'], 0, 'Claims need evidence.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Narrative & Genre ������������������������������������������������������������������������������������������������������������
  q('lit-narrative', 1, 'Plot is:', ['The sequence of events', 'The theme', 'The setting', 'The title'], 0, 'Plot orders events.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-narrative', 2, 'A genre is:', ['A category with shared conventions', 'A single book', 'An author', 'A page'], 0, 'Genres group conventions.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-narrative', 3, 'The climax is:', ['The turning point of the story', 'The ending', 'The opening', 'The dedication'], 0, 'Climax peaks the conflict.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-narrative', 4, 'A mystery that reveals the culprit on page 1 is likely:', ['Ignoring genre conventions', 'Following rules', 'A classic', 'Unreadable'], 0, 'Conventions set expectations.', { reasoning: 1, knowledge: 1 }, 40),
  q('lit-narrative', 5, 'A writer starts a novel mid-action, then flashes back. The effect is:', ['Immediate engagement plus backstory', 'Confusion only', 'No effect', 'A genre change'], 0, 'In medias res hooks readers.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Literary Devices ��������������������������������������������������������������������������������������������������������������
  q('lit-literary-devices', 1, 'A metaphor:', ['Compares without "like" or "as"', 'Compares with "like"', 'Rhymes', 'Narrates'], 0, 'Metaphors assert identity.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-literary-devices', 2, 'A simile uses:', ['"Like" or "as"', 'Only verbs', 'No words', 'Numbers'], 0, 'Similes make explicit comparisons.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-literary-devices', 3, 'Irony involves:', ['A gap between expectation and reality', 'Exact truth', 'Rhyme', 'Length'], 0, 'Irony subverts expectation.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-literary-devices', 4, 'A character says "Great weather!" during a hurricane. This is:', ['Verbal irony', 'A metaphor', 'A simile', 'A stanza'], 0, 'Sarcastic irony contrasts words and reality.', { reasoning: 1, knowledge: 1 }, 35),
  q('lit-literary-devices', 5, 'A writer repeats a phrase at chapter ends. The device is:', ['Motif or refrain', 'A stanza', 'A plot twist', 'A genre'], 0, 'Repetition builds thematic rhythm.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Character & Perspective ������������������������������������������������������������������������������������������������
  q('lit-character', 1, 'A first-person narrator speaks as:', ['"I"', '"He"', '"You"', 'Nobody'], 0, 'First person uses "I".', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-character', 2, 'An unreliable narrator:', ['May distort the truth', 'Always tells truth', 'Is the author', 'Cannot exist'], 0, 'Unreliability complicates meaning.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-character', 3, 'Characterisation reveals a character through:', ['Actions, words and thoughts', 'Only names', 'Only page counts', 'Nothing'], 0, 'Craft shows, not tells.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-character', 4, 'A narrator claims to love someone but sabotages them. The reader should:', ['Distrust the narrator\'s self-report', 'Believe everything', 'Stop reading', 'Ignore details'], 0, 'Actions reveal more than claims.', { reasoning: 1, knowledge: 1 }, 40),
  q('lit-character', 5, 'A story told by a jealous rival casts the hero as villain. The same events told by the hero would:', ['Reverse the interpretation', 'Stay identical', 'Vanish', 'Be shorter'], 0, 'Perspective shapes meaning.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Essay & Argument ��������������������������������������������������������������������������������������������������������������
  q('lit-essay', 1, 'A thesis is:', ['The central claim of an essay', 'A quotation', 'The conclusion', 'The title'], 0, 'Theses anchor essays.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-essay', 2, 'A paragraph should develop:', ['One main idea', 'Every idea at once', 'No ideas', 'The title'], 0, 'Unity structures paragraphs.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('lit-essay', 3, 'Topic sentences:', ['Introduce paragraph focus', 'End the essay', 'Cite sources', 'Add jokes'], 0, 'Topic sentences orient readers.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-essay', 4, 'An essay asserts a claim and quotes a poem without analysing the quote. The gap is:', ['Analysis connecting evidence to claim', 'Too many quotes', 'A short title', 'No gap'], 0, 'Evidence needs interpretation.', { reasoning: 1, knowledge: 1 }, 45),
  q('lit-essay', 5, 'A strong counterargument in an essay:', ['Strengthens the writer\'s case', 'Destroys it', 'Is forbidden', 'Is a quote'], 0, 'Engaging objections persuades.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Style & Voice ��������������������������������������������������������������������������������������������������������������������
  q('lit-style', 1, 'Diction refers to:', ['Word choice', 'Sentence length', 'Plot', 'Theme'], 0, 'Diction is lexical choice.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-style', 2, 'A short, blunt sentence creates:', ['Impact and urgency', 'Confusion only', 'Length', 'Rhyme'], 0, 'Brevity delivers punch.', { reasoning: 1, knowledge: 1 }, 35),
  q('lit-style', 3, 'Voice is:', ['The writer\'s distinctive style', 'The plot', 'The genre', 'The page size'], 0, 'Voice marks individuality.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-style', 4, 'An author uses long flowing sentences for a calm scene and short ones for a chase. This is:', ['Deliberate stylistic control', 'An error', 'Random', 'A genre'], 0, 'Style follows effect.', { reasoning: 1, knowledge: 1 }, 40),
  q('lit-style', 5, 'A writer mimics another\'s style exactly. The critique is:', ['Lacking an original voice', 'Perfect craft', 'Too short', 'No critique'], 0, 'Voice develops through practice.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Critical Perspectives ����������������������������������������������������������������������������������������������������
  q('lit-criticism', 1, 'Close reading means:', ['Analysing the text\'s language closely', 'Reading fast', 'Skimming', 'Counting pages'], 0, 'Close reading attends to detail.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-criticism', 2, 'A feminist reading examines:', ['Gender representations in the text', 'Only plots', 'Only rhymes', 'Page counts'], 0, 'Lenses foreground gender.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-criticism', 3, 'Contextual reading considers:', ['The era and conditions of writing', 'Only the words', 'Only the cover', 'Nothing'], 0, 'Context illuminates text.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('lit-criticism', 4, 'A novel praised for timelessness may still encode its era\'s biases. This insight comes from:', ['Contextual critique', 'Grammar checking', 'Page counting', 'Nothing'], 0, 'Context exposes assumptions.', { reasoning: 1, knowledge: 1 }, 45),
  q('lit-criticism', 5, 'A critic says meaning resides in the reader; another says in the text. The debate is about:', ['Where interpretation originates', 'Who prints books', 'How long novels are', 'Nothing'], 0, 'Interpretive authority is contested.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Creative Writing ��������������������������������������������������������������������������������������������������������������
  q('lit-creative', 1, '"Show, don\'t tell" means:', ['Reveal through concrete detail', 'Explain everything', 'Summarise feelings', 'Avoid verbs'], 0, 'Concrete scenes convey experience.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-creative', 2, 'A story\'s opening should:', ['Hook the reader', 'Explain the ending', 'List characters', 'Skip to page 10'], 0, 'Openings earn attention.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('lit-creative', 3, 'A poem\'s line breaks control:', ['Rhythm and emphasis', 'The plot', 'The genre', 'The cover'], 0, 'Breaks shape pacing.', { knowledge: 1, memory: 0.8 }, 30),
  q('lit-creative', 4, 'A writer tells us a hero is brave but shows him fleeing every conflict. The craft problem is:', ['Contradiction between showing and telling', 'Too much detail', 'Short chapters', 'No problem'], 0, 'Consistency between show and tell matters.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('lit-creative', 'A first draft is messy and the writer sends it out unchanged. Construct the revision process: the levels at which revision operates (structure, sentence, word), the reader-based criteria for judging a draft, and a concrete revision protocol with its evidence of improvement.', 'A complete answer distinguishes the levels of revision (structural, sentence, word), sets reader-based criteria for judging a draft (clarity, coherence, effect on audience), and gives a concrete revision protocol (outline-check, transition repair, sentence tightening, read-aloud) with measurable evidence of improvement.', 'revision-process-design-and-criteria-setting', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const literature: R1SeedDomain = {
  slug: 'literature-and-writing',
  stages: [
    st(1, 'Reading Well', 'Comprehension and narrative craft.'),
    st(2, 'Craft & Character', 'Devices, characters and perspective.'),
    st(3, 'Writing Well', 'Essays, argument and style.'),
    st(4, 'Thinking About Literature', 'Criticism and creative writing.'),
  ],
  skills: litSkills,
  questions: litQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const artSkills = [
  sk('art-elements', 'Elements of Art', 'Line, shape, colour, value, space and texture.', 1, 1),
  sk('art-principles', 'Principles of Design', 'Balance, contrast, emphasis and rhythm.', 1, 2),
  sk('art-drawing', 'Drawing & Observation', 'Line work, shading and seeing.', 2, 1),
  sk('art-colour-theory', 'Colour Theory', 'Colour wheels, harmony and mixing.', 2, 2),
  sk('art-art-history', 'Art History', 'Movements, artists and contexts.', 3, 1),
  sk('art-digital-art', 'Digital Art & New Media', 'Digital tools, photography and design software.', 3, 2),
  sk('art-critique', 'Critique & Interpretation', 'Describing, analysing and judging art.', 4, 1),
  sk('art-artistic-process', 'Artistic Process', 'Idea generation, iteration and studio habits.', 4, 2),
];

const artQuestions = [
  // ���� Elements of Art ����������������������������������������������������������������������������������������������������������������
  q('art-elements', 1, 'Which is an element of art?', ['Line', 'Balance', 'Emphasis', 'Unity'], 0, 'Line is a core element.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-elements', 2, 'Value refers to:', ['Lightness and darkness', 'Price', 'Colour hue', 'Texture only'], 0, 'Value spans light to dark.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-elements', 3, 'Texture describes:', ['How a surface feels or looks', 'The frame', 'The title', 'The age'], 0, 'Texture is surface quality.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('art-elements', 4, 'A painting uses only blue tones. The artist is controlling:', ['Hue and value', 'Line', 'Composition only', 'Nothing'], 0, 'Monochrome controls hue.', { reasoning: 1, knowledge: 1 }, 35),
  q('art-elements', 5, 'An artwork with deep shadows and bright highlights uses strong:', ['Value contrast', 'Symmetry', 'Grid lines', 'No elements'], 0, 'Contrast spans values.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Principles of Design ������������������������������������������������������������������������������������������������������
  q('art-principles', 1, 'Balance organises:', ['Visual weight', 'Canvas size', 'Paint type', 'Frame colour'], 0, 'Balance distributes weight.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-principles', 2, 'Contrast creates:', ['Difference and interest', 'Sameness', 'Calm only', 'Nothing'], 0, 'Contrast distinguishes elements.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-principles', 3, 'Repetition builds:', ['Rhythm and unity', 'Chaos', 'Darkness', 'Space'], 0, 'Repeated motifs unify.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-principles', 4, 'A poster uses one huge image and tiny text. The principle at work is:', ['Emphasis through scale', 'Symmetry', 'Texture', 'Value'], 0, 'Scale directs attention.', { reasoning: 1, knowledge: 1 }, 35),
  q('art-principles', 5, 'An artwork feels scattered until the artist repeats a colour in three areas. The fix used:', ['Rhythm and unity', 'Contrast only', 'Perspective', 'Nothing'], 0, 'Repetition binds composition.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Drawing & Observation ����������������������������������������������������������������������������������������������������
  q('art-drawing', 1, 'Hatching creates tone with:', ['Parallel lines', 'Blobs', 'Dots only', 'Paint'], 0, 'Hatching builds value with lines.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-drawing', 2, 'Perspective makes objects:', ['Recede convincingly in space', 'Flatter', 'Brighter', 'Larger'], 0, 'Perspective constructs depth.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-drawing', 3, 'A still life is drawn from:', ['Observation of objects', 'Imagination only', 'Photos only', 'Memory'], 0, 'Still life studies objects.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('art-drawing', 4, 'A student\'s drawing has an apple floating above the table. The error is:', ['Incorrect cast shadows and contact', 'Too much detail', 'Bad pencil', 'Nothing'], 0, 'Shadows anchor objects.', { reasoning: 1, knowledge: 1 }, 40),
  q('art-drawing', 5, 'Two vanishing points converge toward the horizon to draw:', ['A building corner view', 'A circle', 'A portrait', 'Nothing'], 0, 'Two-point perspective handles corners.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Colour Theory ��������������������������������������������������������������������������������������������������������������������
  q('art-colour-theory', 1, 'Primary colours are:', ['Red, yellow and blue', 'Green, orange, purple', 'Black and white', 'All colours'], 0, 'Primaries mix all others.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-colour-theory', 2, 'Complementary colours sit:', ['Opposite on the wheel', 'Next to each other', 'Nowhere', 'In black'], 0, 'Complements oppose.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-colour-theory', 3, 'Mixing red and yellow makes:', ['Orange', 'Green', 'Purple', 'Brown'], 0, 'R+Y = orange.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('art-colour-theory', 4, 'An artwork with only warm colours feels:', ['Energetic and warm', 'Cold', 'Neutral', 'Dark'], 0, 'Warm hues radiate energy.', { reasoning: 1, knowledge: 1 }, 35),
  q('art-colour-theory', 5, 'A designer puts red text on a green background. The likely issue is:', ['Vibrating, hard-to-read contrast', 'Perfect harmony', 'No issue', 'Too dark'], 0, 'Full complements clash in text.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Art History ������������������������������������������������������������������������������������������������������������������������
  q('art-art-history', 1, 'The Renaissance revived:', ['Classical ideals and realism', 'Cave painting', 'Abstract art', 'Digital art'], 0, 'Renaissance art revived antiquity.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-art-history', 2, 'Impressionism emphasised:', ['Light and fleeting moments', 'Exact detail', 'Geometry only', 'Political posters'], 0, 'Impressionists painted light.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-art-history', 3, 'Cubism:', ['Broke forms into geometric planes', 'Copied reality exactly', 'Painted landscapes only', 'Used only black'], 0, 'Cubism fractured perspective.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-art-history', 4, 'A 19th-century "academy" rejected street scenes as unworthy. Impressionists challenged:', ['The academic hierarchy of subjects', 'The price of paint', 'Canvas size', 'Nothing'], 0, 'Subject hierarchy was contested.', { reasoning: 1, knowledge: 1 }, 45),
  q('art-art-history', 5, 'A museum shows an artwork from a colonised culture labelled "tribal artefact". The critique is:', ['The label erases the culture\'s artistry', 'The label is perfect', 'No critique', 'Too much care'], 0, 'Labels carry power.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Digital Art & New Media ������������������������������������������������������������������������������������������������
  q('art-digital-art', 1, 'Raster images are made of:', ['Pixels', 'Vectors', 'Lines only', 'Text'], 0, 'Rasters use pixels.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-digital-art', 2, 'Vector graphics scale:', ['Without losing quality', 'Into blur', 'To black', 'Down only'], 0, 'Vectors are resolution-independent.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-digital-art', 3, 'Layers in design software let artists:', ['Edit elements independently', 'Print faster', 'Scan images', 'Delete files'], 0, 'Layers organise edits.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('art-digital-art', 4, 'A photo enlarged past its resolution becomes pixelated because:', ['Each pixel must grow', 'The camera failed', 'It is a vector', 'Nothing'], 0, 'Resolution caps enlargement.', { reasoning: 1, knowledge: 1 }, 40),
  q('art-digital-art', 5, 'A designer uses a filter that strips all texture from a photograph. The trade-off is:', ['Style versus fidelity', 'Speed versus cost', 'Size versus name', 'Nothing'], 0, 'Filters trade realism for effect.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Critique & Interpretation ��������������������������������������������������������������������������������������������
  q('art-critique', 1, 'Describing a work means:', ['Stating what is objectively there', 'Judging it', 'Pricing it', 'Naming the artist'], 0, 'Description precedes judgement.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-critique', 2, 'Analysis examines:', ['How elements and principles work together', 'The frame only', 'The price', 'The wall'], 0, 'Analysis explains composition.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-critique', 3, 'A critique should be:', ['Specific and constructive', 'Vague', 'Cruel', 'Silent'], 0, 'Useful feedback is concrete.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('art-critique', 4, 'A critic says "I don\'t like it" and stops. The missing step is:', ['Explaining why with reference to the work', 'Nothing', 'Buying it', 'Renaming it'], 0, 'Judgement needs reasons.', { reasoning: 1, knowledge: 1 }, 40),
  q('art-critique', 5, 'A student defends a chaotic painting as intentional. The strongest critique:', ['Evaluates whether intention reads in the work', 'Accepts blindly', 'Rejects always', 'Ignores it'], 0, 'Intent must register visibly.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Artistic Process ��������������������������������������������������������������������������������������������������������������
  q('art-artistic-process', 1, 'Sketching thumbnails before a final piece:', ['Explores options cheaply', 'Wastes time', 'Replaces painting', 'Is forbidden'], 0, 'Thumbnails test ideas.', { knowledge: 1, reasoning: 1 }, 35),
  q('art-artistic-process', 2, 'Iteration means:', ['Refining through repeated versions', 'Finishing in one pass', 'Copying', 'Deleting'], 0, 'Iteration polishes work.', { knowledge: 1, memory: 0.8 }, 30),
  q('art-artistic-process', 3, 'Artist\'s block is best addressed by:', ['Starting small and loose', 'Waiting forever', 'Quitting', 'Buying supplies'], 0, 'Action breaks blockages.', { knowledge: 1, reasoning: 1 }, 35),
  q('art-artistic-process', 4, 'An artist produces 50 quick studies instead of one perfect piece. The likely benefit is:', ['Rapid skill growth through volume', 'More storage use', 'Fame', 'Nothing'], 0, 'Volume develops fluency.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('art-artistic-process', 'A painter reworks a canvas until it becomes muddy. Analyse the failure: the perceptual and procedural causes of overworking, the stopping criteria professional artists use, and a studio protocol (evaluation, timeboxing, alternatives) that preserves ambition without overworking.', 'A complete answer analyses perceptual and procedural causes of overworking (loss of value hierarchy, wet-over-wet mud, endless correction), states stopping criteria professionals use (freshness, focal clarity, intention check), and designs a studio protocol � structured evaluation, timeboxing, planned alternatives � that keeps ambition without destroying the work.', 'artistic-judgement-and-process-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const visualArts: R1SeedDomain = {
  slug: 'visual-arts-and-design',
  stages: [
    st(1, 'Seeing & Making', 'Elements, principles and drawing.'),
    st(2, 'Colour & Mediums', 'Colour theory and digital tools.'),
    st(3, 'History & Context', 'Art history and interpretation.'),
    st(4, 'Studio Practice', 'Critique and the creative process.'),
  ],
  skills: artSkills,
  questions: artQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const musSkills = [
  sk('mus-music-theory', 'Music Theory', 'Notes, scales, intervals and harmony.', 1, 1),
  sk('mus-rhythm', 'Rhythm & Meter', 'Beat, tempo, meter and rhythmic notation.', 1, 2),
  sk('mus-ear-training', 'Ear Training', 'Pitch, intervals and chords by ear.', 2, 1),
  sk('mus-instrument', 'Instrument & Voice', 'Technique, tone and performance skills.', 2, 2),
  sk('mus-music-history', 'Music History', 'Eras, composers and styles.', 3, 1),
  sk('mus-composition', 'Composition & Songwriting', 'Melody, harmony, form and lyrics.', 3, 2),
  sk('mus-technology', 'Music Technology', 'Recording, mixing and production tools.', 4, 1),
  sk('mus-ensemble', 'Ensemble & Performance', 'Rehearsal, interpretation and stagecraft.', 4, 2),
];

const musQuestions = [
  // ���� Music Theory ����������������������������������������������������������������������������������������������������������������������
  q('mus-music-theory', 1, 'How many notes are in a diatonic scale?', ['Seven', 'Five', 'Twelve', 'Three'], 0, 'Diatonic scales use seven notes.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-music-theory', 2, 'A major chord contains:', ['Root, major third and perfect fifth', 'Only two notes', 'Four semitones only', 'No notes'], 0, 'Triads stack thirds.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-music-theory', 3, 'An interval is:', ['The distance between two pitches', 'A song section', 'A tempo mark', 'A dynamic'], 0, 'Intervals measure pitch distance.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-music-theory', 4, 'A piece in C major and one in G major differ by:', ['The key and its accidentals', 'The instruments', 'The lyrics', 'Nothing'], 0, 'Keys shift pitch content.', { reasoning: 1, knowledge: 1 }, 40),
  q('mus-music-theory', 5, 'A melody uses only the seven notes of D major. The likely key signature has:', ['Two sharps', 'No accidentals', 'Three flats', 'Five sharps'], 0, 'D major has F# and C#.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Rhythm & Meter ������������������������������������������������������������������������������������������������������������������
  q('mus-rhythm', 1, 'Tempo indicates:', ['Speed of the beat', 'Volume', 'Key', 'Instrumentation'], 0, 'Tempo sets pace.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-rhythm', 2, 'A 4/4 time signature has:', ['Four beats per bar', 'Two beats', 'Eight beats', 'No beats'], 0, '4/4 counts four quarter notes.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-rhythm', 3, 'A metronome helps musicians:', ['Keep a steady tempo', 'Tune strings', 'Write lyrics', 'Choose keys'], 0, 'Metronomes anchor time.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mus-rhythm', 4, 'A song in 6/8 feels:', ['In two compound beats', 'In six slow beats', 'In four', 'In three only'], 0, '6/8 groups as two dotted beats.', { reasoning: 1, knowledge: 1 }, 40),
  q('mus-rhythm', 5, 'An ensemble rushes the chorus every time. The most effective fix is:', ['Practise with a steady reference and subdivide', 'Play louder', 'Ignore it', 'Change key'], 0, 'Pulse discipline steadies time.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Ear Training ����������������������������������������������������������������������������������������������������������������������
  q('mus-ear-training', 1, 'Relative pitch means:', ['Identifying notes against a reference', 'Absolute naming', 'Perfect pitch', 'No pitch'], 0, 'Relative pitch uses reference.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-ear-training', 2, 'A major third sounds:', ['Bright and stable', 'Dissonant', 'Silent', 'Loud'], 0, 'Majors sound bright.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mus-ear-training', 3, 'A tritone is:', ['A dissonant interval', 'A chord', 'A scale', 'A tempo'], 0, 'Tritones are tense.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-ear-training', 4, 'A musician hears two notes and names their interval. The skill is:', ['Interval recognition', 'Sight reading', 'Composition', 'Mixing'], 0, 'Recognition develops with practice.', { reasoning: 1, knowledge: 1 }, 35),
  q('mus-ear-training', 5, 'Singing a melody back after one hearing requires:', ['Pitch and rhythm memory', 'A bigger voice', 'A microphone', 'Nothing'], 0, 'Aural recall integrates pitch and time.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Instrument & Voice ����������������������������������������������������������������������������������������������������������
  q('mus-instrument', 1, 'Posture at an instrument affects:', ['Tone and technique', 'Only appearance', 'The price', 'The key'], 0, 'Posture shapes sound.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mus-instrument', 2, 'Breath support in singing means:', ['Controlled airflow from the diaphragm', 'Holding breath long', 'Loud exhales', 'No breathing'], 0, 'Support stabilises tone.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-instrument', 3, 'Scales are practised daily because they:', ['Build fluency in all keys', 'Sound nice only', 'Warm the room', 'Replace songs'], 0, 'Scales automate technique.', { knowledge: 1, reasoning: 1 }, 35),
  q('mus-instrument', 4, 'A guitarist\'s fingers press too hard and the tone suffers. The fix is:', ['Relax and use minimal pressure', 'Press harder', 'Play faster', 'Change strings'], 0, 'Efficient tension improves sound.', { reasoning: 1, knowledge: 1 }, 40),
  q('mus-instrument', 5, 'A violinist\'s intonation drifts sharp in a stressful concert. The underlying issue is:', ['Tension affecting the ear and hand', 'The strings', 'The bow brand', 'Nothing'], 0, 'Stress degrades fine motor control.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Music History ��������������������������������������������������������������������������������������������������������������������
  q('mus-music-history', 1, 'Bach composed primarily in the:', ['Baroque era', 'Romantic era', 'Modern era', 'Renaissance'], 0, 'Bach defines the Baroque.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-music-history', 2, 'Beethoven bridged:', ['Classical and Romantic eras', 'Baroque and Classical', 'Only Romantic', 'Only Modern'], 0, 'Beethoven spans the transition.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-music-history', 3, 'Jazz originated in:', ['New Orleans', 'Vienna', 'London', 'Tokyo'], 0, 'Jazz grew from New Orleans.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-music-history', 4, 'A composer borrows a folk tune and claims it as original. The ethical issue is:', ['Attribution and respect for sources', 'The tune\'s length', 'Its tempo', 'Nothing'], 0, 'Borrowing demands honesty.', { reasoning: 1, knowledge: 1 }, 40),
  q('mus-music-history', 5, 'Two listeners hear a 1920s record: one hears nostalgia, another hears social history. Both readings are:', ['Valid interpretations in context', 'Wrong', 'Identical', 'Impossible'], 0, 'Recordings carry layered meaning.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Composition & Songwriting ��������������������������������������������������������������������������������������������
  q('mus-composition', 1, 'A song\'s form organises:', ['Its sections', 'Its instruments', 'Its tempo', 'Its volume'], 0, 'Form structures time.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-composition', 2, 'A hook is:', ['A memorable repeated idea', 'The outro', 'The bridge', 'The key change'], 0, 'Hooks capture attention.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-composition', 3, 'A melody usually centres on:', ['The home scale', 'Random notes', 'One drum', 'Silence'], 0, 'Melodies resolve around tonic.', { knowledge: 1, reasoning: 1 }, 35),
  q('mus-composition', 4, 'A verse and chorus that share no musical ideas feel:', ['Disconnected', 'Unified', 'Longer', 'Quieter'], 0, 'Coherence binds sections.', { reasoning: 1, knowledge: 1 }, 40),
  q('mus-composition', 5, 'A songwriter repeats the chorus word for word but changes the final line. The effect is:', ['Surprise against expectation', 'Confusion', 'Silence', 'Nothing'], 0, 'Variation rewards attention.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Music Technology ��������������������������������������������������������������������������������������������������������������
  q('mus-technology', 1, 'A DAW is:', ['Digital audio workstation', 'Drum amplifier wiring', 'Double audio wave', 'Disc album writer'], 0, 'DAWs record and produce music.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-technology', 2, 'Mixing balances:', ['Levels, panning and effects', 'Only volume', 'Only lyrics', 'The stage'], 0, 'Mixing shapes the blend.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-technology', 3, 'An EQ adjusts:', ['Frequency balance', 'Tempo', 'Key', 'Lyrics'], 0, 'EQ shapes frequencies.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-technology', 4, 'A recording hisses during quiet parts. The likely cause is:', ['Noise floor in the chain', 'The song\'s key', 'The tempo', 'Nothing'], 0, 'Gear and gain introduce noise.', { reasoning: 1, knowledge: 1 }, 40),
  q('mus-technology', 5, 'A producer raises the vocal to "sit above" the mix. The tool that helps most:', ['EQ carving and level balance', 'More reverb', 'Faster tempo', 'Nothing'], 0, 'Frequency space clarifies presence.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Ensemble & Performance ��������������������������������������������������������������������������������������������������
  q('mus-ensemble', 1, 'Ensemble playing requires:', ['Listening and synchronisation', 'Only loud playing', 'Solo habits', 'No rehearsal'], 0, 'Ensembles breathe together.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-ensemble', 2, 'A conductor communicates:', ['Tempo, cues and interpretation', 'Only the key', 'Only volume', 'Nothing'], 0, 'Conductors shape the group.', { knowledge: 1, memory: 0.8 }, 30),
  q('mus-ensemble', 3, 'Stage fright is best managed by:', ['Preparation and routine', 'Avoiding performance', 'More caffeine', 'Ignoring it'], 0, 'Preparation builds confidence.', { knowledge: 1, reasoning: 1 }, 35),
  q('mus-ensemble', 4, 'A drummer rushes while the bassist drags. The fix is:', ['Rehearse to a shared pulse', 'Blame one player', 'Play louder', 'Nothing'], 0, 'Common time anchors the groove.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('mus-ensemble', 'A soloist plays a wrong note and continues seamlessly. Evaluate the performance: the criteria that separate error from expressive choice, the recovery skills demonstrated, and how a director should coach both accuracy and resilient performance under pressure.', 'A complete answer gives criteria separating error from expressive choice (harmonic function, context, repetition, intention), analyses the recovery skills demonstrated (harmonic adjustment, continuity, rhythmic integrity), and designs coaching for both accuracy and resilient performance under pressure.', 'evaluative-judgement-and-coaching-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const music: R1SeedDomain = {
  slug: 'music',
  stages: [
    st(1, 'The Language of Music', 'Theory and rhythm.'),
    st(2, 'Craft & Skill', 'Ear training and instrumental technique.'),
    st(3, 'History & Creation', 'Music history, composition and production.'),
    st(4, 'Performance', 'Ensembles and live presentation.'),
  ],
  skills: musSkills,
  questions: musQuestions,
};