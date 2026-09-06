import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('P1-04 — Welcome fallback semantics (insufficient_evidence)', () => {
  const genSrc = read('src/app/api/r1/welcome/generate/route.ts');
  const completeSrc = read('src/app/api/r1/welcome/complete/route.ts');
  const pageSrc = read('src/app/(welcome)/welcome/page.tsx');

  it('generate route marks every fallback with insufficient_evidence: true and a warning', () => {
    // no_api_key
    expect(genSrc).toContain("reason: 'no_api_key'");
    expect(genSrc).toContain('insufficient_evidence: true');
    // gemini_error
    expect(genSrc).toContain("reason: 'gemini_error'");
    // malformed_json
    expect(genSrc).toContain("reason: 'malformed_json'");
    // schema_invalid
    expect(genSrc).toContain("reason: 'schema_invalid'");
    // Each fallback must carry a warning about offline/not diagnostic
    expect(genSrc).toContain('offline general placement');
    expect(genSrc).toContain('not a diagnostic');
    // Must contain the warning text for retry
    expect(genSrc).toContain('Connect your AI and retry');
  });

  it('generate route marks gemini success with insufficient_evidence: false', () => {
    expect(genSrc).toContain("source: 'gemini'");
    expect(genSrc).toContain('insufficient_evidence: false');
  });

  it('generate route uses centralized resolveAiKey (P1-03) not inline env chain for fallback decision', () => {
    expect(genSrc).toContain('resolveAiKey');
    expect(genSrc).toContain("from '@/lib/ai/resolve-key'");
  });

  it('complete route accepts source/insufficient_evidence and persists them', () => {
    expect(completeSrc).toContain("source: z.enum(['gemini', 'fallback']).optional()");
    expect(completeSrc).toContain('insufficient_evidence: z.boolean().optional()');
    expect(completeSrc).toContain('const source = data.source');
    expect(completeSrc).toContain('insufficientEvidence');
    expect(completeSrc).toContain('insufficient_evidence: insufficientEvidence');
    // Fallback must clear strong/weak (not treated as high-confidence)
    expect(completeSrc).toContain('strongSubjects: insufficientEvidence ? [] : strongSubjects');
    expect(completeSrc).toContain('weakSubjects: insufficientEvidence ? [] : weakSubjects');
    expect(completeSrc).toContain('Offline general placement');
  });

  it('welcome page captures provenance (source/insufficient/warning) and surfaces retry UI', () => {
    expect(pageSrc).toContain('assessmentSource');
    expect(pageSrc).toContain('insufficientEvidence');
    expect(pageSrc).toContain('assessmentWarning');
    expect(pageSrc).toContain("setAssessmentSource");
    expect(pageSrc).toContain('insufficient_evidence');
    // Banner and affordance
    expect(pageSrc).toContain('Offline general placement — not a diagnostic');
    expect(pageSrc).toContain('Offline placement — not a diagnostic');
    expect(pageSrc).toContain('Reconnect AI & regenerate');
    expect(pageSrc).toContain('Offline • not diagnostic');
    // Finish sends provenance to complete
    expect(pageSrc).toContain('source: assessmentSource');
    expect(pageSrc).toContain('insufficient_evidence: insufficientEvidence');
  });

  it('complete route recommendation is generic when insufficient_evidence', () => {
    expect(completeSrc).toContain('if (insufficientEvidence)');
    expect(completeSrc).toContain('Offline general placement');
    expect(completeSrc).toContain('not an AI diagnostic');
  });

  it('learning-policy downstream is protected: fallback clears strong/weak so adaptive logic sees conservative start', () => {
    // The welcome_assessment is the upstream for buildLessonPolicyContext and r1 engine
    // By clearing strong/weak when insufficient, we prevent downstream from treating it as high-confidence
    expect(completeSrc).toContain('strongSubjects: insufficientEvidence ? []');
    expect(completeSrc).toContain('welcomeSnapshot');
    expect(completeSrc).toContain('source');
  });
});
