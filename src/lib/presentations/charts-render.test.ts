import { describe, expect, it } from 'vitest';
import { renderChartSvg } from './html-mapping';
import { createElement } from './registry';
import { applyCommand } from './ops';
import { createPresentation, createSlide } from './schema';

describe('multi-series + stacked + scatter rendering (Phase 6)', () => {
  it('grouped bars render one rect per series value', () => {
    const el = createElement('bar-chart', { id: 'el-g' });
    el.chartData = {
      labels: ['Q1', 'Q2'],
      series: [
        { name: 'Revenue', values: [100, 120] },
        { name: 'Cost', values: [80, 90] },
      ],
    };
    const svg = renderChartSvg(el);
    expect(svg.match(/<title>/g)?.length).toBe(4); // 2 labels × 2 series data rects (legend has no titles)
    expect(svg).toContain('Revenue');
    expect(svg).toContain('Cost');
  });

  it('stacked bars accumulate segments vertically', () => {
    const el = createElement('bar-chart', { id: 'el-s' });
    el.chartData = {
      labels: ['Q1'],
      series: [
        { name: 'A', values: [50] },
        { name: 'B', values: [50] },
      ],
    };
    el.metadata = { stacked: true };
    const svg = renderChartSvg(el);
    // Two data segments (legend rects have no <title>).
    expect(svg.match(/<title>/g)?.length).toBe(2);
  });

  it('scatter renders circles with X/Y axes', () => {
    const el = createElement('line-chart', { id: 'el-sc' });
    el.chartData = {
      labels: ['p1', 'p2', 'p3'],
      series: [
        { name: 'X', values: [1, 2, 3] },
        { name: 'Y', values: [4, 1, 9] },
      ],
    };
    el.metadata = { scatter: true };
    const svg = renderChartSvg(el);
    expect(svg).toContain('<circle');
    expect(svg).toContain('X');
    expect(svg).toContain('Y');
  });

  it('stacked flag survives command persistence (add_element + update_data round trip)', () => {
    const doc = createPresentation('Deck');
    const slide = createSlide('S');
    doc.slides.push(slide);
    let next = applyCommand(doc, {
      type: 'add_element',
      label: 'chart',
      payload: { slideId: slide.id, kind: 'bar-chart', props: { chartData: { labels: ['Q1'], series: [{ name: 'A', values: [1] }] }, metadata: { stacked: true } } },
    } as never);
    const id = next.slides[0].elements[0].id;
    next = applyCommand(next, {
      type: 'update_data',
      label: 'd',
      payload: { slideId: slide.id, elementId: id, field: 'chartData', value: { labels: ['Q1', 'Q2'], series: [{ name: 'A', values: [1, 2] }, { name: 'B', values: [3, 4] }] } },
    } as never);
    const el = next.slides[0].elements[0];
    expect((el.metadata as { stacked?: boolean })?.stacked).toBe(true);
    expect(renderChartSvg(el)).toContain('A');
  });
});
