import type { SlideElement } from '@r1/contracts';
import { createIcon, el } from './dom';
import type { PrimitiveRenderContext, RenderedPrimitive } from './types';

type FlowElement = Extract<SlideElement, { primitive: 'ProcessFlow' }>;

export function renderProcessFlow(node: FlowElement, ctx: PrimitiveRenderContext): RenderedPrimitive {
  const { steps, orientation } = node.props;
  const wrap = el('ol', {
    className: 'r1p-flow',
    attrs: { 'data-orientation': orientation, style: 'margin:0;padding:0;list-style:none;' },
  });

  steps.forEach((step, idx) => {
    const item = el('li', { className: 'r1p-flow-step' });
    item.appendChild(el('span', { className: 'r1p-flow-index', text: String(idx + 1).padStart(2, '0') }));
    item.appendChild(el('span', { className: 'r1p-flow-label', attrs: { dir: 'auto' }, text: step.label }));
    if (step.detail) {
      item.appendChild(el('span', { className: 'r1p-flow-detail', attrs: { dir: 'auto' }, text: step.detail }));
    }
    wrap.appendChild(item);

    if (idx < steps.length - 1) {
      const arrow = el('span', { className: 'r1p-flow-arrow', attrs: { 'aria-hidden': 'true' } });
      arrow.appendChild(createIcon(ctx.dir === 'rtl' ? 'arrow-left' : 'arrow-right', 18));
      wrap.appendChild(arrow);
    }
  });

  return { element: wrap };
}
