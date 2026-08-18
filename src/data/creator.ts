/**
 * Structured profile data for the Creator / Founder section.
 * Treated as data — the UI is designed around it, never a biography.
 */
export const CREATOR = {
  name: 'Youssouf Kassmi',
  creatorName: 'Youssouf R1',
  age: 14,
  country: 'Morocco',
  education: 'Middle School',
  grade: '3rd Year Middle School',
  role: 'AI Engineer',
  otherRoles: ['Software Engineer', 'Independent Builder', 'Student', 'Content Creator'],
  interests: [
    'Artificial Intelligence',
    'LLMs',
    'AI Engineering',
    'Software Engineering',
    'Education Technology',
    'UI/UX',
    'Creative Technology',
  ],
  stack: {
    languages: ['Java', 'Python', 'C++', 'C#', 'TypeScript', 'HTML', 'CSS'],
    frameworks: ['React', 'Next.js', 'React Native', 'Expo', 'Tailwind CSS', 'Supabase', 'Firebase'],
    tools: [
      'GitHub',
      'Bruno',
      'Blender',
      'After Effects',
      'Premiere Pro',
      'Photoshop',
      'PowerPoint',
      'Excel',
      'Linux',
    ],
  },
  projects: [
    {
      name: 'R1 University',
      tag: 'Flagship',
      description: 'Education Technology Platform',
    },
    {
      name: 'R1 Presentations / R1 Studio Creator AI',
      tag: 'AI Systems',
      description:
        'AI-powered web-native presentation system using HTML/CSS instead of traditional PPTX/PDF formats.',
    },
  ],
  socials: [
    { label: 'Instagram', handle: '@youssouf_r1', url: 'https://instagram.com/youssouf_r1' },
    { label: 'YouTube', handle: '@youssouf_r1', url: 'https://youtube.com/@youssouf_r1' },
  ],
  portfolioUrl: '/portfolio',
} as const;
