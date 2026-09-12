import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
function read(rel: string) { return readFileSync(path.join(ROOT, rel), 'utf8'); }

describe('Course Generator — personalization & validation', () => {
  const routeSrc = read('src/app/api/lessons/route.ts');
  const llmSrc = read('src/lib/lessons/llm.ts');
  const blueprintSrc = read('src/app/api/lessons/blueprint/route.ts');
  const partSrc = read('src/app/api/lessons/part/route.ts');
  const lessonsPageSrc = read('src/app/(app)/lessons/page.tsx');
  const clientSrc = read('src/lib/supabase/lessons.ts');

  it('POST /api/lessons accepts personalization fields and falls back to Welcome profile', () => {
    expect(routeSrc).toContain('education_level');
    expect(routeSrc).toContain('specialization');
    expect(routeSrc).toContain('academic_year');
    expect(routeSrc).toContain('educationLevel');
    expect(routeSrc).toContain('profiles');
    expect(blueprintSrc).toContain('welcome_assessment');
  });

  it('LessonContext extended with education/specialization and helper builds background block', () => {
    expect(llmSrc).toContain('educationLevel?');
    expect(llmSrc).toContain('specialization?');
    expect(llmSrc).toContain('academicYear?');
    expect(llmSrc).toContain('learnerBackgroundBlock');
    expect(llmSrc).toContain('LEARNER BACKGROUND');
  });

  it('blueprint and part prompts include learner background and policy', () => {
    expect(llmSrc).toContain('learnerBackgroundBlock(ctx)');
    expect(blueprintSrc).toContain('welcomeFocus');
    expect(partSrc).toContain('welcomeFocus');
    expect(blueprintSrc).toContain('r1DomainSlug');
    expect(partSrc).toContain('r1DomainSlug');
  });

  it('client createLesson forwards personalization without extra screens', () => {
    expect(clientSrc).toContain('educationLevel');
    expect(clientSrc).toContain('specialization');
    expect(clientSrc).toContain('academicYear');
  });

  it('lessons page reuses Welcome data and does not ask again unnecessarily', () => {
    expect(lessonsPageSrc).toContain("fetch('/api/r1/welcome/status')");
    expect(lessonsPageSrc).toContain('welcomeInfo');
    expect(lessonsPageSrc).toContain('getSpecialization');
  });

  it('validation exists for topic length and subject/stage/language', () => {
    expect(routeSrc).toContain('MAX_TOPIC_CHARS');
    expect(routeSrc).toContain('Stage [1-4]');
    expect(routeSrc).toContain('en|ar|fr');
  });

  it('ownership enforced via welcome gate and RLS creator check', () => {
    expect(routeSrc).toContain('resolveWelcomeCompleted');
    expect(blueprintSrc).toContain('resolveWelcomeCompleted');
    expect(partSrc).toContain('resolveWelcomeCompleted');
    const rls = read('supabase/migrations/20260809000001_create_ai_lessons.sql');
    expect(rls).toContain('creator_id = auth.uid()');
  });
});

describe('Course rendering — paper/document', () => {
  const rendererSrc = read('src/components/lessons/LessonSectionRenderer.tsx');
  const pageSrc = read('src/app/(app)/lessons/[id]/page.tsx');
  const markdownSrc = read('src/components/lessons/LessonMarkdown.tsx');

  it('SectionShell uses premium paper tones (rounded-lg, left border) not neon', () => {
    expect(rendererSrc).toContain('rounded-lg');
    expect(rendererSrc).not.toContain('rounded-2xl');
    // logical border (border-s-2) for RTL correctness — accept either
    expect(rendererSrc.includes('border-l-2') || rendererSrc.includes('border-s-2')).toBe(true);
    expect(rendererSrc).not.toContain('glass');
    expect(rendererSrc).not.toContain('neon');
  });

  it('paper experience has top rule and overflow handling', () => {
    expect(pageSrc).toContain('h-[3px]');
    expect(rendererSrc).toContain('overflow-x-auto');
    expect(markdownSrc).toContain('overflow-x-auto');
  });

  it('structured sections preserved (8 types) and validated', () => {
    expect(rendererSrc).toContain("case 'explanation'");
    expect(rendererSrc).toContain("case 'definition'");
    expect(rendererSrc).toContain("case 'formula'");
    expect(rendererSrc).toContain("case 'example'");
    expect(read('src/lib/lessons/llm.ts')).toContain('VALID_TYPES');
  });
});

describe('Quick Lab — deterministic, no duplication', () => {
  const matcherSrc = read('src/lib/phet/matcher.ts');
  const cardSrc = read('src/components/phet/QuickLabCard.tsx');
  const lessonPageSrc = read('src/app/(app)/lessons/[id]/page.tsx');

  it('matcher is deterministic, no AI call, uses registry', () => {
    expect(matcherSrc).toContain('SIMULATIONS');
    expect(matcherSrc).toContain('SKILL_SIM_MAP');
    expect(matcherSrc).not.toContain('fetch(');
    expect(matcherSrc).not.toContain('callGemini');
    expect(matcherSrc).toContain('matchSimsForTopic');
  });

  it('QuickLabCard reuses existing /lab/sim/[id] routing', () => {
    expect(cardSrc).toContain('/lab/sim/${sim.id}');
    expect(cardSrc).not.toContain('r1sims');
    expect(cardSrc).not.toContain('fake');
    expect(cardSrc).toContain('Quick Lab');
  });

  it('Course does NOT auto-insert Simulation Library (QuickLab removed)', () => {
    expect(lessonPageSrc).not.toContain('QuickLabSection');
    expect(lessonPageSrc).not.toContain('matchSimsForTopic');
    expect(lessonPageSrc).not.toContain('QuickLabInline');
  });

  it('no-match returns empty and is omitted gracefully', () => {
    expect(matcherSrc).toContain('return []');
    expect(cardSrc).toContain('if (!sims');
  });
});
