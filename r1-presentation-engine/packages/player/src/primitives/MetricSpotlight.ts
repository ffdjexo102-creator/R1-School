import type { SlideElement } from '@r1/contracts';
import { el } from './dom';
import type { RenderedPrimitive } from './types';

type MetricElement = Extract<SlideElement, { primitive: 'MetricSpotlight' }>;

export function renderMetricSpotlight(node: MetricElement): RenderedPrimitive {
  const { value, unit, label, delta } = node.props;
  const wrap = el('div', { className: 'r1p-metric' });

  const row = el('div', { className: 'r1p-metric-row' });
  row.appendChild(el('span', { className: 'r1p-metric-value', attrs: { dir: 'ltr' }, text: value }));
  if (unit) {
    row.appendChild(el('span', { className: 'r1p-metric-unit', attrs: { dir: 'auto' }, text: unit }));
  }
  wrap.appendChild(row);
  wrap.appendChild(el('span', { className: 'r1p-metric-label', attrs: { dir: 'auto' }, text: label }));

  if (delta) {
    wrap.appendChild(el('span', { className: 'r1p-metric-delta', attrs: { dir: 'ltr' }, text: delta }));
  }

  return { element: wrap };
}
