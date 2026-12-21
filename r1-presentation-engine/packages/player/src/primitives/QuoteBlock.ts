import type { SlideElement } from '@r1/contracts';
import { el } from './dom';
import type { RenderedPrimitive } from './types';

type QuoteElement = Extract<SlideElement, { primitive: 'QuoteBlock' }>;

export function renderQuoteBlock(node: QuoteElement): RenderedPrimitive {
  const { quote, author, role } = node.props;
  const figure = el('figure', { className: 'r1p-quote' });
  const blockquote = el('blockquote', {
    className: 'r1p-quote-text',
    attrs: { style: 'margin:0;', dir: 'auto' },
    text: `“${quote}”`,
  });
  figure.appendChild(blockquote);

  const caption = el('figcaption', { className: 'r1p-quote-caption' });
  caption.appendChild(el('span', { className: 'r1p-quote-author', attrs: { dir: 'auto' }, text: author }));
  if (role) {
    caption.appendChild(el('span', { className: 'r1p-quote-role', attrs: { dir: 'auto' }, text: `— ${role}` }));
  }
  figure.appendChild(caption);

  return { element: figure };
}
