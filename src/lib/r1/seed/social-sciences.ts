import { q, sk, st, impossible, type R1SeedDomain } from './types.ts';

const hisSkills = [
  sk('his-ancient-history', 'Ancient History', 'Early civilisations and their legacies.', 1, 1),
  sk('his-medieval', 'Medieval History', 'Feudalism, faith and the Middle Ages.', 1, 2),
  sk('his-modern-history', 'Modern History', 'Revolutions, industry and nation-states.', 2, 1),
  sk('his-world-wars', 'The World Wars', 'Causes, conduct and consequences of 1914�1945.', 2, 2),
  sk('his-cold-war', 'The Cold War', 'Superpower rivalry and the post-1945 world.', 3, 1),
  sk('his-source-analysis', 'Source Analysis', 'Reading and evaluating historical evidence.', 3, 2),
  sk('his-causation', 'Causation & Interpretation', 'Causes, contingency and historiographical views.', 4, 1),
  sk('his-heritage', 'Heritage & Public History', 'Memory, museums and how history is used.', 4, 2),
];

const hisQuestions = [
  // ���� Ancient History ����������������������������������������������������������������������������������������������������������������
  q('his-ancient-history', 1, 'Ancient Egypt was centred on which river?', ['The Nile', 'The Tigris', 'The Amazon', 'The Danube'], 0, 'Egyptian civilisation flourished along the Nile.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-ancient-history', 2, 'Roman law and engineering were preserved and spread across:', ['The Mediterranean world', 'Only Italy', 'Only Britain', 'The Americas'], 0, 'Rome\'s reach defined the ancient Mediterranean.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-ancient-history', 3, 'Cuneiform writing was developed by:', ['Mesopotamian scribes', 'Roman emperors', 'Greek poets', 'Viking traders'], 0, 'Mesopotamia produced the first cuneiform scripts.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-ancient-history', 4, 'The fall of the Western Roman Empire is traditionally dated to:', ['476 CE', '1066 CE', '27 BCE', '1453 CE'], 0, '476 CE marks the conventional end of the West.', { knowledge: 1, memory: 0.8 }, 35),
  q('his-ancient-history', 5, 'A historian argues Rome fell because of economic decline, not barbarian invasions. This is:', ['A historical interpretation, not a fact', 'A proven fact', 'A myth', 'Unimportant'], 0, 'Causes of Rome\'s fall remain interpretive.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Medieval History ��������������������������������������������������������������������������������������������������������������
  q('his-medieval', 1, 'Feudalism was organised around:', ['Loyalty and land for service', 'Cash markets', 'Democratic votes', 'Factory work'], 0, 'Feudal bonds tied land to service.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-medieval', 2, 'The Crusades were:', ['Religious military expeditions', 'Trading voyages', 'Scientific congresses', 'Farming reforms'], 0, 'Crusades were armed pilgrimages/wars.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-medieval', 3, 'The Black Death primarily spread:', ['Along trade routes', 'By letter', 'By radio', 'By rail'], 0, 'Trade networks carried plague.', { knowledge: 1, reasoning: 1 }, 40),
  q('his-medieval', 4, 'The Black Death most directly weakened:', ['The feudal labour system', 'The Church entirely', 'Trade routes', 'Monarchies'], 0, 'Labour shortage shifted power to peasants.', { reasoning: 1, knowledge: 1 }, 45),
  q('his-medieval', 5, 'A medieval chronicle claims a plague was divine punishment. A modern historian treating this literally would:', ['Confuse a worldview with an explanation', 'Be correct', 'Prove science', 'Solve it'], 0, 'Sources reflect contemporary worldviews.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Modern History ������������������������������������������������������������������������������������������������������������������
  q('his-modern-history', 1, 'The Industrial Revolution began in:', ['Britain', 'China', 'Brazil', 'Australia'], 0, 'Industrialisation first took root in Britain.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-modern-history', 2, 'The French Revolution of 1789 overthrew:', ['The monarchy', 'The empire of Japan', 'The Roman senate', 'The caliphate'], 0, '1789 ended Bourbon absolutism.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-modern-history', 3, 'The steam engine transformed industry by:', ['Providing reliable power anywhere', 'Printing books', 'Mapping oceans', 'Spinning thread only'], 0, 'Steam decoupled power from water sites.', { knowledge: 1, reasoning: 1 }, 40),
  q('his-modern-history', 4, 'A factory owner says machines raised wages, while a worker says they destroyed craft jobs. Both can be true because:', ['Industrialisation created winners and losers simultaneously', 'One is lying', 'History is irrelevant', 'Facts are opinions'], 0, 'Structural change redistributes outcomes.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  q('his-modern-history', 5, 'The invention of the printing press most directly:', ['Spread ideas faster and wider', 'Built railroads', 'Defeated empires', 'Created nations'], 0, 'Print amplified the spread of ideas.', { knowledge: 1, reasoning: 1 }, 40),
  // ���� The World Wars ������������������������������������������������������������������������������������������������������������������
  q('his-world-wars', 1, 'World War I began in:', ['1914', '1918', '1939', '1900'], 0, 'The Great War started in 1914.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-world-wars', 2, 'The Treaty of Versailles:', ['Imposed harsh terms on Germany', 'United Europe', 'Freed all colonies', 'Ended the Cold War'], 0, 'Versailles punished Germany heavily.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-world-wars', 3, 'World War II began with the invasion of:', ['Poland', 'France', 'Britain', 'Greece'], 0, 'The 1939 invasion of Poland opened WWII.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-world-wars', 4, 'Historians debate whether Versailles caused WWII because:', ['Multiple factors interacted, not just the treaty', 'It was irrelevant', 'Only Germany decided', 'History is simple'], 0, 'Causation in 1939 is multi-factor.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  q('his-world-wars', 5, 'D-Day (1944) was significant because it:', ['Opened the Western front in Europe', 'Ended all war instantly', 'Started the war', 'Was a peace treaty'], 0, 'Normandy opened a second major front.', { knowledge: 1, memory: 0.8 }, 35),
  // ���� The Cold War ����������������������������������������������������������������������������������������������������������������������
  q('his-cold-war', 1, 'The Cold War was mainly between:', ['The USA and the USSR', 'France and Britain', 'China and Japan', 'Rome and Carthage'], 0, 'US�Soviet rivalry defined it.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-cold-war', 2, 'The Berlin Wall symbolised:', ['Division between blocs', 'Unity', 'Trade', 'Art'], 0, 'The Wall split East from West Berlin.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-cold-war', 3, 'The Cuban Missile Crisis was resolved by:', ['Negotiated withdrawal of missiles', 'Nuclear war', 'Invasion only', 'Time alone'], 0, 'Diplomacy ended the standoff.', { knowledge: 1, memory: 0.8 }, 35),
  q('his-cold-war', 4, 'The Cold War was called "cold" because:', ['No direct superpower war occurred', 'It was icy', 'It ended fast', 'It was secret only'], 0, 'Proxy conflicts avoided direct war.', { reasoning: 1, knowledge: 1 }, 40),
  q('his-cold-war', 5, 'A historian argues deterrence prevented WWIII; another says luck did. The disagreement is about:', ['Whether nuclear deterrence worked', 'The date of 1945', 'The Berlin Wall\'s height', 'Nothing'], 0, 'Counterfactual causation is debated.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Source Analysis ����������������������������������������������������������������������������������������������������������������
  q('his-source-analysis', 1, 'A primary source is:', ['Created at the time being studied', 'Written much later', 'Always a painting', 'A textbook'], 0, 'Primary sources are contemporary.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-source-analysis', 2, 'A general\'s memoir about a battle he lost is likely:', ['Self-serving in parts', 'Perfectly neutral', 'A primary fact', 'Useless'], 0, 'Memoirs serve the author\'s interests.', { reasoning: 1, knowledge: 1 }, 40),
  q('his-source-analysis', 3, 'Corroboration means:', ['Multiple sources agreeing', 'One famous source', 'A date check', 'A translation'], 0, 'Corroboration strengthens evidence.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-source-analysis', 4, 'A diary written in 1944 about 1944 is:', ['A primary source', 'A secondary source', 'A forgery', 'A census'], 0, 'Contemporary diaries are primary.', { knowledge: 1, reasoning: 1 }, 35),
  q('his-source-analysis', 5, 'Two independent diaries from different towns describe the same riot with the same details. The evidence is:', ['Stronger through corroboration', 'Weakened', 'Irrelevant', 'Fake'], 0, 'Independent agreement raises confidence.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Causation & Interpretation ������������������������������������������������������������������������������������������
  q('his-causation', 1, 'Historical causation asks:', ['Why events happened', 'When events happened', 'Where events happened', 'Who wrote about them'], 0, 'Causation explains change.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('his-causation', 2, 'Contingency means events could have:', ['Gone differently', 'Only one way', 'No causes', 'No dates'], 0, 'Contingency highlights alternate paths.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-causation', 3, 'Historiography is:', ['The study of how historians interpret', 'The writing of calendars', 'A museum method', 'An archaeology tool'], 0, 'Historiography studies historical writing.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-causation', 4, 'A revolution has economic, political and cultural causes. Explaining it with only economics is:', ['An incomplete interpretation', 'The only truth', 'A primary source', 'A date'], 0, 'Multi-causal explanations are richer.', { reasoning: 1, knowledge: 1 }, 45),
  q('his-causation', 5, 'Two textbooks explain the same revolution differently. This difference most likely reflects:', ['Different interpretations and emphases', 'One is lying', 'Poor printing', 'Missing pages'], 0, 'Interpretation varies legitimately.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Heritage & Public History ��������������������������������������������������������������������������������������������
  q('his-heritage', 1, 'A museum\'s job includes:', ['Preserving and interpreting objects', 'Selling antiques', 'Writing laws', 'Designing parks'], 0, 'Museums preserve and interpret.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-heritage', 2, 'A commemorative statue can be controversial because:', ['It encodes particular values', 'It is old', 'It is bronze', 'It is outdoors'], 0, 'Monuments carry contested meaning.', { reasoning: 1, knowledge: 1 }, 40),
  q('his-heritage', 3, 'Oral history captures:', ['People\'s memories and accounts', 'Written laws', 'Coins', 'Maps'], 0, 'Oral history preserves lived memory.', { knowledge: 1, memory: 0.8 }, 30),
  q('his-heritage', 4, 'A country rewrites its textbooks to glorify its past. This is:', ['The politicisation of history', 'Objectivity', 'Heritage law', 'Archaeology'], 0, 'History can be weaponised.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('his-heritage', 'A town must decide the future of a factory district residents associate with hardship. Construct the heritage evaluation: whose history counts, the economic and cultural trade-offs, the decision process that is legitimate, and a concrete preservation-or-redevelopment plan with its criteria for success.', 'A complete answer treats heritage as multivocal (whose history counts, including workers\' memories), quantifies the economic and cultural trade-offs, proposes a legitimate participatory decision process, and ends with a concrete plan (adaptive reuse, commemoration, or redevelopment) with explicit success criteria.', 'interpretive-judgement-and-participatory-decision-making', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const history: R1SeedDomain = {
  slug: 'history',
  stages: [
    st(1, 'Deep Past', 'Ancient and medieval worlds.'),
    st(2, 'The Modern Turn', 'Revolution, industry and the World Wars.'),
    st(3, 'Recent World', 'The Cold War and beyond.'),
    st(4, 'Doing History', 'Sources, causation and heritage.'),
  ],
  skills: hisSkills,
  questions: hisQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const polSkills = [
  sk('pol-systems', 'Political Systems', 'Democracy, autocracy and regime types.', 1, 1),
  sk('pol-constitutions', 'Constitutions & Law', 'Constitutions, separation of powers and rights.', 1, 2),
  sk('pol-elections', 'Elections & Parties', 'Voting systems, parties and representation.', 2, 1),
  sk('pol-institutions', 'Government Institutions', 'Legislatures, executives and judiciaries.', 2, 2),
  sk('pol-public-policy', 'Public Policy', 'Policymaking, implementation and evaluation.', 3, 1),
  sk('pol-international', 'International Relations', 'States, power and international institutions.', 3, 2),
  sk('pol-political-ideology', 'Political Ideologies', 'Liberalism, conservatism, socialism and beyond.', 4, 1),
  sk('pol-civic', 'Civic Engagement', 'Participation, citizenship and civil society.', 4, 2),
];

const polQuestions = [
  // ���� Political Systems ������������������������������������������������������������������������������������������������������������
  q('pol-systems', 1, 'In a democracy, power ultimately rests with:', ['The people', 'The military', 'The clergy', 'The wealthy'], 0, 'Popular sovereignty defines democracy.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-systems', 2, 'An autocracy concentrates power in:', ['One ruler or small group', 'All citizens', 'The courts', 'The media'], 0, 'Autocracy centralises power.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-systems', 3, 'A key feature of democracy is:', ['Free and fair elections', 'No parties', 'One newspaper', 'No courts'], 0, 'Contested elections mark democracies.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('pol-systems', 4, 'A leader cancels elections but claims to represent the people. This regime is:', ['Autocratic despite the claim', 'Fully democratic', 'A monarchy', 'A federation'], 0, 'Claims do not make a democracy.', { reasoning: 1, knowledge: 1 }, 40),
  q('pol-systems', 5, 'A regime holds elections but jails opposition candidates. Most political scientists classify it as:', ['Electoral autocracy', 'Full democracy', 'Anarchy', 'Theocracy'], 0, 'Competition must be real.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Constitutions & Law ��������������������������������������������������������������������������������������������������������
  q('pol-constitutions', 1, 'A constitution:', ['Sets the rules of government', 'Names all citizens', 'Sets taxes only', 'Writes laws daily'], 0, 'Constitutions frame the state.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-constitutions', 2, 'Separation of powers divides government into:', ['Legislative, executive and judicial', 'Two branches', 'One branch', 'Five regions'], 0, 'Tripartite division checks power.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-constitutions', 3, 'A bill of rights protects:', ['Individual freedoms from the state', 'Only officials', 'Only property', 'Only courts'], 0, 'Rights limit state power.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('pol-constitutions', 4, 'Judicial review lets courts:', ['Strike down unconstitutional acts', 'Write budgets', 'Command armies', 'Call elections'], 0, 'Review checks legislation against the constitution.', { knowledge: 1, memory: 0.8 }, 35),
  q('pol-constitutions', 5, 'A government claims a law is constitutional; a court rules it is not. The conflict is about:', ['Who interprets the constitution authoritatively', 'Who collects taxes', 'Which city is capital', 'Nothing'], 0, 'Interpretive authority is the crux.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Elections & Parties ��������������������������������������������������������������������������������������������������������
  q('pol-elections', 1, 'Proportional representation allocates seats:', ['In proportion to votes', 'By district winner only', 'By lottery', 'By age'], 0, 'PR matches seats to vote share.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-elections', 2, 'First-past-the-post means:', ['The top candidate wins each district', 'Two rounds are held', 'No one wins', 'Coalitions always form'], 0, 'FPTP awards plurality winners.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-elections', 3, 'Political parties exist to:', ['Organise competing policy platforms', 'Run the courts', 'Print money', 'Draft constitutions'], 0, 'Parties structure competition.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('pol-elections', 4, 'A party wins 45% of votes and all 100 seats. This reflects:', ['A disproportional system', 'Perfect fairness', 'No system', 'A lottery'], 0, 'Winner-take-all inflates majorities.', { reasoning: 1, knowledge: 1 }, 45),
  q('pol-elections', 5, 'In a PR system, a 10% party wins 10 of 100 seats. Adding a 5% threshold would:', ['Deny seats to parties under 5%', 'Guarantee them seats', 'Double their seats', 'Do nothing'], 0, 'Thresholds filter small parties.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Government Institutions ������������������������������������������������������������������������������������������������
  q('pol-institutions', 1, 'The legislature\'s core job is:', ['Making laws', 'Judging cases', 'Commanding armies', 'Printing money'], 0, 'Legislatures enact law.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-institutions', 2, 'The executive implements:', ['Laws and policy', 'Only elections', 'Only verdicts', 'Only budgets'], 0, 'Executives govern and administer.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('pol-institutions', 3, 'An independent judiciary:', ['Judges impartially, free from pressure', 'Follows the ruler', 'Makes laws', 'Runs elections'], 0, 'Independence protects justice.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-institutions', 4, 'A parliament refuses to pass the executive\'s budget. This is:', ['A normal check and balance', 'A revolution', 'Anarchy', 'A war'], 0, 'Conflict between branches is by design.', { reasoning: 1, knowledge: 1 }, 40),
  q('pol-institutions', 5, 'A president orders courts to convict opponents. The structural damage is:', ['Judicial independence is destroyed', 'Faster justice', 'No effect', 'Lower taxes'], 0, 'Executive pressure corrupts the judiciary.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Public Policy ��������������������������������������������������������������������������������������������������������������������
  q('pol-public-policy', 1, 'The policy cycle begins with:', ['Problem identification', 'Voting', 'Implementation only', 'Repeal'], 0, 'Problems precede solutions.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-public-policy', 2, 'Regulation is:', ['A rule enforced by government', 'A private contract', 'A campaign', 'A census'], 0, 'Regulation constrains behaviour by law.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('pol-public-policy', 3, 'Policy evaluation asks:', ['Did the policy achieve its goals?', 'Who campaigned?', 'Which party won?', 'When did it start?'], 0, 'Evaluation checks effectiveness.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('pol-public-policy', 4, 'A smoking ban aims to:', ['Protect public health as a public good', 'Raise taxes only', 'Reward smokers', 'Reduce trade'], 0, 'Health externalities justify bans.', { reasoning: 1, knowledge: 1 }, 40),
  q('pol-public-policy', 5, 'A policy works in one city but fails in another. The most likely explanation is:', ['Different local conditions', 'The policy is fake', 'Politics ended', 'No one voted'], 0, 'Context shapes policy outcomes.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� International Relations ������������������������������������������������������������������������������������������������
  q('pol-international', 1, 'Sovereignty means a state:', ['Governs itself without external interference', 'Always obeys others', 'Has no borders', 'Only trades'], 0, 'Sovereignty is self-rule.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-international', 2, 'The UN primarily exists to:', ['Maintain international peace', 'Set all taxes', 'Rule all states', 'Abolish borders'], 0, 'Peace and cooperation define the UN.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('pol-international', 3, 'A treaty is:', ['A binding agreement between states', 'A domestic law', 'A speech', 'A budget'], 0, 'Treaties bind states by consent.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-international', 4, 'Sanctions are used to:', ['Pressure a state without war', 'End all trade forever', 'Fund the UN', 'Hold elections'], 0, 'Sanctions are coercive diplomacy.', { knowledge: 1, reasoning: 1 }, 35),
  q('pol-international', 5, 'A powerful state vetoes a UN resolution its allies want. This shows:', ['Great-power interests shape international bodies', 'The UN is perfect', 'Votes are random', 'No politics'], 0, 'Power shapes institutions.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Political Ideologies ������������������������������������������������������������������������������������������������������
  q('pol-political-ideology', 1, 'Liberalism emphasises:', ['Individual liberty and rights', 'Absolute monarchy', 'State ownership of all', 'Military rule'], 0, 'Liberal thought centres on liberty.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-political-ideology', 2, 'Conservatism values:', ['Tradition and stability', 'Constant revolution', 'Pure reason only', 'Anarchy'], 0, 'Conservatism prizes continuity.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-political-ideology', 3, 'Socialism prioritises:', ['Economic equality and collective ownership', 'Private monopoly', 'Feudal titles', 'Divine rule'], 0, 'Socialism stresses equality.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-political-ideology', 4, 'Two parties both claim "freedom" while proposing opposite policies. This shows:', ['Ideologies are contested and contextual', 'One is lying', 'Words have no meaning', 'Politics is simple'], 0, 'Concepts are interpreted differently.', { reasoning: 1, knowledge: 1 }, 40),
  q('pol-political-ideology', 5, 'A party once championed free trade, now supports tariffs after factory closures. The change reflects:', ['Ideology adapting to political pressures', 'Betrayal only', 'Randomness', 'A court order'], 0, 'Ideologies shift with conditions.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Civic Engagement ��������������������������������������������������������������������������������������������������������������
  q('pol-civic', 1, 'Voting is a form of:', ['Political participation', 'Tax evasion', 'Judicial review', 'Diplomacy'], 0, 'Voting engages citizens in governance.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('pol-civic', 2, 'Civil society includes:', ['NGOs, unions and community groups', 'Only armies', 'Only courts', 'Only parliaments'], 0, 'Civil society sits outside the state.', { knowledge: 1, memory: 0.8 }, 30),
  q('pol-civic', 3, 'A protest is:', ['A lawful expression of dissent', 'Always illegal', 'A census', 'A treaty'], 0, 'Protest expresses political voice.', { knowledge: 1, reasoning: 1 }, 30),
  q('pol-civic', 4, 'A citizen complains online but never votes. The strongest criticism is:', ['Complaining without participation is passive', 'Voting is useless', 'Online speech is illegal', 'No criticism'], 0, 'Participation compounds voice.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('pol-civic', 'A government restricts NGO activity. Analyse this through institutional theory: the plausible public-interest justifications, the design features that distinguish legitimate regulation from suppression, the accountability mechanisms available to citizens, and the empirical evidence you would demand before accepting either interpretation.', 'A complete answer explores both interpretations with institutional theory, identifies design features that distinguish legitimate regulation from suppression (generality of application, due process, independent review), lists accountability mechanisms (courts, elections, media, civil society), and specifies the empirical evidence that would discriminate between the interpretations.', 'institutional-analysis-and-evidence-standards', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const politicalScience: R1SeedDomain = {
  slug: 'political-science-and-civics',
  stages: [
    st(1, 'Regimes & Rules', 'Systems and constitutions.'),
    st(2, 'Politics in Practice', 'Elections, parties and institutions.'),
    st(3, 'Policy & World', 'Policy and international relations.'),
    st(4, 'Ideas & Citizens', 'Ideologies and civic life.'),
  ],
  skills: polSkills,
  questions: polQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const lawSkills = [
  sk('law-legal-systems', 'Legal Systems', 'Common law, civil law and legal sources.', 1, 1),
  sk('law-constitutional', 'Constitutional Law', 'Structure, rights and judicial review.', 1, 2),
  sk('law-criminal', 'Criminal Law', 'Offences, defences and procedure.', 2, 1),
  sk('law-contract', 'Contract Law', 'Agreement, consideration and breach.', 2, 2),
  sk('law-tort', 'Tort Law', 'Negligence, duty and damages.', 3, 1),
  sk('law-property', 'Property & Land Law', 'Ownership, leases and land rights.', 3, 2),
  sk('law-international', 'International Law', 'Treaties, human rights and the ICJ.', 4, 1),
  sk('law-legal-reasoning', 'Legal Reasoning & Ethics', 'Precedent, interpretation and professional duty.', 4, 2),
];

const lawQuestions = [
  // ���� Legal Systems ��������������������������������������������������������������������������������������������������������������������
  q('law-legal-systems', 1, 'Common law is built on:', ['Judicial precedent', 'Only statutes', 'Only custom', 'Religious text'], 0, 'Precedent drives common law.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-legal-systems', 2, 'A statute is:', ['A law passed by a legislature', 'A court decision', 'A contract', 'A police report'], 0, 'Statutes are enacted law.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-legal-systems', 3, 'Stare decisis means:', ['Following prior rulings', 'Starting fresh', 'Ignoring courts', 'Writing statutes'], 0, 'Precedent binds later cases.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-legal-systems', 4, 'A judge creates new law where none exists. In common law systems this is:', ['Normal through precedent', 'Impossible', 'Always illegal', 'A statute'], 0, 'Common law grows through decisions.', { reasoning: 1, knowledge: 1 }, 40),
  q('law-legal-systems', 5, 'Two courts in the same hierarchy decide similar cases differently. The doctrine resolving this is:', ['The higher court\'s ruling binds', 'The newer always wins', 'Both stand forever', 'No resolution'], 0, 'Hierarchy settles conflicts.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Constitutional Law ����������������������������������������������������������������������������������������������������������
  q('law-constitutional', 1, 'Constitutional law governs:', ['The state\'s structure and powers', 'Only traffic', 'Only contracts', 'Only marriages'], 0, 'Constitutional law frames the state.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-constitutional', 2, 'Judicial review allows courts to:', ['Test laws against the constitution', 'Write new statutes', 'Conduct elections', 'Tax citizens'], 0, 'Review checks constitutionality.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-constitutional', 3, 'A constitution limits government power through:', ['Enumerated powers and rights', 'Unlimited powers', 'Secret courts', 'No courts'], 0, 'Constitutions constrain the state.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('law-constitutional', 4, 'A law bans all political criticism. The constitutional question is:', ['Whether it infringes protected speech', 'Whether it is short', 'Who wrote it', 'Its colour'], 0, 'Rights claims frame the issue.', { reasoning: 1, knowledge: 1 }, 40),
  q('law-constitutional', 5, 'A court strikes down a popular law. Critics call it undemocratic because:', ['Elected will is overridden', 'Courts are perfect', 'Laws are random', 'No issue exists'], 0, 'Review and democracy tension is classic.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Criminal Law ����������������������������������������������������������������������������������������������������������������������
  q('law-criminal', 1, 'Mens rea is:', ['The guilty mind', 'The guilty act', 'The evidence', 'The sentence'], 0, 'Criminal liability needs intent.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-criminal', 2, 'Actus reus is:', ['The guilty act', 'The guilty mind', 'The verdict', 'The appeal'], 0, 'Conduct plus intent define crime.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-criminal', 3, 'Self-defence is a:', ['Justification defence', 'Plea bargain', 'Verdict', 'Statute'], 0, 'Defences excuse or justify acts.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('law-criminal', 4, 'A person breaks a window to save a child from a fire. The best defence is:', ['Necessity', 'Manslaughter', 'Insanity', 'Duress'], 0, 'Necessity excuses lesser harm.', { reasoning: 1, knowledge: 1 }, 40),
  q('law-criminal', 5, 'A defendant caused harm without intending it and without recklessness. Most systems require:', ['Culpability for criminal conviction', 'No proof', 'A fine only', 'A civil suit only'], 0, 'Blameworthiness is central.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Contract Law ����������������������������������������������������������������������������������������������������������������������
  q('law-contract', 1, 'A valid contract needs:', ['Offer, acceptance and consideration', 'A witness only', 'A signature only', 'A notary'], 0, 'Formation requires the core elements.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-contract', 2, 'Consideration is:', ['Something of value exchanged', 'A promise to donate', 'A court fee', 'A license'], 0, 'Bargained-for value sustains contracts.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-contract', 3, 'A contract signed under threat is:', ['Voidable for duress', 'Always valid', 'A crime', 'A statute'], 0, 'Duress undermines consent.', { knowledge: 1, reasoning: 1 }, 35),
  q('law-contract', 4, 'A builder does extra work without a written change order, then bills for it. The dispute turns on:', ['Whether the parties agreed to the extra work', 'The invoice colour', 'The site address', 'Nothing'], 0, 'Agreement is the touchstone.', { reasoning: 1, knowledge: 1 }, 45),
  q('law-contract', 5, 'A party breaches and the other sues. The usual remedy is:', ['Damages placing the victim where performance would', 'Imprisonment', 'A fine to the state', 'A new law'], 0, 'Expectation damages restore the bargain.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Tort Law ������������������������������������������������������������������������������������������������������������������������������
  q('law-tort', 1, 'Negligence requires:', ['Duty, breach, causation and damage', 'Intent only', 'A statute', 'A witness'], 0, 'The four elements define negligence.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-tort', 2, 'The reasonable person standard asks:', ['What a prudent person would do', 'What the victim wants', 'What the law says exactly', 'Nothing'], 0, 'Objectivity anchors duty.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-tort', 3, 'A store owner must warn customers about:', ['Hazards they cannot reasonably see', 'Everything', 'Nothing', 'Only prices'], 0, 'Foreseeable dangers need warning.', { reasoning: 1, knowledge: 1 }, 35),
  q('law-tort', 4, 'A driver texts and hits a cyclist. The key breach is:', ['Falling below the standard of care', 'Owning a phone', 'Being insured', 'Driving at all'], 0, 'Distraction breaches the duty of care.', { reasoning: 1, knowledge: 1 }, 40),
  q('law-tort', 5, 'A cyclist without a helmet is hit and injured. The defendant argues the helmet would have reduced injury. This is:', ['Contributory or comparative fault', 'A contract issue', 'A statute', 'Irrelevant'], 0, 'Victim fault may reduce damages.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Property & Land Law ��������������������������������������������������������������������������������������������������������
  q('law-property', 1, 'Ownership gives the right to:', ['Possess, use and dispose of property', 'Take others\' property', 'Ignore taxes', 'No rights'], 0, 'Ownership bundles property rights.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-property', 2, 'A lease grants a tenant:', ['Possession for a term', 'Full ownership', 'The freehold', 'The title'], 0, 'Leases transfer possession, not title.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-property', 3, 'Adverse possession can:', ['Transfer title after long open possession', 'Cancel leases', 'Create statutes', 'End courts'], 0, 'Long possession may ripen into title.', { knowledge: 1, memory: 0.8 }, 35),
  q('law-property', 4, 'A neighbour builds a fence 1 m onto your land. The legal issue is:', ['Trespass on your land rights', 'The fence colour', 'The fence height', 'Nothing'], 0, 'Encroachment violates boundaries.', { reasoning: 1, knowledge: 1 }, 40),
  q('law-property', 5, 'A tenant installs expensive fixtures and wants compensation on leaving. The answer depends on:', ['The lease terms and fixture classification', 'The tenant\'s mood', 'The landlord\'s age', 'Nothing'], 0, 'Terms govern fixture treatment.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� International Law ������������������������������������������������������������������������������������������������������������
  q('law-international', 1, 'Treaties bind states through:', ['Consent', 'Force', 'Custom only', 'Courts alone'], 0, 'Pacta sunt servanda rests on consent.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-international', 2, 'Human rights law protects:', ['Individuals against state abuse', 'Only states', 'Only companies', 'Only diplomats'], 0, 'Human rights guard persons.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('law-international', 3, 'The ICJ settles disputes:', ['Between states', 'Between individuals', 'In domestic courts', 'By election'], 0, 'The ICJ is inter-state.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-international', 4, 'International law is often called weak because:', ['Enforcement depends on state consent', 'It is written', 'It is ancient', 'It is simple'], 0, 'No global police force exists.', { reasoning: 1, knowledge: 1 }, 40),
  q('law-international', 5, 'A state signs a human rights treaty then violates it. The most effective response is:', ['International pressure and accountability mechanisms', 'Nothing', 'War', 'Ignoring it'], 0, 'Multilateral pressure enforces norms.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Legal Reasoning & Ethics ����������������������������������������������������������������������������������������������
  q('law-legal-reasoning', 1, 'Precedent binds later courts through:', ['Ratio decidendi', 'Obiter dicta', 'Dicta only', 'Facts only'], 0, 'The ratio is the binding rule.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-legal-reasoning', 2, 'A lawyer\'s duty of confidentiality means:', ['Client secrets stay protected', 'Everything is public', 'Only the court may know', 'No duties'], 0, 'Confidentiality is core professional duty.', { knowledge: 1, memory: 0.8 }, 30),
  q('law-legal-reasoning', 3, 'A judge finds the statute\'s plain words absurd. The interpretive approach:', ['May look to purpose', 'Must ignore purpose', 'Is illegal', 'Ends the case'], 0, 'Purpose aids construction.', { reasoning: 1, knowledge: 1 }, 40),
  q('law-legal-reasoning', 4, 'A lawyer discovers a relevant precedent against their client. The ethical duty is:', ['Disclose it to the court', 'Hide it', 'Burn the file', 'Blame the client'], 0, 'Candour trumps advocacy.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('law-legal-reasoning', 'Two precedents conflict and the court chooses one. Construct the proper judicial reasoning: the doctrine for resolving conflict (hierarchy, chronology, distinguishing), the role of obiter versus ratio, and a model judgment explaining why one precedent governs. Identify the limits of formalist reasoning in this case.', 'A complete answer sets out the conflict-resolution doctrine (hierarchy of courts, later versus earlier authority, distinguishing on material facts), correctly separates ratio from obiter, produces a model judgment with the reasoning that governs, and identifies where formalist reasoning reaches its limits (values, policy, factual uncertainty).', 'legal-reasoning-and-judgment-construction', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const law: R1SeedDomain = {
  slug: 'law',
  stages: [
    st(1, 'Foundations', 'Legal systems and constitutional law.'),
    st(2, 'Core Private Law', 'Criminal, contract and tort.'),
    st(3, 'Property & World', 'Property and international law.'),
    st(4, 'Craft & Duty', 'Legal reasoning and professional ethics.'),
  ],
  skills: lawSkills,
  questions: lawQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const socSkills = [
  sk('soc-foundations', 'Sociological Foundations', 'Society, social structure and key concepts.', 1, 1),
  sk('soc-classics', 'Classical Sociological Theory', 'Durkheim, Marx and Weber.', 1, 2),
  sk('soc-socialisation', 'Socialisation & Identity', 'How people learn society and form selves.', 2, 1),
  sk('soc-stratification', 'Stratification & Inequality', 'Class, status, power and mobility.', 2, 2),
  sk('soc-institutions', 'Social Institutions', 'Family, education, religion and work.', 3, 1),
  sk('soc-deviance', 'Deviance & Social Control', 'Norms, crime and responses.', 3, 2),
  sk('soc-methods', 'Research Methods', 'Surveys, interviews and ethics.', 4, 1),
  sk('soc-global-society', 'Global Society & Social Change', 'Urbanisation, networks and change.', 4, 2),
];

const socQuestions = [
  // ���� Sociological Foundations ����������������������������������������������������������������������������������������������
  q('soc-foundations', 1, 'Sociology studies:', ['Human groups and social life', 'Only individuals', 'Only governments', 'Only cells'], 0, 'Sociology examines the social world.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-foundations', 2, 'Social structure refers to:', ['Patterned relationships in society', 'A building', 'A family tree', 'A law'], 0, 'Structure organises social life.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-foundations', 3, 'A norm is:', ['A shared rule of behaviour', 'A statistic', 'A law only', 'An opinion'], 0, 'Norms guide everyday conduct.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('soc-foundations', 4, 'An individual born into a large family in a village experiences:', ['Both society shaping and personal agency', 'Only freedom', 'Only constraint', 'Nothing'], 0, 'Structure and agency interact.', { reasoning: 1, knowledge: 1 }, 40),
  q('soc-foundations', 5, 'A social fact (Durkheim) is:', ['A way of acting external to the individual', 'A personal feeling', 'A census table', 'A law only'], 0, 'Social facts constrain from outside.', { knowledge: 1, memory: 0.8 }, 40),
  // ���� Classical Sociological Theory ������������������������������������������������������������������������������������
  q('soc-classics', 1, 'Durkheim studied:', ['Social solidarity and anomie', 'Class conflict only', 'Bureaucracy only', 'Markets only'], 0, 'Durkheim focused on cohesion.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-classics', 2, 'Marx analysed:', ['Class conflict and capitalism', 'Religious rituals', 'City planning', 'Family roles'], 0, 'Marx theorised class struggle.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-classics', 3, 'Weber emphasised:', ['Meaning, rationalisation and bureaucracy', 'Only economics', 'Only biology', 'Only religion'], 0, 'Weber studied meaning and rationalisation.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-classics', 4, 'Two sociologists explain the same protest: one cites inequality, the other culture. This shows:', ['Multiple valid theoretical lenses', 'One is wrong', 'Sociology is guessing', 'No difference'], 0, 'Theory pluralism enriches insight.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  q('soc-classics', 5, 'Durkheim found suicide rates varied with social integration. This demonstrates:', ['Social forces affect individual behaviour', 'Suicide is random', 'Biology decides', 'Nothing'], 0, 'Social currents shape personal acts.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Socialisation & Identity ����������������������������������������������������������������������������������������������
  q('soc-socialisation', 1, 'Socialisation is:', ['The process of learning society\'s norms', 'A birthday party', 'A census', 'A law'], 0, 'Socialisation transmits culture.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-socialisation', 2, 'The family is a primary agent of:', ['Early socialisation', 'Criminal law', 'Taxation', 'War'], 0, 'Families first teach norms.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('soc-socialisation', 3, 'Identity is largely:', ['Socially constructed', 'Pure biology', 'Fixed at birth', 'Invisible'], 0, 'Identities form in social contexts.', { knowledge: 1, reasoning: 1 }, 35),
  q('soc-socialisation', 4, 'A child raised by wolves-like isolation lacks language. This shows:', ['Social contact is essential to personhood', 'Biology is everything', 'Language is innate alone', 'Nothing'], 0, 'Humanity develops socially.', { reasoning: 1, knowledge: 1 }, 45),
  q('soc-socialisation', 5, 'A person changes accent and dress when moving between social worlds. This illustrates:', ['Situated identities and socialisation', 'Genetic change', 'Mental illness', 'Nothing'], 0, 'Identities shift with contexts.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Stratification & Inequality ����������������������������������������������������������������������������������������
  q('soc-stratification', 1, 'Social stratification means:', ['Hierarchical inequality in society', 'Equal society', 'One class', 'No classes'], 0, 'Stratification ranks social groups.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-stratification', 2, 'Social mobility measures:', ['Movement between positions', 'Car ownership', 'Urban growth', 'School size'], 0, 'Mobility tracks class movement.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('soc-stratification', 3, 'A child of factory workers becomes a lawyer. This is:', ['Upward mobility', 'Downward mobility', 'Caste', 'No change'], 0, 'Rising status is upward mobility.', { knowledge: 1, reasoning: 1 }, 35),
  q('soc-stratification', 4, 'Meritocracy claims outcomes follow effort. A sociologist would note:', ['Advantage is also inherited', 'Effort alone decides', 'No inequality exists', 'Nothing'], 0, 'Structures condition outcomes.', { reasoning: 1, knowledge: 1 }, 45),
  q('soc-stratification', 5, 'A society reports high inequality but most people see themselves as middle class. The sociologist explains this with:', ['Status perception lagging material position', 'Perfect perception', 'Fake data', 'Nothing'], 0, 'Subjective class diverges from objective.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Social Institutions ��������������������������������������������������������������������������������������������������������
  q('soc-institutions', 1, 'A social institution is:', ['A stable pattern meeting social needs', 'A random group', 'A building', 'A club'], 0, 'Institutions organise core functions.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-institutions', 2, 'The hidden curriculum in schools teaches:', ['Norms like punctuality and obedience', 'Only maths', 'Only science', 'Nothing'], 0, 'Schools socialise beyond content.', { knowledge: 1, memory: 0.8 }, 35),
  q('soc-institutions', 3, 'A family\'s economic function is:', ['Providing and pooling resources', 'Only love', 'Only laws', 'Only war'], 0, 'Families organise material life.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('soc-institutions', 4, 'Education credentials gate well-paid jobs even when skills are irrelevant. This critique points to:', ['Credentialism', 'Meritocracy', 'Equality', 'Facts'], 0, 'Credentials signal beyond skills.', { knowledge: 1, reasoning: 1 }, 40),
  q('soc-institutions', 5, 'A church, a school and a bank all grade people differently. This shows:', ['Institutions channel and rank lives', 'No patterns', 'Randomness', 'Nothing'], 0, 'Institutions shape life chances.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Deviance & Social Control ��������������������������������������������������������������������������������������������
  q('soc-deviance', 1, 'Deviance is:', ['Behaviour violating social norms', 'Crime only', 'Illness', 'Genius'], 0, 'Deviance breaks norms, not just laws.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-deviance', 2, 'Labelling theory argues:', ['Deviance is partly created by labels', 'Deviance is innate', 'Labels are irrelevant', 'Deviance is genetic'], 0, 'Reactions construct deviance.', { knowledge: 1, memory: 0.8 }, 35),
  q('soc-deviance', 3, 'Social control includes:', ['Norms, police and shaming', 'Only prisons', 'Only laws', 'Nothing'], 0, 'Control is formal and informal.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('soc-deviance', 4, 'An act is legal in one society and criminal in another. This shows:', ['Deviance is socially defined', 'Crime is universal', 'One society is right', 'No definition'], 0, 'Definitions vary by context.', { reasoning: 1, knowledge: 1 }, 40),
  q('soc-deviance', 5, 'A teenager tagged once as "troublemaker" increasingly acts the part. This illustrates:', ['A self-fulfilling label', 'Innate badness', 'Random chance', 'Nothing'], 0, 'Labels shape trajectories.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Research Methods ��������������������������������������������������������������������������������������������������������������
  q('soc-methods', 1, 'A survey gathers:', ['Standardised responses from many people', 'Deep life stories', 'Only numbers', 'Only images'], 0, 'Surveys quantify across samples.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-methods', 2, 'An interview explores:', ['Detailed meanings and experiences', 'Population averages', 'Trends', 'Maps'], 0, 'Interviews reach depth.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('soc-methods', 3, 'A representative sample:', ['Mirrors the studied population', 'Is any sample', 'Is the largest', 'Is the cheapest'], 0, 'Representativeness enables inference.', { knowledge: 1, reasoning: 1 }, 35),
  q('soc-methods', 4, 'Asking leading questions like "Don\'t you agree crime is rising?" biases:', ['The answers', 'The sample', 'The analysis software', 'Nothing'], 0, 'Question wording shapes data.', { reasoning: 1, knowledge: 1 }, 40),
  q('soc-methods', 5, 'A researcher pays respondents to answer quickly. The data quality risk is:', ['Careless, invalid responses', 'Perfect data', 'More depth', 'No risk'], 0, 'Incentives can corrupt responses.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Global Society & Social Change ����������������������������������������������������������������������������������
  q('soc-global-society', 1, 'Urbanisation is:', ['The growth of cities', 'Farm expansion', 'Population decline', 'Migration only'], 0, 'Urbanisation concentrates populations.', { knowledge: 1, memory: 0.8 }, 30),
  q('soc-global-society', 2, 'Globalisation intensifies:', ['Cross-border flows', 'Isolation', 'Self-sufficiency', 'Localism only'], 0, 'Globalisation links societies.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('soc-global-society', 3, 'Social media networks can:', ['Both connect and polarise communities', 'Only connect', 'Only divide', 'Do nothing'], 0, 'Digital ties cut both ways.', { reasoning: 1, knowledge: 1 }, 35),
  q('soc-global-society', 4, 'A factory town collapses when the plant moves abroad. The change driver is:', ['Economic globalisation', 'Local weather', 'Education', 'Religion'], 0, 'Offshoring restructures places.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('soc-global-society', 'A culture adopts global brands yet keeps local festivals. Analyse this as a case of cultural globalisation: the theories that explain hybridity, the evidence you would collect to distinguish hybridity from homogenisation, and the normative stakes of each interpretation.', 'A complete answer engages globalisation theories (homogenisation, hybridisation, glocalisation), designs evidence collection that could distinguish them (consumption practices, ritual continuity, identity discourse), and analyses the normative stakes of interpreting the case as either hybridity or disguised homogenisation.', 'theory-application-and-evidence-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const sociology: R1SeedDomain = {
  slug: 'sociology',
  stages: [
    st(1, 'Foundations', 'The sociological eye and classical theory.'),
    st(2, 'Self & Society', 'Socialisation, identity and inequality.'),
    st(3, 'Institutions & Order', 'Institutions, deviance and control.'),
    st(4, 'Studying & Changing Society', 'Methods, globalisation and change.'),
  ],
  skills: socSkills,
  questions: socQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const genSkills = [
  sk('gen-science-literacy', 'Scientific Literacy', 'Reading and reasoning about science claims.', 1, 1),
  sk('gen-geography', 'World Geography', 'Continents, countries, capitals and landmarks.', 1, 2),
  sk('gen-historical-literacy', 'Historical Literacy', 'Key events, figures and timelines.', 2, 1),
  sk('gen-economics-civics', 'Economics & Civics', 'How money, markets and governments work.', 2, 2),
  sk('gen-media-literacy', 'Media & Information Literacy', 'Evaluating news, sources and claims.', 3, 1),
  sk('gen-arts-culture', 'Arts & Culture', 'Art, music, literature and world cultures.', 3, 2),
  sk('gen-technology', 'Technology & the Digital World', 'How common technologies work.', 4, 1),
  sk('gen-ethics-reasoning', 'Ethics & Everyday Reasoning', 'Arguments, bias and moral questions.', 4, 2),
];

const genQuestions = [
  // ���� Scientific Literacy ��������������������������������������������������������������������������������������������������������
  q('gen-science-literacy', 1, 'Water boils at 100°C at:', ['Standard sea-level pressure', 'Any pressure', 'High altitude only', 'Never'], 0, 'Boiling point depends on pressure.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-science-literacy', 2, 'An experiment must be:', ['Repeatable and controlled', 'Expensive', 'Secret', 'Rushed'], 0, 'Reproducibility defines good science.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('gen-science-literacy', 3, 'A single study showing an effect is:', ['Not conclusive proof', 'Certain truth', 'A law', 'A theory'], 0, 'One study rarely settles questions.', { reasoning: 1, knowledge: 1 }, 40),
  q('gen-science-literacy', 4, 'A supplement claims to "boost immunity" with no trials. The best response is:', ['Ask for evidence', 'Buy it', 'Ignore all science', 'Believe the ad'], 0, 'Extraordinary claims need evidence.', { reasoning: 1, knowledge: 1 }, 40),
  q('gen-science-literacy', 5, 'A study of 20 people finds a huge benefit. A study of 20,000 finds a small benefit. The larger study is:', ['More reliable', 'Less reliable', 'Equal', 'Fake'], 0, 'Sample size strengthens inference.', { reasoning: 1, knowledge: 1, accuracy: 0.6 }, 45),
  // ���� World Geography ����������������������������������������������������������������������������������������������������������������
  q('gen-geography', 1, 'The largest ocean is:', ['The Pacific', 'The Atlantic', 'The Indian', 'The Arctic'], 0, 'The Pacific is the largest ocean.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-geography', 2, 'The Sahara is:', ['A desert in Africa', 'A mountain in Asia', 'A river in Europe', 'A sea'], 0, 'The Sahara spans North Africa.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-geography', 3, 'The capital of Japan is:', ['Tokyo', 'Seoul', 'Beijing', 'Bangkok'], 0, 'Tokyo is Japan\'s capital.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-geography', 4, 'Brazil is the largest country in:', ['South America', 'Africa', 'Europe', 'Oceania'], 0, 'Brazil dominates South America.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-geography', 5, 'A flight from London to New York travels:', ['West across the Atlantic', 'East across the Pacific', 'South over Africa', 'North over Asia'], 0, 'The Atlantic lies between them.', { reasoning: 1, knowledge: 1 }, 35),
  // ���� Historical Literacy ��������������������������������������������������������������������������������������������������������
  q('gen-historical-literacy', 1, 'The pyramids were built by:', ['Ancient Egyptians', 'Romans', 'Vikings', 'Aztecs'], 0, 'Pharaonic Egypt built the pyramids.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-historical-literacy', 2, 'World War II ended in:', ['1945', '1918', '1960', '1930'], 0, '1945 ended WWII.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-historical-literacy', 3, 'The moon landing occurred in:', ['1969', '1959', '1979', '1990'], 0, 'Apollo 11 landed in 1969.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-historical-literacy', 4, 'A city\'s founding date is disputed because:', ['Sources are scarce and conflicting', 'Cities have no history', 'Dates are invented', 'It is trivial'], 0, 'Evidence gaps leave room for debate.', { reasoning: 1, knowledge: 1 }, 40),
  q('gen-historical-literacy', 5, 'The Berlin Wall fell in:', ['1989', '1979', '1999', '1969'], 0, '1989 saw the Wall fall.', { knowledge: 1, memory: 0.8 }, 30),
  // ���� Economics & Civics ����������������������������������������������������������������������������������������������������������
  q('gen-economics-civics', 1, 'Inflation means:', ['Prices generally rise', 'Prices fall', 'Wages double', 'Money disappears'], 0, 'Inflation erodes money\'s value.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-economics-civics', 2, 'Taxes fund:', ['Public services', 'Only the military', 'Only roads', 'Nothing'], 0, 'Taxes finance public goods.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('gen-economics-civics', 3, 'A budget deficit means:', ['Spending exceeds revenue', 'Revenue exceeds spending', 'Balanced budget', 'No budget'], 0, 'Deficit = spending over income.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-economics-civics', 4, 'A local council builds a park with tax money. This is:', ['A public service decision', 'A private business', 'A bank loan', 'A crime'], 0, 'Local government provides services.', { reasoning: 1, knowledge: 1 }, 35),
  q('gen-economics-civics', 5, 'A country prints money rapidly to pay debts. The most likely result is:', ['High inflation', 'Higher savings', 'Cheaper goods', 'No change'], 0, 'Money printing fuels inflation.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Media & Information Literacy ��������������������������������������������������������������������������������������
  q('gen-media-literacy', 1, 'A headline with no source should be:', ['Treated with caution', 'Believed', 'Shared', 'Ignored always'], 0, 'Unverified claims need checking.', { knowledge: 1, reasoning: 1 }, 30),
  q('gen-media-literacy', 2, 'Fact-checking means:', ['Verifying claims against reliable sources', 'Agreeing', 'Sharing fast', 'Ignoring'], 0, 'Verification is the core skill.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-media-literacy', 3, 'A photo shared without context can:', ['Mislead viewers', 'Always tell truth', 'Prove everything', 'Be neutral always'], 0, 'Context changes meaning.', { reasoning: 1, knowledge: 1 }, 35),
  q('gen-media-literacy', 4, 'An ad disguised as news is:', ['Sponsored content needing disclosure', 'Real news', 'A public service', 'A fact'], 0, 'Disclosure distinguishes advertising.', { knowledge: 1, reasoning: 1 }, 40),
  q('gen-media-literacy', 5, 'A viral post quotes an expert out of context to attack a policy. The best response is:', ['Find the original quote and context', 'Share it', 'Believe it', 'Ignore expertise'], 0, 'Context restores meaning.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Arts & Culture ������������������������������������������������������������������������������������������������������������������
  q('gen-arts-culture', 1, 'The Mona Lisa was painted by:', ['Leonardo da Vinci', 'Picasso', 'Van Gogh', 'Monet'], 0, 'Da Vinci painted the Mona Lisa.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-arts-culture', 2, 'A symphony is usually performed by:', ['An orchestra', 'A choir only', 'A DJ', 'A band'], 0, 'Symphonies are orchestral works.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('gen-arts-culture', 3, 'A novel is:', ['A long fictional prose story', 'A poem', 'A play', 'An essay'], 0, 'Novels are extended fiction.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-arts-culture', 4, 'A painting that provokes outrage in one era is celebrated in another. This shows:', ['Taste is historically and culturally shaped', 'Art is fixed', 'Critics are wrong', 'Nothing'], 0, 'Canons shift with time.', { reasoning: 1, knowledge: 1 }, 40),
  q('gen-arts-culture', 5, 'A traditional festival fuses with global pop culture. This is:', ['Cultural hybridisation', 'Cultural death', 'Piracy', 'Isolation'], 0, 'Cultures evolve through contact.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Technology & the Digital World ����������������������������������������������������������������������������������
  q('gen-technology', 1, 'The cloud stores data on:', ['Remote servers', 'Floppy disks', 'Your head', 'Paper'], 0, 'Cloud = remote data centres.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-technology', 2, 'A strong password should be:', ['Long, unique and unpredictable', 'Short', 'Your name', '12345'], 0, 'Strength comes from entropy.', { knowledge: 1, reasoning: 1 }, 30),
  q('gen-technology', 3, 'Two-factor authentication adds:', ['A second verification step', 'A faster login', 'A second email', 'Free data'], 0, '2FA layers security.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-technology', 4, 'An app collects more data than it needs. The sensible response is:', ['Question and limit permissions', 'Accept everything', 'Uninstall all apps', 'Ignore privacy'], 0, 'Data minimisation protects users.', { reasoning: 1, knowledge: 1 }, 40),
  q('gen-technology', 5, 'A "free" service that collects your data is really:', ['Paying with data instead of money', 'Pure charity', 'Public service', 'Always safe'], 0, 'Free services monetise data.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Ethics & Everyday Reasoning ����������������������������������������������������������������������������������������
  q('gen-ethics-reasoning', 1, 'A premise is:', ['A claim used to support an argument', 'A conclusion only', 'A question', 'A fact'], 0, 'Premises ground arguments.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-ethics-reasoning', 2, 'An argument that attacks the person instead of the idea is:', ['An ad hominem fallacy', 'Strong logic', 'A premise', 'A proof'], 0, 'Personal attacks dodge the issue.', { knowledge: 1, memory: 0.8 }, 30),
  q('gen-ethics-reasoning', 3, 'A neighbour\'s dog barks at night. The ethical question is about:', ['Balancing noise with enjoyment', 'The dog\'s breed', 'The fence', 'Nothing'], 0, 'Rights and harms need weighing.', { reasoning: 1, knowledge: 1 }, 35),
  q('gen-ethics-reasoning', 4, 'A politician claims "everyone supports this law" with no poll. This is:', ['An unsupported generalisation', 'Solid proof', 'A premise', 'A fact'], 0, 'Unfounded general claims are weak.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('gen-ethics-reasoning', 'Two people argue past each other because they define \'fair\' differently. Reconstruct the argument: make each definition explicit, identify the empirical claims each side depends on, and design a resolution procedure that is legitimate to both. State what kind of question this is (normative, empirical, or conceptual).', 'A complete answer makes each definition of fairness explicit, separates the empirical claims from the normative ones, designs a resolution procedure both sides could accept (negotiation, adjudication, fair process), and correctly classifies the question type, including where it straddles categories.', 'conceptual-analysis-and-argument-reconstruction', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const generalKnowledge: R1SeedDomain = {
  slug: 'general-knowledge-and-interdisciplinary-studies',
  stages: [
    st(1, 'World & Science', 'Science and geography basics.'),
    st(2, 'Past & Systems', 'History, economics and civics.'),
    st(3, 'Media & Culture', 'Information literacy and the arts.'),
    st(4, 'Digital & Thought', 'Technology and everyday reasoning.'),
  ],
  skills: genSkills,
  questions: genQuestions,
};