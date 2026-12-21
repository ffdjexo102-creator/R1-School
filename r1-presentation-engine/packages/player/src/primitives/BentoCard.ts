import type { SlideElement } from '@r1/contracts';
import { el } from './dom';
import type { PrimitiveRenderContext, RenderedPrimitive } from './types';

type BentoElement = Extract<SlideElement, { primitive: 'BentoCard' }>;

export function renderBentoCard(node: BentoElement, ctx: PrimitiveRenderContext): RenderedPrimitive {
  const { title, childrenPrimitives, surface } = node.props;
  const card = el('article', {
    className: 'r1p-bento',
    attrs: { 'data-surface': surface },
  });

  if (title) {
    card.appendChild(el('h3', { className: 'r1p-bento-title', attrs: { dir: 'auto' }, text: title }));
  }

  const body = el('div', { className: 'r1p-bento-body' });
  const cleanups: Array<() => void> = [];

  for (const child of childrenPrimitives) {
    const rendered = ctx.renderChild(child as SlideElement);
    body.appendChild(rendered.element);
    if (rendered.cleanup) cleanups.push(rendered.cleanup);
  }

  card.appendChild(body);

  return {
    element: card,
    cleanup: cleanups.length > 0 ? () => cleanups.forEach((fn) => fn()) : undefined,
  };
}
