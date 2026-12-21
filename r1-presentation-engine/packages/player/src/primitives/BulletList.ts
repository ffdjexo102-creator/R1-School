import type { SlideElement } from '@r1/contracts';
import { createIcon, el, renderTextSpans } from './dom';
import type { RenderedPrimitive } from './types';

type BulletElement = Extract<SlideElement, { primitive: 'BulletList' }>;

export function renderBulletList(node: BulletElement): RenderedPrimitive {
  const { items, style } = node.props;
  const listTag = style === 'number' ? 'ol' : 'ul';
  const list = el(listTag, { className: 'r1p-bullets', attrs: { 'data-list-style': style } });

  items.forEach((item, idx) => {
    const li = el('li', { className: 'r1p-bullet-item' });
    const marker = el('span', { className: 'r1p-bullet-marker', attrs: { 'aria-hidden': 'true' } });

    if (style === 'number') {
      marker.appendChild(document.createTextNode(`${idx + 1}.`));
    } else if (style === 'check') {
      marker.appendChild(createIcon('check', 16));
    } else {
      marker.appendChild(el('span', { className: 'r1p-bullet-dot' }));
    }

    const text = el('span', { className: 'r1p-bullet-text', attrs: { dir: 'auto' } });
    renderTextSpans(text, item.spans);

    li.appendChild(marker);
    li.appendChild(text);
    list.appendChild(li);
  });

  return { element: list };
}
