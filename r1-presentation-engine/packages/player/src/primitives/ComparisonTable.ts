import type { SlideElement } from '@r1/contracts';
import { el } from './dom';
import type { RenderedPrimitive } from './types';

type TableElement = Extract<SlideElement, { primitive: 'ComparisonTable' }>;

export function renderComparisonTable(node: TableElement): RenderedPrimitive {
  const { columns, rows, highlightCol } = node.props;
  const wrap = el('div', { className: 'r1p-table-wrap' });
  const table = el('table', { className: 'r1p-table' });

  const thead = el('thead');
  const headRow = el('tr');
  columns.forEach((col, cIdx) => {
    const th = el('th', {
      attrs: {
        scope: 'col',
        dir: 'auto',
        ...(highlightCol === cIdx ? { 'data-highlight': 'true' } : {}),
      },
      text: col,
    });
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = el('tbody');
  rows.forEach((row) => {
    const tr = el('tr');
    columns.forEach((_col, cIdx) => {
      const cellVal = row[cIdx] ?? '';
      const td = el('td', {
        attrs: {
          dir: 'auto',
          ...(highlightCol === cIdx ? { 'data-highlight': 'true' } : {}),
        },
        text: cellVal,
      });
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  wrap.appendChild(table);

  return { element: wrap };
}
