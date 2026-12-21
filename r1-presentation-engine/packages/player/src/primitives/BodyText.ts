import type { SlideElement } from '@r1/contracts';
import { el, renderTextSpans } from './dom';
import type { RenderedPrimitive } from './types';

type BodyElement = Extract<SlideElement, { primitive: 'BodyText' }>;

export function renderBodyText(node: BodyElement): RenderedPrimitive {
  const { spans, tone, size } = node.props;
  const p = el('p', {
    className: 'r1p-body',
    attrs: { 'data-tone': tone, 'data-size': size, dir: 'auto' },
  });
  renderTextSpans(p, spans);
  return { element: p };
}
