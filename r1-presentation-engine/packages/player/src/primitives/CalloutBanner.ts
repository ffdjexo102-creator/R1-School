import type { SlideElement } from '@r1/contracts';
import { createIcon, el } from './dom';
import type { RenderedPrimitive } from './types';

type CalloutElement = Extract<SlideElement, { primitive: 'CalloutBanner' }>;

export function renderCalloutBanner(node: CalloutElement): RenderedPrimitive {
  const { label, message, variant } = node.props;
  const box = el('aside', {
    className: 'r1p-callout',
    attrs: { role: 'note', 'data-variant': variant },
  });

  const iconWrap = el('span', { className: 'r1p-callout-icon', attrs: { 'aria-hidden': 'true' } });
  iconWrap.appendChild(createIcon(variant, 20));

  const content = el('div', { className: 'r1p-callout-content' });
  content.appendChild(el('span', { className: 'r1p-callout-label', attrs: { dir: 'auto' }, text: label }));
  content.appendChild(el('span', { className: 'r1p-callout-message', attrs: { dir: 'auto' }, text: message }));

  box.appendChild(iconWrap);
  box.appendChild(content);
  return { element: box };
}
