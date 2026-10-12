// ─── Visual objects: migration + pipeline contract tests ────────────────────
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
function read(rel: string) {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('lesson_visual_objects migration (P1-02 creator-only convention)', () => {
  const sql = read('supabase/migrations/20260922000000_lesson_visual_objects.sql');

  it('creates the generic visual-object table (no per-type tables)', () => {
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.lesson_visual_objects');
    expect(sql).toContain("type TEXT NOT NULL CHECK (type IN ('timeline', 'graph', 'diagram'))");
    expect(sql).toContain('version INT NOT NULL DEFAULT 1');
    expect(sql).toContain('data JSONB NOT NULL');
  });

  it('SELECT is creator-only via the parent lesson (never USING TRUE)', () => {
    expect(sql).toContain('lesson_visual_objects_select_own_lesson');
    expect(sql).toContain('l.creator_id = auth.uid()');
    expect(sql).not.toContain('USING (TRUE)');
  });

  it('writes are restricted to the lesson creator', () => {
    expect(sql).toContain('lesson_visual_objects_insert_own_lesson');
    expect(sql).toContain('lesson_visual_objects_update_own_lesson');
    expect(sql).toContain('lesson_visual_objects_delete_own_lesson');
  });
});

describe('lesson part pipeline carries visuals additively', () => {
  const llmSrc = read('src/lib/lessons/llm.ts');
  const typesSrc = read('src/lib/lessons/types.ts');
  const partRouteSrc = read('src/app/api/lessons/part/route.ts');

  it('GeneratedLessonPart has optional visuals (existing parts unaffected)', () => {
    expect(typesSrc).toContain('visuals?: VisualBlock[]');
  });

  it('part prompt teaches visual-need decision and structured-only output', () => {
    expect(llmSrc).toContain('visual_need');
    expect(llmSrc.toLowerCase()).toContain('never svg, html');
    expect(llmSrc).toContain('pixel coordinates');
    expect(llmSrc).toContain('Normal explanatory text');
    expect(llmSrc).toContain('At most ONE visual per part');
  });

  it('part validation attaches visuals with safe fallback (never fails the part)', () => {
    expect(llmSrc).toContain('validateVisuals(raw.visuals)');
    expect(llmSrc).toContain('...(visuals.length > 0 ? { visuals } : {})');
  });

  it('existing section validation is untouched (8 structured types)', () => {
    expect(llmSrc).toContain('VALID_TYPES');
    expect(partRouteSrc).toContain('validateLessonPart');
  });
});

describe('visual UI follows the R1 editorial system (no parallel design language)', () => {
  const block = read('src/components/lessons/visuals/VisualObjectBlock.tsx');
  const toolbar = read('src/components/lessons/visuals/VisualToolbar.tsx');
  const timeline = read('src/components/lessons/visuals/TimelineRenderer.tsx');

  it('uses lesson chrome tokens (rounded-lg, slate borders, dark mode)', () => {
    for (const src of [block, timeline]) {
      expect(src).toContain('rounded-lg');
      expect(src).toContain('dark:');
      expect(src).not.toContain('neon');
    }
    expect(block).toContain('border-slate-200');
  });

  it('shares one toolbar/history across all three types (no duplication)', () => {
    expect(toolbar).toContain('onUndo');
    expect(toolbar).toContain('onRedo');
    expect(block).toContain('VisualToolbar');
    expect(block).toContain('VisualObjectRenderer');
    expect(block).toContain('VisualObjectEditor');
  });

  it('renderers never crash the lesson (error boundary)', () => {
    const renderer = read('src/components/lessons/visuals/VisualObjectRenderer.tsx');
    expect(renderer).toContain('VisualErrorBoundary');
    expect(renderer).toContain('TimelineRenderer');
    expect(renderer).toContain('GraphRenderer');
    expect(renderer).toContain('DiagramRenderer');
  });
});
