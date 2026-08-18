import { q, sk, st, impossible, type R1SeedDomain } from './types.ts';

const arcSkills = [
  sk('arc-design-principles', 'Design Principles', 'Space, proportion, light and architectural ideas.', 1, 1),
  sk('arc-building-science', 'Building Science', 'Structures, materials and environmental performance.', 1, 2),
  sk('arc-drafting', 'Drafting & Representation', 'Plans, sections and architectural drawing.', 2, 1),
  sk('arc-historical', 'Architectural History', 'Styles, movements and landmark buildings.', 2, 2),
  sk('arc-programme', 'Programming & User Needs', 'Briefs, circulation and accessibility.', 3, 1),
  sk('arc-sustainability', 'Sustainable Design', 'Passive design, energy and materials.', 3, 2),
  sk('arc-interiors', 'Interiors & Detail', 'Materiality, detailing and interior space.', 4, 1),
  sk('arc-professional-practice', 'Professional Practice', 'Codes, contracts and construction delivery.', 4, 2),
];

const arcQuestions = [
  // ���� Design Principles ������������������������������������������������������������������������������������������������������������
  q('arc-design-principles', 1, 'Proportion in architecture refers to:', ['The ratio of parts to the whole', 'The budget', 'The site', 'The client'], 0, 'Proportion orders dimensions.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-design-principles', 2, 'Daylighting is primarily about:', ['Bringing natural light into spaces', 'Night lighting', 'Wall colour', 'Ceiling height'], 0, 'Daylight shapes architecture.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('arc-design-principles', 3, 'A building\'s massing refers to:', ['Its overall volume and form', 'Its weight', 'Its colour', 'Its age'], 0, 'Massing composes volumes.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-design-principles', 4, 'A room feels cramped though it meets code minimums. The likely cause is:', ['Poor proportions and circulation', 'Too much light', 'Too high a ceiling', 'Nothing'], 0, 'Dimension alone misses perception.', { reasoning: 1, knowledge: 1 }, 40),
  q('arc-design-principles', 5, 'An architect designs a grand lobby but a 1.5 m corridor to the offices. The flaw is:', ['Inequitable distribution of spatial quality', 'Too much lobby', 'Legal issues only', 'Nothing'], 0, 'Quality should flow through the plan.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Building Science ��������������������������������������������������������������������������������������������������������������
  q('arc-building-science', 1, 'A structure must primarily resist:', ['Gravity, wind and seismic loads', 'Noise', 'Paint', 'Sunlight'], 0, 'Structural loads define the frame.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-building-science', 2, 'Thermal insulation mainly:', ['Reduces heat flow through the envelope', 'Blocks light', 'Stops rain', 'Adds weight'], 0, 'Insulation slows heat transfer.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-building-science', 3, 'A vapour barrier is installed to:', ['Control moisture movement', 'Insulate', 'Reflect light', 'Vent air'], 0, 'Moisture control protects assemblies.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-building-science', 4, 'A wall shows dark stains low on the interior. The likely cause is:', ['Condensation from a cold, poorly insulated wall', 'Too much sun', 'Fresh paint', 'Nothing'], 0, 'Condensation marks cold surfaces.', { reasoning: 1, knowledge: 1 }, 45),
  q('arc-building-science', 5, 'A tall office tower sways noticeably in wind. The design response is:', ['Damping and stiffness tuning', 'More glass', 'A taller flagpole', 'Nothing'], 0, 'Dynamic performance needs engineering.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Drafting & Representation ��������������������������������������������������������������������������������������������
  q('arc-drafting', 1, 'A floor plan is:', ['A horizontal cut through a building', 'A vertical section', 'An elevation', 'A site photo'], 0, 'Plans cut horizontally.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-drafting', 2, 'An elevation shows:', ['The exterior face of a building', 'The roof from above', 'The interior layout', 'The foundation'], 0, 'Elevations are vertical views.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-drafting', 3, 'A section drawing reveals:', ['Internal construction and heights', 'The street view', 'The colour', 'The address'], 0, 'Sections cut vertically through space.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-drafting', 4, 'A stair drawn on plan shows more treads than expected for the floor height. The error is likely:', ['A misread floor-to-floor height', 'A real staircase', 'A new material', 'Nothing'], 0, 'Stair counts follow storey height.', { reasoning: 1, knowledge: 1 }, 40),
  q('arc-drafting', 5, 'A contractor builds a wall 200 mm from its drawn position. The likely document issue is:', ['Inconsistent dimensions or datum', 'The colour code', 'The title block', 'Nothing'], 0, 'Coherent dimensioning prevents errors.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Architectural History ����������������������������������������������������������������������������������������������������
  q('arc-historical', 1, 'The Parthenon belongs to:', ['Classical Greek architecture', 'Gothic', 'Modernism', 'Baroque'], 0, 'The Parthenon is Greek classical.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-historical', 2, 'Gothic cathedrals are known for:', ['Pointed arches and stained glass', 'Flat roofs', 'Concrete slabs', 'Steel frames'], 0, 'Gothic lifts through pointed forms.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-historical', 3, 'Modernism reacted against:', ['Ornament and historical revival', 'Concrete', 'Daylight', 'Structure'], 0, 'Modernism stripped ornament.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-historical', 4, 'A landmark building is beloved but inefficient. The preservation question is:', ['How to retrofit while keeping character', 'Whether to demolish first', 'Its colour', 'Nothing'], 0, 'Retrofit balances heritage and performance.', { reasoning: 1, knowledge: 1 }, 40),
  q('arc-historical', 5, 'A modernist architect rejected all ornament, yet ornament crept back into later work. The lesson is:', ['Style boundaries are porous over time', 'Modernism failed completely', 'Ornament is illegal', 'Nothing'], 0, 'Architectural movements evolve.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Programming & User Needs ����������������������������������������������������������������������������������������������
  q('arc-programme', 1, 'A building programme lists:', ['The required spaces and relationships', 'The budget only', 'The materials', 'The address'], 0, 'Programming defines need.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-programme', 2, 'Circulation planning organises:', ['Movement through the building', 'Water flow', 'Electricity', 'Noise'], 0, 'Circulation links spaces.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('arc-programme', 3, 'Accessibility means:', ['Designing for all users', 'Only ramps', 'Wide doors only', 'No stairs'], 0, 'Inclusive design serves everyone.', { knowledge: 1, reasoning: 1 }, 35),
  q('arc-programme', 4, 'A school is designed with no quiet spaces. The programme gap is:', ['Missing acoustic needs', 'Too many windows', 'A new gym', 'Nothing'], 0, 'Needs beyond rooms matter.', { reasoning: 1, knowledge: 1 }, 40),
  q('arc-programme', 5, 'A hospital\'s imaging suite is placed next to the children\'s ward. The flaw is:', ['Poor adjacency and noise control', 'Too much technology', 'Over-design', 'Nothing'], 0, 'Adjacency logic shapes performance.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Sustainable Design ����������������������������������������������������������������������������������������������������������
  q('arc-sustainability', 1, 'Passive solar design uses:', ['Building orientation and glazing', 'Only solar panels', 'Heavy machines', 'Wind only'], 0, 'Passive design harvests the sun.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-sustainability', 2, 'Thermal mass helps by:', ['Storing heat to smooth temperatures', 'Insulating', 'Reflecting light', 'Blocking wind'], 0, 'Mass buffers temperature swings.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-sustainability', 3, 'Green roofs reduce:', ['Stormwater runoff and heat gain', 'Window views', 'Ceiling heights', 'Lighting'], 0, 'Green roofs perform environmentally.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-sustainability', 4, 'A glass-heavy façade is stunning but overheats the offices. The design trade-off was:', ['Envelope performance versus aesthetics', 'Budget versus schedule', 'Noise versus views', 'Nothing'], 0, 'Glazing choices carry energy costs.', { reasoning: 1, knowledge: 1 }, 45),
  q('arc-sustainability', 5, 'A developer chooses the cheapest cladding that fails in 10 years. A lifecycle view would:', ['Compare lifetime cost and performance', 'Do the same', 'Demolish sooner', 'Nothing'], 0, 'Whole-life thinking beats first cost.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Interiors & Detail ����������������������������������������������������������������������������������������������������������
  q('arc-interiors', 1, 'Materiality in interiors refers to:', ['The textures and finishes used', 'The floor area', 'The lighting', 'The budget'], 0, 'Materials shape experience.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-interiors', 2, 'Acoustic comfort in a lecture hall requires:', ['Sound absorption and control', 'More windows', 'Higher ceilings', 'Brighter paint'], 0, 'Acoustics shape learning.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-interiors', 3, 'A detail drawing shows:', ['How components join', 'The site plan', 'The street', 'The furniture list'], 0, 'Details define junctions.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-interiors', 4, 'A restaurant echoes so loudly diners can\'t talk. The missing element was:', ['Acoustic design', 'Bigger tables', 'More lamps', 'Nothing'], 0, 'Hard surfaces amplify.', { reasoning: 1, knowledge: 1 }, 40),
  q('arc-interiors', 5, 'A beautiful stone floor becomes a slip hazard at the entrance. The oversight is:', ['Performance testing in real conditions', 'The stone\'s colour', 'The grout', 'Nothing'], 0, 'Safety and beauty must coexist.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Professional Practice ����������������������������������������������������������������������������������������������������
  q('arc-professional-practice', 1, 'Building codes exist to:', ['Protect health, safety and welfare', 'Raise costs', 'Limit creativity entirely', 'Speed construction'], 0, 'Codes set minimum protection.', { knowledge: 1, reasoning: 1 }, 30),
  q('arc-professional-practice', 2, 'A construction contract defines:', ['Scope, cost and schedule', 'Only the design', 'Only the fees', 'The city'], 0, 'Contracts govern delivery.', { knowledge: 1, memory: 0.8 }, 30),
  q('arc-professional-practice', 3, 'A contractor proposes cheaper materials than specified. The architect should:', ['Evaluate and approve or reject with reason', 'Accept blindly', 'Ignore it', 'Blame the client'], 0, 'Substitutions need professional judgement.', { reasoning: 1, knowledge: 1 }, 40),
  q('arc-professional-practice', 4, 'A client asks the architect to certify work they haven\'t visited. The ethical response is:', ['Decline and inspect', 'Certify anyway', 'Delay forever', 'Ignore it'], 0, 'Certification demands honesty.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  impossible('arc-professional-practice', 'A site error costs money and the client blames the drawings. Construct the professional response: the liability analysis (who owns the error), the documentation that matters, the communication strategy, and the process changes that prevent recurrence � with the ethical obligations at each step.', 'A complete answer analyses liability (standard of care, contract allocation, insurance), identifies the documentation that matters (drawing revisions, RFIs, correspondence), designs a communication strategy, proposes process changes (QA/QC, verification steps), and states the ethical obligations at each step.', 'professional-liability-and-ethical-practice', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const architecture: R1SeedDomain = {
  slug: 'architecture',
  stages: [
    st(1, 'Design Foundations', 'Design ideas and building science.'),
    st(2, 'Representation & History', 'Drawing and architectural heritage.'),
    st(3, 'Users & Environment', 'Programming and sustainable design.'),
    st(4, 'Practice', 'Interiors, detailing and delivery.'),
  ],
  skills: arcSkills,
  questions: arcQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const mcomSkills = [
  sk('mcom-communication-theory', 'Communication Theory', 'Models, encoding and communication processes.', 1, 1),
  sk('mcom-news-reporting', 'News Reporting', 'Gathering, verifying and writing news.', 1, 2),
  sk('mcom-media-writing', 'Media Writing', 'Style, structure and formats across media.', 2, 1),
  sk('mcom-visual-storytelling', 'Visual Storytelling', 'Photography, video and editing.', 2, 2),
  sk('mcom-media-ethics', 'Media Ethics & Law', 'Accuracy, privacy, defamation and regulation.', 3, 1),
  sk('mcom-public-relations', 'Public Relations', 'Audiences, messaging and crisis communication.', 3, 2),
  sk('mcom-digital-media', 'Digital & Social Media', 'Platforms, engagement and analytics.', 4, 1),
  sk('mcom-audience-analysis', 'Audience Analysis & Strategy', 'Research, metrics and campaign planning.', 4, 2),
];

const mcomQuestions = [
  // ���� Communication Theory ����������������������������������������������������������������������������������������������������
  q('mcom-communication-theory', 1, 'The sender in a communication model:', ['Encodes the message', 'Decodes it', 'Ignores it', 'Pays for it'], 0, 'Senders encode meaning.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-communication-theory', 2, 'Noise in communication is:', ['Anything distorting the message', 'Loud music only', 'A good message', 'Feedback'], 0, 'Noise disrupts transmission.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-communication-theory', 3, 'Feedback lets the sender:', ['Adjust the message', 'Stop communicating', 'Change the channel', 'End the medium'], 0, 'Feedback closes the loop.', { knowledge: 1, reasoning: 1 }, 35),
  q('mcom-communication-theory', 4, 'A receiver misreads sarcasm in a text. The problem is:', ['Lost non-verbal cues', 'Slow typing', 'Long words', 'Nothing'], 0, 'Text strips tone.', { reasoning: 1, knowledge: 1 }, 40),
  q('mcom-communication-theory', 5, 'A campaign message works in one culture and fails in another. The missing analysis was:', ['Cultural context of the audience', 'More ads', 'Better colours', 'Nothing'], 0, 'Meaning is culturally coded.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� News Reporting ������������������������������������������������������������������������������������������������������������������
  q('mcom-news-reporting', 1, 'A news lead should answer:', ['Who, what, when, where, why', 'Only the price', 'The weather', 'Nothing'], 0, 'Leads pack the essentials.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-news-reporting', 2, 'Verification means:', ['Checking facts before publishing', 'Writing fast', 'Deleting sources', 'Guessing'], 0, 'Verify or don\'t publish.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-news-reporting', 3, 'Attribution in journalism:', ['Credits sources', 'Adds opinion', 'Shortens stories', 'Hides facts'], 0, 'Sources need credit.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mcom-news-reporting', 4, 'A journalist reports an unverified claim as fact. The harm is:', ['Spreading misinformation', 'A longer story', 'Faster news', 'None'], 0, 'Unverified claims mislead.', { reasoning: 1, knowledge: 1 }, 40),
  q('mcom-news-reporting', 5, 'A reporter gets the same story from one source only. The best practice is:', ['Seek corroboration before publishing', 'Publish immediately', 'Drop the story', 'Blame the editor'], 0, 'Single-source stories need care.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Media Writing ��������������������������������������������������������������������������������������������������������������������
  q('mcom-media-writing', 1, 'The inverted pyramid puts:', ['The most important facts first', 'The ending first', 'The joke first', 'Nothing'], 0, 'Key facts lead.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-media-writing', 2, 'Active voice is preferred in news because it:', ['Is clear and direct', 'Is longer', 'Hides the actor', 'Sounds formal'], 0, 'Active voice clarifies.', { knowledge: 1, reasoning: 1 }, 35),
  q('mcom-media-writing', 3, 'A headline should be:', ['Accurate and concise', 'Vague', 'A joke always', 'Very long'], 0, 'Headlines compress truth.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mcom-media-writing', 4, 'A press release buried its key announcement in paragraph six. The flaw is:', ['Wrong structure for readers', 'Too short', 'Too honest', 'Nothing'], 0, 'Key facts belong early.', { reasoning: 1, knowledge: 1 }, 40),
  q('mcom-media-writing', 5, 'A story uses "experts say" with no named experts. The weakness is:', ['Anonymous, unverifiable authority', 'Too many quotes', 'Long paragraphs', 'Nothing'], 0, 'Vague sourcing weakens claims.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Visual Storytelling ��������������������������������������������������������������������������������������������������������
  q('mcom-visual-storytelling', 1, 'A camera\'s aperture controls:', ['Light entering the lens', 'The microphone', 'The screen', 'The battery'], 0, 'Aperture governs exposure.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-visual-storytelling', 2, 'Composition in a frame means:', ['How elements are arranged', 'The file size', 'The lens brand', 'The runtime'], 0, 'Composition guides the eye.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-visual-storytelling', 3, 'A jump cut in editing:', ['Skips abruptly between shots', 'Fades to black', 'Adds music', 'Adds text'], 0, 'Jump cuts break continuity.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-visual-storytelling', 4, 'A news photo is cropped to remove a police officer beating a protester. The ethical issue is:', ['Context is distorted', 'The photo is old', 'It is too sharp', 'Nothing'], 0, 'Editing can misrepresent events.', { reasoning: 1, knowledge: 1 }, 45),
  q('mcom-visual-storytelling', 5, 'A documentary uses sad music to push viewers to a verdict. The technique is:', ['Editorial manipulation', 'Objectivity', 'Verification', 'Attribution'], 0, 'Mood scoring steers opinion.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Media Ethics & Law ����������������������������������������������������������������������������������������������������������
  q('mcom-media-ethics', 1, 'Defamation is:', ['A false damaging statement', 'A compliment', 'A quote', 'A photo'], 0, 'Defamation harms reputation falsely.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-media-ethics', 2, 'Privacy in journalism means:', ['Weighing public interest against intrusion', 'Never reporting', 'Hiding everything', 'No rules'], 0, 'Privacy is balanced with need.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-media-ethics', 3, 'A journalist takes money from a source. This is:', ['A conflict of interest', 'Good reporting', 'A salary', 'Charity'], 0, 'Payments corrupt independence.', { knowledge: 1, reasoning: 1 }, 35),
  q('mcom-media-ethics', 4, 'A newsroom hides an advertiser\'s scandal. The ethical failure is:', ['Editorial independence is compromised', 'Too much news', 'Good relations', 'Nothing'], 0, 'Ads must not steer news.', { reasoning: 1, knowledge: 1 }, 45),
  q('mcom-media-ethics', 5, 'A public figure is filmed privately doing something embarrassing but lawful. The publication decision should weigh:', ['Public interest versus harm', 'Page views only', 'The video length', 'Nothing'], 0, 'Harm assessment precedes publication.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Public Relations ��������������������������������������������������������������������������������������������������������������
  q('mcom-public-relations', 1, 'PR aims to:', ['Build mutually beneficial relationships', 'Sell ads', 'Hide news', 'Write laws'], 0, 'PR manages relationships.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-public-relations', 2, 'A press release is:', ['A statement for journalists', 'A legal contract', 'A private memo', 'A bill'], 0, 'Press releases inform media.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-public-relations', 3, 'Crisis communication should:', ['Be fast, honest and consistent', 'Stay silent', 'Blame others', 'Wait weeks'], 0, 'Speed and honesty limit damage.', { knowledge: 1, reasoning: 1 }, 35),
  q('mcom-public-relations', 4, 'A company\'s apology video is contradicted by leaked emails. The PR failure is:', ['Inconsistency between words and actions', 'Too many videos', 'Good timing', 'Nothing'], 0, 'Actions must match claims.', { reasoning: 1, knowledge: 1 }, 45),
  q('mcom-public-relations', 5, 'A brand hires influencers without disclosing payment. The risk is:', ['Regulatory and trust backlash', 'More engagement', 'Lower costs', 'Nothing'], 0, 'Undisclosed ads erode trust.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Digital & Social Media ��������������������������������������������������������������������������������������������������
  q('mcom-digital-media', 1, 'An algorithm\'s feed ranking decides:', ['What users see', 'What users post', 'Who follows whom', 'Nothing'], 0, 'Algorithms curate content.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-digital-media', 2, 'Engagement includes:', ['Likes, comments and shares', 'Only views', 'Only follows', 'No metrics'], 0, 'Engagement measures interaction.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mcom-digital-media', 3, 'A viral post is:', ['Widely and rapidly shared', 'A paid ad', 'A long article', 'A press release'], 0, 'Virality is mass sharing.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-digital-media', 4, 'A brand chases viral trends unrelated to its values. The likely cost is:', ['Brand dilution', 'More trust', 'Lower costs', 'Nothing'], 0, 'Trend-chasing erodes identity.', { reasoning: 1, knowledge: 1 }, 40),
  q('mcom-digital-media', 5, 'A platform amplifies outrage because it drives engagement. The ethical tension is:', ['Profit versus social harm', 'Speed versus cost', 'Text versus video', 'Nothing'], 0, 'Business models shape content.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Audience Analysis & Strategy ��������������������������������������������������������������������������������������
  q('mcom-audience-analysis', 1, 'Audience research helps:', ['Tailor messages to people', 'Raise prices', 'Shorten shows', 'Buy cameras'], 0, 'Insight guides messaging.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-audience-analysis', 2, 'A media campaign\'s goal should be:', ['Specific and measurable', 'Vague', 'Secret', 'Unchanging'], 0, 'Measurable goals enable evaluation.', { knowledge: 1, reasoning: 1 }, 35),
  q('mcom-audience-analysis', 3, 'Reach measures:', ['How many people saw it', 'How they felt', 'Who paid', 'The runtime'], 0, 'Reach counts exposure.', { knowledge: 1, memory: 0.8 }, 30),
  q('mcom-audience-analysis', 4, 'A campaign is seen by millions but nobody acts. The metric problem is:', ['Reach without conversion', 'Too much reach', 'Good strategy', 'Nothing'], 0, 'Exposure alone is not success.', { reasoning: 1, knowledge: 1 }, 45),
  impossible('mcom-audience-analysis', 'A company surveys only its own followers to size the whole market. Construct the corrected research design: the sampling frame problem, the selection bias it produces, the mixed-methods plan that would fix it, and the exact reporting language that would have disclosed the limitation.', 'A complete answer identifies the sampling-frame problem (followers are not the market), analyses the direction of the selection bias, designs a mixed-methods plan (probability sampling, interviews, secondary data), and provides the exact reporting language that discloses the limitation honestly.', 'research-methodology-and-honest-reporting', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const media: R1SeedDomain = {
  slug: 'media-and-communication',
  stages: [
    st(1, 'Communication Basics', 'Theory and news fundamentals.'),
    st(2, 'Craft', 'Writing and visual storytelling.'),
    st(3, 'Responsibility', 'Ethics, law and public relations.'),
    st(4, 'Strategy', 'Digital media and audience analysis.'),
  ],
  skills: mcomSkills,
  questions: mcomQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const eduSkills = [
  sk('edu-learning-theory', 'Learning Theory', 'How people learn and what motivates them.', 1, 1),
  sk('edu-lesson-planning', 'Lesson Planning', 'Objectives, activities and assessment design.', 1, 2),
  sk('edu-instruction', 'Instructional Strategies', 'Explaining, questioning and facilitating.', 2, 1),
  sk('edu-assessment', 'Assessment & Feedback', 'Measuring learning and giving feedback.', 2, 2),
  sk('edu-classroom-management', 'Classroom Management', 'Routines, engagement and behaviour.', 3, 1),
  sk('edu-differentiation', 'Differentiation & Inclusion', 'Meeting diverse learner needs.', 3, 2),
  sk('edu-curriculum', 'Curriculum & Technology', 'Curriculum design and educational technology.', 4, 1),
  sk('edu-teacher-professionalism', 'Professionalism & Wellbeing', 'Ethics, reflection and teacher growth.', 4, 2),
];

const eduQuestions = [
  // ���� Learning Theory ����������������������������������������������������������������������������������������������������������������
  q('edu-learning-theory', 1, 'Constructivism holds that learners:', ['Build knowledge actively', 'Absorb it passively', 'Reject it', 'Copy it'], 0, 'Learners construct understanding.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-learning-theory', 2, 'Prior knowledge matters because new learning:', ['Connects to what learners know', 'Erases old ideas', 'Is unrelated', 'Is random'], 0, 'Schema anchors new knowledge.', { knowledge: 1, reasoning: 1 }, 35),
  q('edu-learning-theory', 3, 'Motivation is strongest when students:', ['See value and feel capable', 'Are forced', 'Are tested', 'Are ignored'], 0, 'Competence and value drive effort.', { knowledge: 1, reasoning: 1 }, 35),
  q('edu-learning-theory', 4, 'A student memorises facts for Friday and forgets them by Monday. The learning was:', ['Shallow, retrieval-dependent', 'Deep', 'Transferable', 'Mastered'], 0, 'Cramming fades without retrieval.', { reasoning: 1, knowledge: 1 }, 45),
  q('edu-learning-theory', 5, 'A teacher explains a concept, students nod, but a test reveals confusion. The nod was:', ['Misleading feedback, not understanding', 'Proof of mastery', 'A good sign', 'Nothing'], 0, 'Perceived understanding differs from actual.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Lesson Planning ����������������������������������������������������������������������������������������������������������������
  q('edu-lesson-planning', 1, 'A learning objective should state:', ['What students will be able to do', 'The page number', 'The room', 'The date'], 0, 'Objectives are behavioural.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-lesson-planning', 2, 'A lesson\'s activation phase:', ['Taps prior knowledge', 'Grades students', 'Ends the lesson', 'Collects homework'], 0, 'Openers activate thinking.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-lesson-planning', 3, 'An exit ticket checks:', ['What students learned that lesson', 'Who talks most', 'The room temperature', 'Nothing'], 0, 'Exits sample understanding.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('edu-lesson-planning', 4, 'A teacher plans a 50-minute lecture for a 10-minute topic. The flaw is:', ['Pacing does not match the objective', 'Too much detail', 'No homework', 'Nothing'], 0, 'Time allocation follows goals.', { reasoning: 1, knowledge: 1 }, 40),
  q('edu-lesson-planning', 5, 'A lesson has engaging activities but no stated objective. The likely outcome is:', ['Activity without clear learning', 'Perfect learning', 'Fast grading', 'Nothing'], 0, 'Activities need goals.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Instructional Strategies ����������������������������������������������������������������������������������������������
  q('edu-instruction', 1, 'Questioning strategies help teachers:', ['Check and extend understanding', 'Fill time', 'Choose chairs', 'Nothing'], 0, 'Questions probe thinking.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-instruction', 2, 'Modelling means:', ['Showing how to do the task', 'Assigning homework', 'Grading', 'Counting students'], 0, 'Modelling demonstrates process.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-instruction', 3, 'A teacher asks a question and answers it herself after one second. The problem is:', ['No wait time for thinking', 'Too many questions', 'Loud students', 'Nothing'], 0, 'Wait time enables thought.', { reasoning: 1, knowledge: 1 }, 40),
  q('edu-instruction', 4, 'Students practise a skill in pairs before working alone. This is:', ['Scaffolded practice', 'Isolation', 'Testing', 'Punishment'], 0, 'Scaffolds support independence.', { knowledge: 1, reasoning: 1 }, 35),
  q('edu-instruction', 5, 'A teacher explains a concept three ways because students still struggle. The response is:', ['Responsive instruction', 'Wasted time', 'Bad planning', 'Nothing'], 0, 'Flexibility meets learner needs.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Assessment & Feedback ����������������������������������������������������������������������������������������������������
  q('edu-assessment', 1, 'Formative assessment:', ['Informs teaching during learning', 'Only grades finals', 'Ends courses', 'Hires teachers'], 0, 'Formative checks guide next steps.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-assessment', 2, 'Summative assessment:', ['Judges learning at a point in time', 'Is always informal', 'Is ungraded', 'Is daily'], 0, 'Summative evaluates outcomes.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-assessment', 3, 'Effective feedback is:', ['Specific and actionable', 'Vague', 'Only praise', 'Delayed'], 0, 'Actionable feedback changes work.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('edu-assessment', 4, 'A test\'s scores don\'t match what was taught. The test was:', ['Misaligned with instruction', 'Perfect', 'Too easy', 'Fine'], 0, 'Alignment is assessment\'s backbone.', { reasoning: 1, knowledge: 1 }, 40),
  q('edu-assessment', 5, 'A teacher returns essays with "good job" and a letter grade. The feedback gap is:', ['No guidance for improvement', 'Too much feedback', 'Fast marking', 'Nothing'], 0, 'Grades alone teach little.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Classroom Management ������������������������������������������������������������������������������������������������������
  q('edu-classroom-management', 1, 'Clear routines help by:', ['Reducing ambiguity and transitions', 'Boring students', 'Replacing teaching', 'Nothing'], 0, 'Routines stabilise the room.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-classroom-management', 2, 'A teacher addresses behaviour:', ['Calmly and consistently', 'Loudly every time', 'Rarely', 'With sarcasm'], 0, 'Consistency builds trust.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('edu-classroom-management', 3, 'Engagement reduces misbehaviour because:', ['Involved students have less idle time', 'Students get tired', 'The room is quiet', 'Nothing'], 0, 'Relevant work absorbs attention.', { reasoning: 1, knowledge: 1 }, 40),
  q('edu-classroom-management', 4, 'A student disrupts daily while others watch. The best first response is:', ['A private, calm conversation', 'Public humiliation', 'Ignoring it', 'Whole-class punishment'], 0, 'Private dialogue preserves dignity.', { reasoning: 1, knowledge: 1 }, 45),
  q('edu-classroom-management', 5, 'A teacher punishes the whole class for one student\'s behaviour. The likely effect is:', ['Resentment and damaged relationships', 'Perfect order', 'Better learning', 'Nothing'], 0, 'Collective punishment backfires.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Differentiation & Inclusion ����������������������������������������������������������������������������������������
  q('edu-differentiation', 1, 'Differentiation means:', ['Adjusting teaching to learner needs', 'Teaching one way', 'Lowering standards', 'Separating students'], 0, 'Differentiation adapts support.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-differentiation', 2, 'Inclusive education means:', ['All students learn together with support', 'Excluding some', 'Separate schools', 'No support'], 0, 'Inclusion welcomes diversity.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-differentiation', 3, 'A student with dyslexia needs:', ['Accessible reading materials', 'No reading ever', 'Lower expectations', 'Exclusion'], 0, 'Access supports learning.', { knowledge: 1, reasoning: 1 }, 35),
  q('edu-differentiation', 4, 'A teacher gives every student the same task despite a wide ability range. The issue is:', ['No differentiated challenge', 'Fairness', 'Efficiency', 'Nothing'], 0, 'Uniform tasks misalign with needs.', { reasoning: 1, knowledge: 1 }, 40),
  q('edu-differentiation', 5, 'A gifted student finishes early and is told to wait silently. The better response is:', ['Provide extension and depth', 'More of the same', 'Ignore them', 'Nothing'], 0, 'Enrichment serves advanced learners.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Curriculum & Technology ������������������������������������������������������������������������������������������������
  q('edu-curriculum', 1, 'A curriculum maps:', ['What is taught across a course or year', 'Who is teaching', 'The school map', 'The timetable'], 0, 'Curriculum defines content sequence.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-curriculum', 2, 'EdTech helps when it:', ['Supports learning goals', 'Replaces thinking', 'Is flashy', 'Is mandatory'], 0, 'Tools serve pedagogy.', { knowledge: 1, reasoning: 1 }, 35),
  q('edu-curriculum', 3, 'A lesson uses a video for 40 of 45 minutes. The issue is:', ['Passive consumption over active learning', 'Great technology', 'Efficient teaching', 'Nothing'], 0, 'Media must not replace instruction.', { reasoning: 1, knowledge: 1 }, 40),
  q('edu-curriculum', 4, 'A school adds a "life skills" block. This reflects:', ['Broadened curriculum goals', 'Less rigour', 'A fad', 'Nothing'], 0, 'Curricula evolve with aims.', { reasoning: 1, knowledge: 1 }, 35),
  q('edu-curriculum', 5, 'A district\'s new curriculum covers topics in a different order than the old one. Teachers should:', ['Plan with the new sequence and goals', 'Teach the old order anyway', 'Ignore it', 'Protest forever'], 0, 'Alignment requires adaptation.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Professionalism & Wellbeing ����������������������������������������������������������������������������������������
  q('edu-teacher-professionalism', 1, 'Reflective practice means:', ['Analysing and improving teaching', 'Doing the same always', 'Grading only', 'Copying others'], 0, 'Reflection drives growth.', { knowledge: 1, memory: 0.8 }, 30),
  q('edu-teacher-professionalism', 2, 'A teacher\'s duty of care includes:', ['Protecting student welfare', 'Only marking', 'Only teaching', 'Nothing'], 0, 'Welfare is a professional duty.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('edu-teacher-professionalism', 3, 'Collegial collaboration:', ['Improves teaching through shared practice', 'Wastes time', 'Reduces quality', 'Is optional'], 0, 'Teams sharpen practice.', { knowledge: 1, reasoning: 1 }, 35),
  q('edu-teacher-professionalism', 4, 'A teacher is exhausted and snaps at students. The professional response is:', ['Address wellbeing and seek support', 'Ignore it', 'Blame students', 'Quit silently'], 0, 'Teacher wellbeing protects learners.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  impossible('edu-teacher-professionalism', 'A colleague reveals a student\'s private struggles publicly. Construct the professional response: the confidentiality obligations, the reporting path, the support for the student, and the school-policy changes that would prevent recurrence � with the ethical reasoning for each step.', 'A complete answer states the confidentiality obligations (legal and professional), specifies the reporting path (to leadership, not public airing), designs support for the affected student, proposes school-policy changes, and gives the ethical reasoning at each step.', 'professional-ethics-and-policy-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const education: R1SeedDomain = {
  slug: 'education-and-teaching',
  stages: [
    st(1, 'How Learning Works', 'Learning theory and planning.'),
    st(2, 'Teaching Practice', 'Instruction and assessment.'),
    st(3, 'The Learning Environment', 'Management, differentiation and inclusion.'),
    st(4, 'The Profession', 'Curriculum, technology and growth.'),
  ],
  skills: eduSkills,
  questions: eduQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const agrSkills = [
  sk('agr-soil', 'Soil & Nutrients', 'Soil types, fertility and nutrient management.', 1, 1),
  sk('agr-crops', 'Crop Production', 'Planting, growth stages and harvest.', 1, 2),
  sk('agr-livestock', 'Livestock & Animal Care', 'Husbandry, health and welfare.', 2, 1),
  sk('agr-water', 'Water & Irrigation', 'Water management and irrigation systems.', 2, 2),
  sk('agr-pests', 'Pests & Diseases', 'Identification, prevention and control.', 3, 1),
  sk('agr-economics', 'Farm Economics', 'Costs, markets and farm viability.', 3, 2),
  sk('agr-mechanisation', 'Farm Mechanisation', 'Machinery, maintenance and technology.', 4, 1),
  sk('agr-sustainability', 'Sustainable Agriculture', 'Soil health, biodiversity and climate.', 4, 2),
];

const agrQuestions = [
  // ���� Soil & Nutrients ��������������������������������������������������������������������������������������������������������������
  q('agr-soil', 1, 'Soil texture depends on:', ['The mix of sand, silt and clay', 'The colour', 'The depth', 'The weeds'], 0, 'Particle mix defines texture.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-soil', 2, 'Compost adds:', ['Organic matter and nutrients', 'Sand only', 'Pesticides', 'Plastic'], 0, 'Compost feeds the soil.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('agr-soil', 3, 'Nitrogen is essential for:', ['Leaf and stem growth', 'Roots only', 'Flowers only', 'Nothing'], 0, 'N drives vegetative growth.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-soil', 4, 'A farmer plants the same crop yearly and yields fall. The likely cause is:', ['Nutrient depletion and pest buildup', 'Too much rain', 'New seeds', 'Nothing'], 0, 'Monoculture exhausts systems.', { reasoning: 1, knowledge: 1 }, 45),
  q('agr-soil', 5, 'A soil test shows pH 4.5, too acidic for most crops. The standard fix is:', ['Liming to raise pH', 'More nitrogen', 'More water', 'Nothing'], 0, 'Lime neutralises acidity.', { knowledge: 1, reasoning: 1 }, 40),
  // ���� Crop Production ����������������������������������������������������������������������������������������������������������������
  q('agr-crops', 1, 'Germination requires:', ['Moisture, warmth and oxygen', 'Only sunlight', 'Only darkness', 'Nothing'], 0, 'Seeds need the right conditions.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-crops', 2, 'Crop rotation means:', ['Growing different crops in sequence', 'Planting the same crop', 'Rotating irrigation', 'Spinning seeds'], 0, 'Rotation breaks pest cycles.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-crops', 3, 'A plant\'s flowering stage matters most for:', ['Fruit and seed yield', 'Leaf growth', 'Root growth', 'Nothing'], 0, 'Flowering sets the harvest.', { knowledge: 1, reasoning: 1 }, 35),
  q('agr-crops', 4, 'Seeds sown too deep fail to emerge because:', ['Stored energy runs out before the shoot reaches light', 'The soil is too warm', 'They grow sideways', 'Nothing'], 0, 'Depth draws down reserves.', { reasoning: 1, knowledge: 1 }, 45),
  q('agr-crops', 5, 'A farmer plants maize after maize for a decade. The agronomic fix is:', ['Rotate with legumes', 'Fertilise more', 'Irrigate more', 'Nothing'], 0, 'Legumes replenish nitrogen.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Livestock & Animal Care ������������������������������������������������������������������������������������������������
  q('agr-livestock', 1, 'Clean water for livestock:', ['Prevents disease and supports production', 'Is optional', 'Harms animals', 'Nothing'], 0, 'Hydration underpins health.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('agr-livestock', 2, 'Vaccination protects herds by:', ['Preventing infectious disease', 'Adding weight', 'Improving wool', 'Nothing'], 0, 'Vaccines prevent outbreaks.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-livestock', 3, 'Animal welfare matters because:', ['Stress reduces production and health', 'It is only sentimental', 'It is cheap', 'Nothing'], 0, 'Welfare and output align.', { knowledge: 1, reasoning: 1 }, 35),
  q('agr-livestock', 4, 'A cow is lame and can\'t reach feed or water. The correct action is:', ['Treat and isolate promptly', 'Wait a month', 'Sell immediately', 'Ignore it'], 0, 'Timely care prevents suffering.', { reasoning: 1, knowledge: 1 }, 40),
  q('agr-livestock', 5, 'Overcrowding a barn raises disease spread because:', ['Contact and stress increase transmission', 'Bacteria freeze', 'Animals get stronger', 'Nothing'], 0, 'Density amplifies contagion.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Water & Irrigation ����������������������������������������������������������������������������������������������������������
  q('agr-water', 1, 'Drip irrigation delivers water:', ['Directly to plant roots', 'Over the whole field', 'To the sky', 'Nowhere'], 0, 'Drip targets the root zone.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-water', 2, 'Over-irrigation harms crops by:', ['Waterlogging roots', 'Adding nutrients', 'Speeding growth', 'Nothing'], 0, 'Excess water suffocates roots.', { knowledge: 1, reasoning: 1 }, 35),
  q('agr-water', 3, 'Mulching conserves water by:', ['Reducing evaporation', 'Adding heat', 'Removing soil', 'Nothing'], 0, 'Mulch shields moisture.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-water', 4, 'A farmer waters daily by flood irrigation in a dry region. The problem is:', ['High water waste and salinity risk', 'Too much crop', 'Cheap labour', 'Nothing'], 0, 'Flood systems lose water.', { reasoning: 1, knowledge: 1 }, 45),
  q('agr-water', 5, 'Salty irrigation water over years:', ['Builds salts that harm crops', 'Improves soil', 'Adds nitrogen', 'Nothing'], 0, 'Salt accumulates in soil.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Pests & Diseases ��������������������������������������������������������������������������������������������������������������
  q('agr-pests', 1, 'Integrated pest management:', ['Combines monitoring and targeted controls', 'Only sprays', 'Only hand-picks', 'Ignores pests'], 0, 'IPM is a balanced strategy.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-pests', 2, 'A pest threshold means:', ['Acting only when damage justifies it', 'Spraying always', 'Never acting', 'Selling the crop'], 0, 'Thresholds avoid needless spraying.', { knowledge: 1, reasoning: 1 }, 40),
  q('agr-pests', 3, 'Crop scouting involves:', ['Regularly checking fields for pests', 'Buying seeds', 'Hiring workers', 'Nothing'], 0, 'Monitoring precedes control.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-pests', 4, 'A farmer sprays the same insecticide every week and pests return worse. The likely cause is:', ['Resistance development', 'More rain', 'Cheap chemicals', 'Nothing'], 0, 'Overuse selects resistant pests.', { reasoning: 1, knowledge: 1 }, 45),
  q('agr-pests', 5, 'A pesticide kills pests but also the bees that pollinate the crop. The fix is:', ['Timing and selective products', 'Spray more', 'Remove bees', 'Nothing'], 0, 'Selective use protects beneficials.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Farm Economics ������������������������������������������������������������������������������������������������������������������
  q('agr-economics', 1, 'A farm\'s break-even price is:', ['The price covering all costs', 'The lowest price possible', 'The market price', 'Zero'], 0, 'Break-even anchors survival.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-economics', 2, 'Input costs include:', ['Seeds, fertiliser and fuel', 'Only machinery', 'Only land', 'Nothing'], 0, 'Inputs are production expenses.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('agr-economics', 3, 'A farmer sells all output at harvest when prices are lowest. The alternative is:', ['Storage for better market timing', 'Selling cheaper', 'No sales', 'Nothing'], 0, 'Timing affects price.', { knowledge: 1, reasoning: 1 }, 40),
  q('agr-economics', 4, 'A farm produces premium organic goods but cannot reach buyers. The bottleneck is:', ['Market access, not production', 'Quality', 'Soil', 'Nothing'], 0, 'Marketing completes the farm.', { reasoning: 1, knowledge: 1 }, 45),
  q('agr-economics', 5, 'A farmer spends 120 on inputs and sells for 100. The operation is:', ['Loss-making and unsustainable', 'Profitable', 'Break-even', 'Booming'], 0, 'Costs exceed revenue.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 40),
  // ���� Farm Mechanisation ����������������������������������������������������������������������������������������������������������
  q('agr-mechanisation', 1, 'Regular machinery servicing:', ['Prevents breakdowns at critical times', 'Wastes money', 'Slows work', 'Nothing'], 0, 'Maintenance protects harvests.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('agr-mechanisation', 2, 'A tractor tyre properly inflated:', ['Improves traction and fuel use', 'Has no effect', 'Damages soil', 'Nothing'], 0, 'Pressure shapes performance.', { knowledge: 1, reasoning: 1 }, 35),
  q('agr-mechanisation', 3, 'Precision agriculture uses:', ['GPS and sensors for targeted input', 'Only big machines', 'Manual labour', 'Nothing'], 0, 'Precision tools optimise inputs.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-mechanisation', 4, 'A tractor breaks down at harvest and the crop rots. The lesson is:', ['Preventive maintenance and spares', 'Faster driving', 'New land', 'Nothing'], 0, 'Down-time is costly.', { reasoning: 1, knowledge: 1 }, 45),
  q('agr-mechanisation', 5, 'A small farm buys a machine it uses 3 days a year. The economics likely:', ['Favour rental or sharing', 'Always favour buying', 'Are equal', 'Nothing'], 0, 'Utilisation justifies ownership.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Sustainable Agriculture ������������������������������������������������������������������������������������������������
  q('agr-sustainability', 1, 'Cover crops protect soil by:', ['Preventing erosion between main crops', 'Adding weeds', 'Using water', 'Nothing'], 0, 'Covers shield the soil.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-sustainability', 2, 'Agroforestry combines:', ['Trees with crops or livestock', 'Only trees', 'Only crops', 'Nothing'], 0, 'Trees diversify systems.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-sustainability', 3, 'Tillage that disturbs soil less is called:', ['Conservation tillage', 'Deep ploughing', 'Burning', 'Puddling'], 0, 'Low-till preserves structure.', { knowledge: 1, memory: 0.8 }, 30),
  q('agr-sustainability', 4, 'A hillside farm ploughs straight up and down. The result is:', ['Severe erosion', 'Perfect water capture', 'More yield', 'Nothing'], 0, 'Slope tillage erodes.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('agr-sustainability', 'A farm loses topsoil to wind each year. Design the conservation system: quantify the erosion drivers, choose the interventions (cover crops, tillage change, windbreaks, rotation) with their cost horizons, and specify the monitoring that verifies soil-health improvement.', 'A complete answer quantifies erosion drivers (wind exposure, bare soil, tillage, residue removal), selects interventions with cost and time horizons (cover crops, conservation tillage, windbreaks, rotation), and specifies monitoring that verifies improvement (soil organic matter, residue cover, yield stability, erosion indicators).', 'systems-design-and-monitoring', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const agriculture: R1SeedDomain = {
  slug: 'agriculture',
  stages: [
    st(1, 'Foundations', 'Soil, crops and livestock basics.'),
    st(2, 'Systems', 'Water and pest management.'),
    st(3, 'Business & Machinery', 'Farm economics and mechanisation.'),
    st(4, 'The Future of Farming', 'Sustainability and innovation.'),
  ],
  skills: agrSkills,
  questions: agrQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const trdSkills = [
  sk('trd-hand-tools', 'Hand Tools', 'Selection, use and care of hand tools.', 1, 1),
  sk('trd-power-tools', 'Power Tools', 'Safe and accurate use of power tools.', 1, 2),
  sk('trd-materials', 'Materials & Fasteners', 'Wood, metal, fixings and adhesives.', 2, 1),
  sk('trd-measurement', 'Measurement & Layout', 'Accuracy, marking out and checking work.', 2, 2),
  sk('trd-construction', 'Construction & Joinery', 'Framing, joints and assembly.', 3, 1),
  sk('trd-electrical', 'Electrical & Plumbing Basics', 'Wiring, fittings, pipes and water systems.', 3, 2),
  sk('trd-finishing', 'Finishing & Repair', 'Sanding, painting, sealing and restoration.', 4, 1),
  sk('trd-site-safety', 'Site Safety & Professionalism', 'Safety, standards and customer care.', 4, 2),
];

const trdQuestions = [
  // ���� Hand Tools ��������������������������������������������������������������������������������������������������������������������������
  q('trd-hand-tools', 1, 'A claw hammer is used for:', ['Driving and pulling nails', 'Cutting wood', 'Sanding', 'Drilling'], 0, 'Claws drive and extract nails.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-hand-tools', 2, 'A spirit level checks:', ['Plumb and level', 'Weight', 'Colour', 'Speed'], 0, 'Levels verify alignment.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-hand-tools', 3, 'A screwdriver must match the screw head to:', ['Prevent damage and slipping', 'Speed work', 'Look good', 'Nothing'], 0, 'Correct fit protects the work.', { knowledge: 1, reasoning: 1 }, 35),
  q('trd-hand-tools', 4, 'A chisel with a mushroomed head is:', ['Dangerous, needing repair', 'Perfect', 'Sharp', 'New'], 0, 'Mushroomed heads can shatter.', { reasoning: 1, knowledge: 1 }, 35),
  q('trd-hand-tools', 5, 'A worker uses a wrench as a hammer. The practice is:', ['Unsafe tool misuse', 'Efficient', 'Professional', 'Fine'], 0, 'Tools have designed uses.', { reasoning: 1, knowledge: 1 }, 30),
  // ���� Power Tools ������������������������������������������������������������������������������������������������������������������������
  q('trd-power-tools', 1, 'Before using a power tool, you should:', ['Check the guard and condition', 'Skip the manual', 'Remove safety gear', 'Nothing'], 0, 'Inspection prevents injury.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-power-tools', 2, 'A circular saw\'s blade guard:', ['Covers the blade between cuts', 'Slows the saw', 'Adds weight', 'Nothing'], 0, 'Guards prevent contact.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-power-tools', 3, 'Ear protection matters because:', ['Power tools exceed safe noise levels', 'It looks professional', 'Ears get cold', 'Nothing'], 0, 'Noise damages hearing.', { knowledge: 1, reasoning: 1 }, 35),
  q('trd-power-tools', 4, 'A worker removes a saw guard "for speed". The risk is:', ['Serious injury', 'Faster work', 'Better cuts', 'No risk'], 0, 'Guards save fingers.', { reasoning: 1, knowledge: 1 }, 40),
  q('trd-power-tools', 5, 'A cordless drill stalls in a dense knot. The correct response is:', ['Stop, ease off and clear the bit', 'Force it harder', 'Increase speed only', 'Nothing'], 0, 'Stalls signal overload.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Materials & Fasteners ����������������������������������������������������������������������������������������������������
  q('trd-materials', 1, 'Hardwood is generally:', ['Denser and tougher than softwood', 'Softer than softwood', 'Lighter', 'Cheaper'], 0, 'Hardwoods are dense.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-materials', 2, 'A galvanised nail resists:', ['Rust in wet conditions', 'Bending', 'Pulling', 'Cutting'], 0, 'Galvanising protects steel.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-materials', 3, 'Wood glue bonds best on:', ['Clean, tight-fitting joints', 'Dusty gaps', 'Wet surfaces', 'Nothing'], 0, 'Contact and cleanliness matter.', { knowledge: 1, reasoning: 1 }, 35),
  q('trd-materials', 4, 'A deck screw is used instead of a nail because it:', ['Holds better under pull-out load', 'Is cheaper', 'Is softer', 'Nothing'], 0, 'Threads resist withdrawal.', { reasoning: 1, knowledge: 1 }, 35),
  q('trd-materials', 5, 'A worker picks steel screws for an outdoor job. The likely failure is:', ['Rust without protective coating', 'Perfect choice', 'No failure', 'Nothing'], 0, 'Bare steel corrodes outdoors.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Measurement & Layout ������������������������������������������������������������������������������������������������������
  q('trd-measurement', 1, '"Measure twice, cut once" means:', ['Check dimensions before cutting', 'Cut twice', 'Measure once', 'Guess'], 0, 'Verification saves material.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-measurement', 2, 'A square checks:', ['Right angles', 'Level', 'Weight', 'Depth'], 0, 'Squares verify 90°.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-measurement', 3, 'A tape measure reading of 1.5 m equals:', ['1,500 mm', '15 mm', '150 mm', '0.15 m'], 0, '1 m = 1,000 mm.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 35),
  q('trd-measurement', 4, 'Two cut boards are both "2450 mm" but differ by 4 mm. The cause is:', ['Measurement or marking drift', 'Cheap wood', 'Weather', 'Nothing'], 0, 'Inconsistent reference points cause drift.', { reasoning: 1, knowledge: 1 }, 40),
  q('trd-measurement', 5, 'A cabinet door is 2 mm too wide on both sides. The correct fix is:', ['Plane both edges evenly and refit', 'Force it closed', 'Replace the hinges', 'Nothing'], 0, 'Even correction keeps geometry.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Construction & Joinery ��������������������������������������������������������������������������������������������������
  q('trd-construction', 1, 'A stud wall\'s vertical members are called:', ['Studs', 'Rafters', 'Joists', 'Beams'], 0, 'Studs frame walls.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-construction', 2, 'A mortise and tenon joint resists:', ['Pulling apart', 'Rust', 'Paint', 'Noise'], 0, 'The tenon locks the joint.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-construction', 3, 'A lintel spans:', ['An opening to carry loads', 'The floor', 'The roof pitch', 'Nothing'], 0, 'Lintels bridge openings.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-construction', 4, 'A door frame is twisted and the door won\'t close. The fix is:', ['Check and true the frame before fitting', 'Cut the door', 'Force the latch', 'Nothing'], 0, 'Frames must be square.', { reasoning: 1, knowledge: 1 }, 40),
  q('trd-construction', 5, 'A wall bows after framing because the studs were not straight or braced. The lesson is:', ['Straight stock and temporary bracing', 'More nails', 'Thicker paint', 'Nothing'], 0, 'Straightness comes from setup.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Electrical & Plumbing Basics ��������������������������������������������������������������������������������������
  q('trd-electrical', 1, 'Before working on a circuit, you must:', ['Isolate and test it is dead', 'Work fast', 'Wear gloves only', 'Nothing'], 0, 'Isolation prevents shock.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-electrical', 2, 'A fuse or breaker protects:', ['The circuit from overload', 'The paint', 'The floor', 'Nothing'], 0, 'Protective devices limit current.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-electrical', 3, 'A dripping joint in a pipe is usually fixed by:', ['Tightening or re-sealing the joint', 'Painting it', 'Heating it', 'Nothing'], 0, 'Joints need proper sealing.', { knowledge: 1, reasoning: 1 }, 35),
  q('trd-electrical', 4, 'A tenant complains of a flickering light. The responsible action is:', ['Investigate the wiring and connections', 'Ignore it', 'Replace the lamp only', 'Wait'], 0, 'Flicker can signal danger.', { reasoning: 1, knowledge: 1 }, 40),
  q('trd-electrical', 5, 'A homeowner "upgrades" a 10 A circuit by fitting a 30 A breaker. The risk is:', ['Overheated wiring without protection', 'Brighter lights', 'No risk', 'Nothing'], 0, 'Breakers must match wiring.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Finishing & Repair ����������������������������������������������������������������������������������������������������������
  q('trd-finishing', 1, 'Sanding before painting:', ['Improves paint adhesion', 'Darkens wood', 'Cools the room', 'Nothing'], 0, 'Roughness grips coatings.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-finishing', 2, 'A primer coat exists to:', ['Seal and prepare the surface', 'Colour the wood', 'Waste time', 'Nothing'], 0, 'Primers even out surfaces.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-finishing', 3, 'Painting in damp conditions causes:', ['Poor adhesion and blushing', 'Fast drying', 'Bright colours', 'Nothing'], 0, 'Moisture ruins finishes.', { reasoning: 1, knowledge: 1 }, 35),
  q('trd-finishing', 4, 'A repaint peels within weeks over a glossy surface. The cause is:', ['Missing key or sanding', 'Cheap paint only', 'The weather', 'Nothing'], 0, 'Gloss rejects new coats.', { reasoning: 1, knowledge: 1 }, 40),
  q('trd-finishing', 5, 'A repaired chair wobbles because the glue joint failed. The correct repair is:', ['Clean, reglue and clamp properly', 'More nails', 'Paint over it', 'Nothing'], 0, 'Joints need clean bonds.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Site Safety & Professionalism ������������������������������������������������������������������������������������
  q('trd-site-safety', 1, 'A hard hat protects against:', ['Falling objects and head injury', 'Cold weather only', 'Sunlight', 'Nothing'], 0, 'PPE guards the head.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-site-safety', 2, 'A ladder must be set at a safe angle to:', ['Prevent tipping', 'Look tidy', 'Save space', 'Nothing'], 0, 'Angle prevents falls.', { knowledge: 1, memory: 0.8 }, 30),
  q('trd-site-safety', 3, 'A professional tradesperson:', ['Arrives on time and cleans up', 'Leaves mess', 'Ignores clients', 'Works unsafely'], 0, 'Professionalism builds trust.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('trd-site-safety', 4, 'A worker spots a frayed extension lead on site. The correct action is:', ['Tag it out and replace it', 'Tape it and continue', 'Ignore it', 'Blame someone'], 0, 'Damaged leads kill.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('trd-site-safety', 'A client asks a worker to do a job beyond their licence. Construct the professional response: the legal and insurance exposure, the communication approach, the escalation path, and the safety-culture changes that make such requests less likely.', 'A complete answer analyses the legal and insurance exposure (licensing law, liability, void coverage), designs the communication approach (firm, documented, respectful refusal), specifies the escalation path, and proposes safety-culture changes (induction, signage, management support) that reduce such requests.', 'professional-judgement-and-safety-culture', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const skilledTrades: R1SeedDomain = {
  slug: 'skilled-trades-and-craftsmanship',
  stages: [
    st(1, 'Tools of the Trade', 'Hand tools, power tools and materials.'),
    st(2, 'Accuracy & Assembly', 'Measurement, layout and construction.'),
    st(3, 'Systems & Finishes', 'Electrical, plumbing and finishing.'),
    st(4, 'The Working Professional', 'Safety and professionalism.'),
  ],
  skills: trdSkills,
  questions: trdQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const mfgSkills = [
  sk('mfg-production-systems', 'Production Systems', 'Flow, capacity and production lines.', 1, 1),
  sk('mfg-quality', 'Quality Assurance', 'Inspection, SPC and defect prevention.', 1, 2),
  sk('mfg-machining', 'Machining & Forming', 'Cutting, shaping and material removal.', 2, 1),
  sk('mfg-materials-processing', 'Materials Processing', 'Casting, welding, moulding and heat treatment.', 2, 2),
  sk('mfg-automation', 'Automation & Robotics', 'PLC, robotics and automated lines.', 3, 1),
  sk('mfg-lean', 'Lean Manufacturing', 'Waste reduction, Kanban and continuous improvement.', 3, 2),
  sk('mfg-supply-chain', 'Supply Chain & Logistics', 'Sourcing, inventory and distribution.', 4, 1),
  sk('mfg-industry-4', 'Industry 4.0 & Sustainability', 'Digital factories, IoT and green manufacturing.', 4, 2),
];

const mfgQuestions = [
  // ���� Production Systems ����������������������������������������������������������������������������������������������������������
  q('mfg-production-systems', 1, 'Capacity is:', ['Maximum output a system can produce', 'The price', 'The floor size', 'Nothing'], 0, 'Capacity bounds throughput.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-production-systems', 2, 'A bottleneck station:', ['Limits the whole line\'s output', 'Is fastest', 'Is idle', 'Nothing'], 0, 'Bottlenecks constrain flow.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-production-systems', 3, 'Work-in-progress inventory is:', ['Material between processes', 'Finished goods', 'Scrap', 'Raw stock only'], 0, 'WIP sits mid-process.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-production-systems', 4, 'One slow machine slows the whole line. The improvement target is:', ['The bottleneck station', 'The fastest station', 'The office', 'Nothing'], 0, 'Lift the constraint, lift output.', { reasoning: 1, knowledge: 1 }, 40),
  q('mfg-production-systems', 5, 'A line produces 100 units/hour at 80% utilisation for 8 hours. Output is:', ['640 units', '800 units', '100 units', '80 units'], 0, '100 � 0.8 � 8 = 640.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Quality Assurance ������������������������������������������������������������������������������������������������������������
  q('mfg-quality', 1, 'Quality control checks:', ['Products against specifications', 'Only prices', 'Only staff', 'Nothing'], 0, 'QC verifies conformance.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-quality', 2, 'Prevention is better than inspection because:', ['Defects avoided cost less', 'Inspection is fun', 'Inspection is free', 'Nothing'], 0, 'Early prevention saves rework.', { knowledge: 1, reasoning: 1 }, 35),
  q('mfg-quality', 3, 'SPC uses:', ['Control charts to monitor variation', 'More workers', 'Bigger machines', 'Nothing'], 0, 'SPC tracks process stability.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-quality', 4, 'A machine drifts out of tolerance and 5% of parts are scrapped. The best response is:', ['Find and fix the root cause', 'Inspect harder', 'Ignore it', 'Blame operators'], 0, 'Root cause beats screening.', { reasoning: 1, knowledge: 1 }, 45),
  q('mfg-quality', 5, 'A supplier ships 100 parts, one of which is defective. Sampling 10 and finding none tells you:', ['Little about the 90 unexamined parts', 'The batch is perfect', 'The supplier is great', 'Nothing'], 0, 'Samples only cover what is checked.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Machining & Forming ��������������������������������������������������������������������������������������������������������
  q('mfg-machining', 1, 'CNC stands for:', ['Computer Numerical Control', 'Central Nail Cutting', 'Cold Nickel Coating', 'Carbon Neutral Core'], 0, 'CNC automates machining.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-machining', 2, 'A lathe rotates the:', ['Workpiece', 'Tool only', 'Bed', 'Coolant'], 0, 'Lathes spin the part.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-machining', 3, 'A milling machine moves:', ['A rotating cutter through material', 'Only the table', 'The coolant', 'Nothing'], 0, 'Mills cut with rotating tools.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-machining', 4, 'A drill bit wanders and the hole is off-position. The fix is:', ['Centre-drill first', 'Drill faster', 'Bigger drill', 'Nothing'], 0, 'Pilot holes guide accuracy.', { reasoning: 1, knowledge: 1 }, 40),
  q('mfg-machining', 5, 'Machining tolerances of ±0.01 mm require:', ['Controlled temperature and rigid setup', 'Faster feeds', 'Bigger tools', 'Nothing'], 0, 'Precision needs stable conditions.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Materials Processing ������������������������������������������������������������������������������������������������������
  q('mfg-materials-processing', 1, 'Casting involves:', ['Pouring molten material into a mould', 'Cutting stock', 'Bending sheet', 'Nothing'], 0, 'Casting shapes via moulds.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-materials-processing', 2, 'Welding joins materials by:', ['Melting and fusing them', 'Glue', 'Bolts', 'Magnets'], 0, 'Fusion welds join parts.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-materials-processing', 3, 'Heat treatment changes a metal\'s:', ['Properties like hardness', 'Colour only', 'Weight', 'Price'], 0, 'Heat alters microstructure.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-materials-processing', 4, 'A cast part fails at a sharp corner under load. The design issue is:', ['Stress concentration at the corner', 'Too much metal', 'The mould colour', 'Nothing'], 0, 'Radiusing spreads stress.', { reasoning: 1, knowledge: 1 }, 45),
  q('mfg-materials-processing', 5, 'A welded frame cracks at the weld after months. The likely cause is:', ['Inadequate weld preparation or process', 'Slow use', 'Paint thickness', 'Nothing'], 0, 'Weld quality controls life.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Automation & Robotics ����������������������������������������������������������������������������������������������������
  q('mfg-automation', 1, 'A PLC is:', ['A programmable logic controller', 'A paint line cart', 'A power lift crane', 'A parts list'], 0, 'PLCs sequence industrial logic.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-automation', 2, 'A robotic cell\'s safety fence exists to:', ['Protect workers from moving machines', 'Speed robots', 'Save floor space', 'Nothing'], 0, 'Guards prevent contact.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-automation', 3, 'A sensor on a conveyor detects:', ['Parts for automated control', 'The paint colour', 'The roof', 'Nothing'], 0, 'Sensors feed automation.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-automation', 4, 'A robot arm crashes into a fixture after a reprogram. The missing step was:', ['Simulation and dry-run validation', 'More speed', 'New paint', 'Nothing'], 0, 'Offline validation prevents crashes.', { reasoning: 1, knowledge: 1 }, 45),
  q('mfg-automation', 5, 'A plant automates a line but quality stays the same and costs rise. The lesson is:', ['Automation needs process readiness first', 'Automation is bad', 'Robots fail', 'Nothing'], 0, 'Automate stable, understood processes.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Lean Manufacturing ����������������������������������������������������������������������������������������������������������
  q('mfg-lean', 1, 'Lean focuses on eliminating:', ['Waste', 'Quality', 'Safety', 'Customers'], 0, 'Lean removes non-value activity.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-lean', 2, 'Kanban controls:', ['Work via visual signals', 'Salaries', 'Safety', 'Nothing'], 0, 'Kanban signals replenishment.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-lean', 3, 'Kaizen means:', ['Continuous improvement', 'Mass production', 'Layoffs', 'Outsourcing'], 0, 'Kaizen is incremental improvement.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-lean', 4, 'A plant stockpiles huge batches "just in case". The lean critique is:', ['Overproduction hides problems', 'It is safe', 'It is lean', 'Nothing'], 0, 'Excess inventory masks issues.', { reasoning: 1, knowledge: 1 }, 45),
  q('mfg-lean', 5, 'A team holds a kaizen event, improves a station, but reverts a month later. The missing step was:', ['Sustaining through standards', 'More meetings', 'New tools', 'Nothing'], 0, 'Standardisation sustains gains.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Supply Chain & Logistics ����������������������������������������������������������������������������������������������
  q('mfg-supply-chain', 1, 'Just-in-time delivery means:', ['Materials arrive as needed', 'Stockpiling everything', 'Late delivery', 'No delivery'], 0, 'JIT aligns arrival with use.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-supply-chain', 2, 'A single-source supplier is risky because:', ['Disruption stops production', 'It is cheap', 'It is local', 'Nothing'], 0, 'Concentration concentrates risk.', { knowledge: 1, reasoning: 1 }, 35),
  q('mfg-supply-chain', 3, 'Safety stock protects against:', ['Demand and supply variability', 'Higher profits', 'Bigger warehouses', 'Nothing'], 0, 'Buffers absorb variation.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-supply-chain', 4, 'A factory\'s only supplier floods and production stops for two weeks. The lesson is:', ['Diversify or buffer critical supply', 'Blame the weather', 'Work faster', 'Nothing'], 0, 'Resilience needs options.', { reasoning: 1, knowledge: 1 }, 40),
  q('mfg-supply-chain', 5, 'A company switches suppliers to save 5% and quality collapses. The missed evaluation was:', ['Total cost including quality risk', 'The savings', 'The contract length', 'Nothing'], 0, 'Lowest price is not lowest cost.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Industry 4.0 & Sustainability ������������������������������������������������������������������������������������
  q('mfg-industry-4', 1, 'Industry 4.0 connects:', ['Machines, data and systems digitally', 'Only offices', 'Only trucks', 'Nothing'], 0, 'The digital thread links production.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-industry-4', 2, 'IoT sensors on machines provide:', ['Real-time condition data', 'Only costs', 'Only colours', 'Nothing'], 0, 'IoT enables monitoring.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-industry-4', 3, 'Predictive maintenance uses data to:', ['Anticipate failures before they happen', 'Slow machines', 'Hide faults', 'Nothing'], 0, 'Prediction prevents downtime.', { knowledge: 1, memory: 0.8 }, 30),
  q('mfg-industry-4', 4, 'A plant installs sensors everywhere but nobody uses the data. The failure is:', ['Data without action', 'Too much automation', 'Expensive sensors', 'Nothing'], 0, 'Insight must drive decisions.', { reasoning: 1, knowledge: 1 }, 45),
  impossible('mfg-industry-4', 'A factory cuts waste and energy while raising output. Evaluate the claim that sustainability costs jobs: build the evidence framework (productivity, employment, margins over time), the causal analysis separating efficiency gains from automation displacement, and the policy levers that shape the distribution of the gains.', 'A complete answer builds an evidence framework tracking productivity, employment and margins over time, performs the causal analysis that separates efficiency gains from automation displacement, and analyses policy levers (retraining, transition support, ownership of gains) with honest conclusions about distribution.', 'evidence-framework-and-causal-analysis', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const manufacturing: R1SeedDomain = {
  slug: 'manufacturing-and-industrial-technology',
  stages: [
    st(1, 'Production', 'Systems, capacity and quality.'),
    st(2, 'Processes', 'Machining, forming and materials processing.'),
    st(3, 'Modern Factory', 'Automation and lean.'),
    st(4, 'Future Industry', 'Supply chains, digitalisation and sustainability.'),
  ],
  skills: mfgSkills,
  questions: mfgQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const culSkills = [
  sk('cul-kitchen-basics', 'Kitchen Fundamentals', 'Safety, tools, mise en place and station work.', 1, 1),
  sk('cul-cooking-methods', 'Cooking Methods', 'Heat transfer and core cooking techniques.', 1, 2),
  sk('cul-food-science', 'Food Science', 'Chemistry, texture and reactions in cooking.', 2, 1),
  sk('cul-flavour', 'Flavour & Seasoning', 'Taste, balance and seasoning craft.', 2, 2),
  sk('cul-baking', 'Baking & Pastry', 'Doughs, batters, ratios and pastry.', 3, 1),
  sk('cul-kitchen-operations', 'Kitchen Operations', 'Menus, costing, yield and workflow.', 3, 2),
  sk('cul-nutrition', 'Nutrition & Dietary Needs', 'Nutrition, allergies and special diets.', 4, 1),
  sk('cul-global-cuisine', 'Global Cuisine', 'Traditions and dishes from around the world.', 4, 2),
];

const culQuestions = [
  // ���� Kitchen Fundamentals ������������������������������������������������������������������������������������������������������
  q('cul-kitchen-basics', 1, 'Mise en place means:', ['Everything in its place, prepared', 'Cooking fast', 'Cleaning later', 'Serving cold'], 0, 'Preparation precedes cooking.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-kitchen-basics', 2, 'Raw chicken must be handled:', ['Separately from ready-to-eat food', 'With ready foods', 'On salads', 'Anywhere'], 0, 'Separation prevents cross-contamination.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-kitchen-basics', 3, 'The danger zone for bacteria is about:', ['4°C to 60°C', '0°C to 4°C', '60°C to 100°C', 'Below 0°C'], 0, 'Bacteria multiply fastest in the danger zone.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-kitchen-basics', 4, 'A cook cuts vegetables then chops raw chicken on the same board. The error is:', ['Cross-contamination', 'Fast work', 'Sharp knives', 'Nothing'], 0, 'Boards must be separated.', { reasoning: 1, knowledge: 1 }, 40),
  q('cul-kitchen-basics', 5, 'A knife slips because the user gripped the blade edge. The correct grip is:', ['Pinch the blade heel, fingers off the edge', 'Hold the edge', 'Grip the tip', 'Nothing'], 0, 'Pinch grips control safely.', { reasoning: 1, knowledge: 1 }, 35),
  // ���� Cooking Methods ����������������������������������������������������������������������������������������������������������������
  q('cul-cooking-methods', 1, 'Sautéing cooks food in:', ['A small amount of fat over high heat', 'Water', 'Steam only', 'Cold oil'], 0, 'Sautés sear in minimal fat.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-cooking-methods', 2, 'Braising combines:', ['Browning then slow simmering in liquid', 'Deep frying', 'Boiling only', 'Grilling'], 0, 'Braising tenderises tough cuts.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-cooking-methods', 3, 'Grilling uses:', ['Radiant heat', 'Only steam', 'Cold air', 'No heat'], 0, 'Grills radiate heat.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-cooking-methods', 4, 'A steak is seared then finished in the oven. The method is:', ['Reverse sear or sear-roast', 'Boiling', 'Poaching', 'Nothing'], 0, 'Two-stage heat controls doneness.', { reasoning: 1, knowledge: 1 }, 40),
  q('cul-cooking-methods', 5, 'A soup boiled hard for an hour loses body and flavour. The better method is:', ['Gentle simmering', 'Higher heat', 'Less liquid', 'Nothing'], 0, 'Simmering preserves quality.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Food Science ����������������������������������������������������������������������������������������������������������������������
  q('cul-food-science', 1, 'Heat denatures proteins, which:', ['Changes their structure and texture', 'Removes flavour', 'Freezes them', 'Nothing'], 0, 'Denaturation transforms food.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-food-science', 2, 'The Maillard reaction creates:', ['Brown colour and savoury flavour', 'Steam', 'Cold food', 'Nothing'], 0, 'Maillard browning builds flavour.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-food-science', 3, 'Starch thickens sauces when:', ['Heated with liquid', 'Frozen', 'Added dry to fat', 'Nothing'], 0, 'Gelatinisation needs heat and water.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-food-science', 4, 'A sauce made with cream splits when boiled hard. The cause is:', ['Emulsion breakdown from heat and agitation', 'Too much salt', 'Cold cream', 'Nothing'], 0, 'Emulsions need gentle heat.', { reasoning: 1, knowledge: 1 }, 40),
  q('cul-food-science', 5, 'A pastry chef adds acid to a caramel and it seizes into lumps. The science is:', ['Sugar crystallisation from disruption', 'Too much heat', 'The pan', 'Nothing'], 0, 'Crystals need stable conditions.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Flavour & Seasoning ��������������������������������������������������������������������������������������������������������
  q('cul-flavour', 1, 'Salt enhances:', ['Flavour perception overall', 'Only sweetness', 'Nothing', 'Colour'], 0, 'Salt amplifies taste.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-flavour', 2, 'Acidity (like lemon) balances:', ['Rich and fatty dishes', 'Only desserts', 'Nothing', 'Soup colour'], 0, 'Acid cuts richness.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-flavour', 3, 'Umami is described as:', ['Savory depth', 'Sweetness', 'Bitterness', 'Spice heat'], 0, 'Umami is savouriness.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-flavour', 4, 'A sauce tastes flat despite salt. The likely missing element is:', ['Acid', 'More heat', 'Less salt', 'Nothing'], 0, 'Acid brightens balance.', { reasoning: 1, knowledge: 1 }, 40),
  q('cul-flavour', 5, 'A cook adds salt at the end and the dish tastes salty but not seasoned. The better practice is:', ['Season in layers throughout cooking', 'Add all at once', 'Use less', 'Nothing'], 0, 'Layered seasoning integrates.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Baking & Pastry ����������������������������������������������������������������������������������������������������������������
  q('cul-baking', 1, 'Baking is more precise than stovetop cooking because:', ['Ratios and chemistry matter', 'Ovens are loud', 'Flour is heavy', 'Nothing'], 0, 'Baking is chemistry.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-baking', 2, 'Yeast produces:', ['Carbon dioxide that leavens dough', 'Sugar only', 'Steam', 'Nothing'], 0, 'Yeast gas lifts bread.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-baking', 3, 'Gluten development gives bread:', ['Structure and chew', 'Colour', 'Shelf life', 'Nothing'], 0, 'Gluten networks hold gas.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-baking', 4, 'A cake sinks in the middle after opening the oven door early. The cause is:', ['Collapsed structure from sudden temperature change', 'Too much sugar', 'The pan size', 'Nothing'], 0, 'Structure needs stable heat.', { reasoning: 1, knowledge: 1 }, 40),
  q('cul-baking', 5, 'A recipe fails in a humid kitchen because flour absorbed moisture. The baker\'s fix is:', ['Adjust hydration and weigh ingredients', 'Add more sugar', 'Bake hotter', 'Nothing'], 0, 'Environmental factors matter.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Kitchen Operations ����������������������������������������������������������������������������������������������������������
  q('cul-kitchen-operations', 1, 'Food cost percentage is:', ['Ingredient cost ÷ selling price', 'Price ÷ cost', 'Sales ÷ staff', 'Nothing'], 0, 'Food cost governs menus.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-kitchen-operations', 2, 'Yield testing measures:', ['Edible portion from raw ingredient', 'Customer satisfaction', 'Staff hours', 'Nothing'], 0, 'Yield drives costing.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-kitchen-operations', 3, 'A prep list organises:', ['Tasks before service', 'The menu prices', 'Customer names', 'Nothing'], 0, 'Prep lists sequence work.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('cul-kitchen-operations', 4, 'A dish costs 2.00 in ingredients but sells for 6.00. Food cost is:', ['33%', '50%', '66%', '12%'], 0, '2 ÷ 6 �0� 33%.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 40),
  q('cul-kitchen-operations', 5, 'A restaurant runs out of a popular dish mid-service. The operational failure is:', ['Poor forecast or prep accuracy', 'Too many customers', 'Fast kitchen', 'Nothing'], 0, 'Planning matches demand.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Nutrition & Dietary Needs ��������������������������������������������������������������������������������������������
  q('cul-nutrition', 1, 'A food allergy means:', ['The immune system reacts to a protein', 'Dislike of food', 'A diet', 'Nothing'], 0, 'Allergies are immune responses.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-nutrition', 2, 'An intolerance differs from an allergy by:', ['Not involving the immune system', 'Being fatal always', 'Being rare', 'Nothing'], 0, 'Intolerances are digestive.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-nutrition', 3, 'Cross-contact means:', ['An allergen reaches food accidentally', 'Tasting dishes', 'Serving fast', 'Nothing'], 0, 'Accidental transfer is cross-contact.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-nutrition', 4, 'A customer says "allergic to nuts" and the chef insists "a tiny bit is fine". The error is:', ['Dismissing a serious allergy risk', 'Good service', 'Efficiency', 'Nothing'], 0, 'Allergies are not negotiable.', { reasoning: 1, knowledge: 1 }, 40),
  q('cul-nutrition', 5, 'A kitchen uses one fryer for fish and vegetarian dishes. The vegan customer\'s dish is:', ['Cross-contaminated', 'Fine', 'Cheaper', 'Nothing'], 0, 'Shared oil transfers allergens.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Global Cuisine ������������������������������������������������������������������������������������������������������������������
  q('cul-global-cuisine', 1, 'Sushi originates from:', ['Japan', 'Mexico', 'Italy', 'Greece'], 0, 'Sushi is Japanese.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-global-cuisine', 2, 'A taco is a dish from:', ['Mexico', 'Thailand', 'Morocco', 'India'], 0, 'Tacos are Mexican.', { knowledge: 1, memory: 0.8 }, 30),
  q('cul-global-cuisine', 3, 'Curry is not one dish because:', ['Regional traditions vary hugely', 'It is one recipe', 'It is a brand', 'Nothing'], 0, 'Curry spans cuisines.', { reasoning: 1, knowledge: 1 }, 35),
  q('cul-global-cuisine', 4, 'A chef serves a "traditional" dish with no regard for its regional ingredients. The critique is:', ['Lost authenticity and context', 'Creativity', 'Efficiency', 'Nothing'], 0, 'Tradition carries meaning.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('cul-global-cuisine', 'A restaurant profits from a cuisine but employs none of its people. Construct the cultural-appropriation analysis: the criteria that separate appreciation from appropriation, the economic and cultural evidence needed, and the concrete practices (attribution, employment, sourcing, education) that would change the assessment.', 'A complete answer gives criteria separating appreciation from appropriation (power, consent, context, benefit), specifies the economic and cultural evidence needed, and proposes concrete practices � attribution, employment, sourcing, education � that would change the assessment of the case.', 'cultural-analysis-and-practice-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const culinary: R1SeedDomain = {
  slug: 'culinary-arts-and-food-science',
  stages: [
    st(1, 'Foundations', 'Kitchen basics and cooking methods.'),
    st(2, 'Science & Taste', 'Food science and flavour craft.'),
    st(3, 'Baking & Business', 'Pastry, menus and operations.'),
    st(4, 'Care & Culture', 'Nutrition, allergies and world cuisine.'),
  ],
  skills: culSkills,
  questions: culQuestions,
};