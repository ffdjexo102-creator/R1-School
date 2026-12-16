// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
function read(rel: string) { return readFileSync(path.join(ROOT, rel), 'utf8'); }

describe('Global Quick AI Tutor — desktop-only, reuse', () => {
  const compSrc = read('src/components/ai/GlobalQuickAI.tsx');
  const shellSrc = read('src/components/layout/AppShell.tsx');
  const chatRouteSrc = read('src/app/api/ai/chat/route.ts');

  it('launcher is desktop-only edge rail and docked panel (no bottom-right FAB)', () => {
    expect(compSrc).toContain('hidden md:block');
    expect(compSrc).toContain('hidden md:flex');
    expect(compSrc).toContain('quick-ai-rail-open');
    expect(compSrc).toContain('quick-ai-sidebar');
    expect(compSrc).toContain('quick-ai-resize-handle');
    expect(compSrc).not.toContain('r1-quick-ai-fab');
    expect(compSrc).not.toContain('neon');
    expect(compSrc).not.toContain('glass');
  });

  it('panel is accessible (role dialog, aria-label, Esc)', () => {
    expect(compSrc).toContain('role="dialog"');
    // The trigger, the panel and the close control each carry an accessible
    // name, and all three resolve through the catalogue so they localize.
    expect(compSrc).toContain("t('quickAi.open')");
    expect(compSrc).toContain("t('quickAi.title')");
    expect(compSrc).toContain("t('quickAi.close')");
    expect(compSrc).toContain('Escape');
  });

  it('reuses existing AI Tutor API and streaming helper, no new backend', () => {
    expect(compSrc).toContain('sendGeminiStreamingMessage');
    expect(read('src/lib/ai/gemini.ts')).toContain("fetch('/api/ai/chat'");
    expect(compSrc).not.toContain('api/ai/quick-chat');
    expect(compSrc).not.toContain('generativelanguage.googleapis.com');
    expect(compSrc).toContain("persona: 'tutor'");
  });

  it('does not make AI request until user interacts', () => {
    // No useEffect with fetch on mount, only inside handleSend
    expect(compSrc).toContain('handleSend');
    expect(compSrc).not.toMatch(/useEffect\([^}]*fetch\('\/api\/ai\/chat/);
    expect(compSrc).toContain('!text');
  });

  it('AppShell injects GlobalQuickAI globally, suppresses it on /ai-tutor and editor workspaces', () => {
    expect(shellSrc).toContain('GlobalQuickAI');
    expect(shellSrc).toContain('/ai-tutor');
    expect(shellSrc).toContain('isAuthPage');
    expect(shellSrc).toContain('isLandingPage');
    expect(shellSrc).toContain('isWelcomePage');
  });

  it('chat route enforces auth, rate limit, welcome gate, and never exposes key', () => {
    expect(chatRouteSrc).toContain('requireAuth');
    expect(chatRouteSrc).toContain('requireWelcomeCompleted');
    expect(chatRouteSrc).toContain('rateLimit');
    expect(chatRouteSrc).toContain('originGuard');
    expect(chatRouteSrc).not.toMatch(/apiKey.*localStorage|localStorage.*apiKey/);
  });

  it('full AI Tutor page still exists and is not replaced', () => {
    expect(read('src/app/(workspace)/ai-tutor/page.tsx')).toContain('Study Assistant');
    expect(shellSrc).toContain('GlobalQuickAI');
    // No separate Studio product: the Assistant is the single primary experience.
    expect(shellSrc).not.toContain('isStudioPage');
  });
});
