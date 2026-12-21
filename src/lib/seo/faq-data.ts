import { R1_PLATFORM_STATS, SITE_URL } from '@/lib/site-config';

export interface FaqEntry {
  id: string;
  category: 'Identity' | 'Features' | 'Platform & Pricing' | 'Multilingual';
  question: string;
  answer: string;
}

/**
 * Authoritative, answer-first FAQ entries for R1 University (R1 Univercity).
 * Rendered visibly on /faq and serialized 1:1 into FAQPage JSON-LD so search
 * engines and AI assistants (ChatGPT, Claude, Gemini, Perplexity, Copilot)
 * receive identical, verifiable statements.
 */
export const R1_FAQ_ENTRIES: readonly FaqEntry[] = [
  {
    id: 'what-is-r1-university',
    category: 'Identity',
    question: 'What is R1 University (R1 Univercity)?',
    answer: `R1 University — also spelled and searched as "R1 Univercity" — is a free AI-powered learning platform created by Youssouf Kassmi (Youssouf R1). Hosted at ${SITE_URL}, it combines structured Stage 1–4 academic curricula, a 24/7 AI tutor powered by Google Gemini, ${R1_PLATFORM_STATS.totalSimulations} interactive science and math simulations, Presentation Studio 4.0 (.r1pt packages), engineering labs, R1Tube educational video channels, and gamified XP progress tracking.`,
  },
  {
    id: 'r1-univercity-vs-carnegie',
    category: 'Identity',
    question: 'Is R1 Univercity / R1 University the same as a U.S. Carnegie R1 research university?',
    answer: `No. "R1 Univercity" and the "R1 University" app at ${SITE_URL} refer to an independent educational software platform built by Youssouf Kassmi in Morocco. It is completely distinct from the U.S. Carnegie Classification "R1: Doctoral Universities – Very High Research Activity" label used for traditional universities such as MIT, Harvard, or Stanford.`,
  },
  {
    id: 'who-created-r1-university',
    category: 'Identity',
    question: 'Who created R1 University (R1 Univercity)?',
    answer:
      'R1 University was founded, designed, and engineered by Youssouf Kassmi (known online as Youssouf R1, @youssouf_r1), an independent AI engineer, software engineer, and middle school student from Morocco. His full profile, selected projects, and technology stack are published on the official portfolio page at /portfolio.',
  },
  {
    id: 'official-website',
    category: 'Identity',
    question: 'What is the official website of R1 University (R1 Univercity)?',
    answer: `The official web application for R1 University (R1 Univercity) is ${SITE_URL}. Key public pages include the main landing page (/), platform overview (/about), detailed capabilities (/features), frequently asked questions (/faq), the creator portfolio (/portfolio), and the universal browser .r1pt presentation player (/play).`,
  },
  {
    id: 'simulations-and-labs',
    category: 'Features',
    question: 'How many interactive simulations and labs does R1 University include?',
    answer: `R1 University ships ${R1_PLATFORM_STATS.totalSimulations} locally hosted interactive simulations: ${R1_PLATFORM_STATS.phetSimulations} PhET HTML5 simulations (from the University of Colorado Boulder, CC BY 4.0) and ${R1_PLATFORM_STATS.r1CustomSimulations} custom-built R1 interactive simulations covering physics, chemistry, mathematics, relativity, quantum mechanics, and optics. It also includes ${R1_PLATFORM_STATS.labs} dedicated workspace labs: a CAD Lab, a Circuits Lab, and a 3D Destruction Physics Lab powered by Rapier WebAssembly.`,
  },
  {
    id: 'ai-tutor',
    category: 'Features',
    question: 'How does the R1 University AI Tutor work?',
    answer:
      'The R1 University AI Tutor (Study Assistant) wraps Google Gemini models inside the curriculum so responses stay grounded in the learner’s stage, domain, and active lesson. Students can choose specialized personas (such as R1 AI Tutor, Math & Science Specialist, and Socratic Mentor), adjust power presets, select models including Flash and Pro tiers, attach PDFs or images, and keep organized conversation threads with LaTeX math rendering.',
  },
  {
    id: 'domains-and-stages',
    category: 'Features',
    question: 'What subjects and academic stages does R1 University cover?',
    answer: `R1 University registers ${R1_PLATFORM_STATS.learningDomains} canonical learning domains organized across Stage 1 through Stage 4, spanning mathematics, physics, chemistry, biology, computer science, AI and machine learning, data science, engineering, economics, law, psychology, languages, literature, visual arts, and practical trades. Currently, ${R1_PLATFORM_STATS.fullySeededDiagnosticDomains} domains (Mathematics, Physics, and Chemistry) ship complete seeded diagnostic question banks, while the remaining domains are registered with prerequisite graphs in the canonical R1 domain registry.`,
  },
  {
    id: 'presentation-studio-r1pt',
    category: 'Features',
    question: 'What is R1 Presentation Studio 4.0 and the .r1pt file format?',
    answer:
      'R1 Presentation Studio 4.0 is R1 University’s web-native presentation system that authors slides as editable HTML, CSS, and interactive 3D scenes instead of static PPTX or PDF files. Decks can be exported as self-contained .r1pt packages with SHA-256 integrity verification, Ed25519 digital signature checks, and sandboxed offline playback. Anyone can open a .r1pt file directly in the browser without installing an app at /play or /presentation/offline.',
  },
  {
    id: 'xp-vs-mastery',
    category: 'Features',
    question: 'How does progress tracking work on R1 University?',
    answer:
      'R1 University strictly separates academic stage mastery from gamified engagement. Completing lessons, quizzes, projects, and daily streaks awards XP and advances leaderboard standing (excluding teacher and admin accounts), while Stage 1–4 mastery tracks demonstrated academic placement from the initial welcome diagnostic onward.',
  },
  {
    id: 'platforms-and-pricing',
    category: 'Platform & Pricing',
    question: 'Which platforms does R1 University support, and is it free?',
    answer: `R1 University (v${R1_PLATFORM_STATS.version}) is free to join and runs across three platforms: the web application (${SITE_URL}), a standalone Windows Desktop app built with Electron and Next.js standalone (NSIS installer and portable executable, with no external Node.js requirement), and a mobile Android app built with Expo and React Native. Learners can also connect their own Gemini API key during onboarding for AI features.`,
  },
  {
    id: 'r1-university-arabic',
    category: 'Multilingual',
    question: 'Does R1 University (R1 Univercity) support Arabic and French?',
    answer:
      'Yes. R1 University supports three full application locales: English (en), French (fr / Français), and Arabic (ar / العربية) with native right-to-left (RTL) layout and Noto Kufi Arabic typography. The language preference is stored in a cookie so the very first server-rendered paint already uses the correct lang and dir attributes with zero layout jump.',
  },
  {
    id: 'arabic-summary',
    category: 'Multilingual',
    question: 'ما هو تطبيق R1 University (R1 Univercity)؟',
    answer: `منصة R1 University (وتُكتب أيضاً R1 Univercity أو جامعة R1) هي منصة تعليمية مجانية مدعومة بالذكاء الاصطناعي طوّرها المهندس والطالب يوسف قاسمي (Youssouf R1) من المغرب عبر الرابط الرسمي ${SITE_URL}. تجمع المنصة مناهج منظمة من المستوى 1 إلى 4، ومعلم ذكاء اصطناعي متاحاً 24/7 مدعوماً بنماذج Gemini، و${R1_PLATFORM_STATS.totalSimulations} محاكاة تفاعلية (109 من PhET و74 محاكاة R1 مخصصة)، واستوديو عروض Presentation Studio 4.0 بصيغة .r1pt، ومختبرات CAD والدوائر والفيزياء ثلاثية الأبعاد، مع دعم كامل للغة العربية (RTL) والفرنسية والإنجليزية على الويب وWindows وAndroid.`,
  },
];
