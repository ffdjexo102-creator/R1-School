import { describe, expect, it } from 'vitest';
import { sanitizeCustomCode } from './custom-code';
import {
  AGENT_ICON_CATALOG_PROMPT,
  R1_ICON_NAMES,
  inferIconForText,
  renderR1IconSvg,
  renderSubjectIllustrationSvg,
} from './icons';

describe('R1 vector icon & illustration engine', () => {
  it('renders every named icon through the canonical sanitizer without stripping', () => {
    for (const name of R1_ICON_NAMES) {
      const svg = renderR1IconSvg(name, { size: 24, color: '#10b981' });
      expect(svg).toContain('<svg');
      expect(svg).toContain('viewBox="0 0 24 24"');
      const clean = sanitizeCustomCode({ html: `<div>${svg}</div>`, css: '', js: '' }, 'r1cc-test');
      expect(clean.ok, name).toBe(true);
      if (clean.ok) {
        expect(clean.value.html).toContain('<svg');
      }
    }
  });

  it('infers domain-appropriate icons for slide headings and metrics', () => {
    expect(inferIconForText('3 open risks this term')).toBe('alert');
    expect(inferIconForText('94% assignment completion')).toBe('chart');
    expect(inferIconForText('Clinical patient triage workflow')).toBe('heart-pulse');
    expect(inferIconForText('Market CAGR growth forecast')).toBe('trend-up');
    expect(inferIconForText('HIPAA security compliance')).toBe('shield');
    expect(inferIconForText('Q4 launch roadmap')).toBe('clock');
  });

  it('renders a safe, escaped procedural SVG illustration for image slots', () => {
    const svg = renderSubjectIllustrationSvg('AI clinical triage <script>alert(1)</script> dashboard');
    expect(svg).toContain('<svg');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
    const clean = sanitizeCustomCode({ html: svg, css: '', js: '' }, 'r1cc-slot');
    expect(clean.ok).toBe(true);
  });

  it('exposes a concise inline SVG icon catalog for agent prompts', () => {
    expect(AGENT_ICON_CATALOG_PROMPT).toContain('chart');
    expect(AGENT_ICON_CATALOG_PROMPT).toContain('heart-pulse');
    expect(AGENT_ICON_CATALOG_PROMPT).toContain('shield');
  });
});
