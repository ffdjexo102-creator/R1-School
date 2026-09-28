// ─── Agent context: authored-code awareness ────────────────────────────────
// The agent edits code blocks blind unless the digest says a block exists.
// hasCode/codeBytes expose presence + size (never source) so the model can
// decide when set_custom_code is the right tool without dumping markup.
import { describe, expect, it } from 'vitest';
import { buildAgentContext } from './context';
import type { Presentation } from '../schema';

function docWith(elements: unknown[]): Presentation {
  return {
    id: 'deck-1',
    title: 'T',
    slides: [
      { id: 's1', name: 'One', elements, groups: [] } as unknown as Presentation['slides'][number],
    ],
  } as unknown as Presentation;
}

describe('agent context code digest', () => {
  it('marks html blocks with code presence and byte size, never source', () => {
    const ctx = buildAgentContext(
      docWith([
        { id: 'el-code', kind: 'html', x: 0, y: 0, w: 100, h: 100, code: { html: '<b>hi</b>', css: '.x{}', js: '1' } },
        { id: 'el-rect', kind: 'rect', x: 0, y: 0, w: 10, h: 10 },
      ]),
      { slideId: 's1', elementIds: [] },
    );
    const code = ctx.currentSlide?.elements.find((e) => e.id === 'el-code');
    expect(code?.hasCode).toBe(true);
    expect(code?.codeBytes).toBe('<b>hi</b>'.length + '.x{}'.length + '1'.length);
    expect(JSON.stringify(ctx)).not.toContain('<b>hi</b>');
    const rect = ctx.currentSlide?.elements.find((e) => e.id === 'el-rect');
    expect(rect?.hasCode).toBeUndefined();
  });
});
