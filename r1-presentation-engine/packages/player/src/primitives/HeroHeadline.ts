import type { SlideElement } from '@r1/contracts';
import { el } from './dom';
import type { RenderedPrimitive } from './types';

type HeroElement = Extract<SlideElement, { primitive: 'HeroHeadline' }>;

export function renderHeroHeadline(node: HeroElement): RenderedPrimitive {
  const { title, subtitle, align, emphasis } = node.props;
  const wrap = el('div', {
    className: 'r1p-hero',
    attrs: { 'data-align': align, 'data-emphasis': emphasis, dir: 'auto' },
  });

  const h1 = el('h1', { className: 'r1p-hero-title', attrs: { dir: 'auto' }, text: title });
  wrap.appendChild(h1);

  if (subtitle) {
    const sub = el('p', { className: 'r1p-hero-subtitle', attrs: { dir: 'auto' }, text: subtitle });
    wrap.appendChild(sub);
  }

  return { element: wrap };
}
