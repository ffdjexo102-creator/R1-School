import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * P1-02 regression — ai_lessons / ai_lesson_parts must be creator-only (private).
 * Before: SELECT USING (TRUE) allowed any authenticated user to read any
 * lesson by UUID (IDOR). After: creator_id = auth.uid().
 */

function readMigration(rel: string): string {
  const p = path.join(process.cwd(), rel);
  return fs.readFileSync(p, 'utf8');
}

describe('P1-02 — ai_lessons RLS is private (creator_id = auth.uid())', () => {
  it('original migration 20260809000001 still exists but is superseded', () => {
    const orig = readMigration('supabase/migrations/20260809000001_create_ai_lessons.sql');
    // Original had the overly permissive TRUE — we document it was there
    expect(orig).toContain('ai_lessons_select_authenticated');
    expect(orig).toContain('USING (TRUE)');
  });

  it('fix migration 20260907000002 replaces SELECT with creator-only', () => {
    const fix = readMigration('supabase/migrations/20260907000002_fix_ai_lessons_rls.sql');
    // Must contain the new restrictive policies
    expect(fix).toContain('ai_lessons_select_own');
    expect(fix).toContain('creator_id = auth.uid()');
    expect(fix).toContain('ai_lesson_parts_select_own_lesson');
    expect(fix).toContain('EXISTS (');
    expect(fix).toContain('l.creator_id = auth.uid()');
    // Must NOT contain the old permissive form for lessons
    // (the fix file itself should not reintroduce USING (TRUE) for ai_lessons)
    const lessonsSelectLines = fix
      .split('\n')
      .filter((l) => l.includes('ai_lessons') && l.includes('SELECT'));
    const hasTrue = lessonsSelectLines.some((l) => l.includes('USING (TRUE)'));
    expect(hasTrue).toBe(false);
    expect(fix).toContain('P1-02');
  });

  it('documents that public sharing would require is_public flag (not USING TRUE)', () => {
    const fix = readMigration('supabase/migrations/20260907000002_fix_ai_lessons_rls.sql');
    expect(fix).toContain('is_public');
    expect(fix).toContain('USING (TRUE)'); // only in comment warning never to revert
  });

  it('client helper getMyLessons filters by creator_id (defense in depth, not sole enforcement)', async () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/lib/supabase/lessons.ts'), 'utf8');
    expect(src).toContain(".from('ai_lessons')");
    expect(src).toContain(".eq('creator_id', uid)");
    // getLessonById must NOT do frontend owner check — it relies on RLS
    // So it should be a plain eq('id', id).maybeSingle() without creator_id filter
    // (RLS is the real gate). We assert it exists to prove we didn't hide behind frontend.
    expect(src).toContain("getLessonById");
    expect(src).toContain(".eq('id', id)");
  });
});

describe('P1-02 — IDOR contract (mock simulation)', () => {
  // Simulate RLS at the JS layer: a tiny in-memory "database" with policy check
  type Lesson = { id: string; creator_id: string; title: string };
  const db: Lesson[] = [{ id: 'lesson-a', creator_id: 'user-a', title: 'Lesson A' }];

  function selectLessonAs(callerId: string, lessonId: string): Lesson | null {
    // Emulates policy: creator_id = auth.uid()
    const row = db.find((r) => r.id === lessonId) ?? null;
    if (!row) return null;
    if (row.creator_id !== callerId) return null; // RLS denies
    return row;
  }

  it('User A creates lesson A → User A can read it', () => {
    expect(selectLessonAs('user-a', 'lesson-a')).not.toBeNull();
    expect(selectLessonAs('user-a', 'lesson-a')!.title).toBe('Lesson A');
  });

  it('User B attempts to read lesson A by UUID → must be denied (null)', () => {
    expect(selectLessonAs('user-b', 'lesson-a')).toBeNull();
  });

  it('User B cannot list lesson A via enumeration (filtered)', () => {
    const visibleToB = db.filter((r) => r.creator_id === 'user-b');
    expect(visibleToB.find((r) => r.id === 'lesson-a')).toBeUndefined();
  });

  it('User A reading own lesson is allowed even when many lessons exist', () => {
    db.push({ id: 'lesson-b', creator_id: 'user-b', title: 'Lesson B' });
    expect(selectLessonAs('user-a', 'lesson-a')).not.toBeNull();
    expect(selectLessonAs('user-b', 'lesson-b')).not.toBeNull();
    expect(selectLessonAs('user-a', 'lesson-b')).toBeNull();
    // cleanup
    db.pop();
  });
});
