import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart, RadarChart } from 'echarts/charts';
import { GridComponent, LegendComponent, RadarComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { SlideElement } from '@r1/contracts';
import { el } from './dom';
import type { PrimitiveRenderContext, RenderedPrimitive } from './types';

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  RadarChart,
  GridComponent,
  LegendComponent,
  RadarComponent,
  TooltipComponent,
  SVGRenderer,
]);

type ChartElement = Extract<SlideElement, { primitive: 'ChartBlock' }>;

export function renderChartBlock(node: ChartElement, ctx: PrimitiveRenderContext): RenderedPrimitive {
  const { chartType, dataset, axisLabels } = node.props;
  const wrap = el('div', { className: 'r1p-chart-wrap', attrs: { role: 'img', 'aria-label': `${chartType} chart` } });
  const canvas = el('div', { className: 'r1p-chart-canvas' });
  wrap.appendChild(canvas);

  const isRtl = ctx.dir === 'rtl';
  const fontFamily = isRtl ? ctx.tokens.fonts.arabic : ctx.tokens.fonts.latin;
  const accent = ctx.tokens.palette.accent;
  const secondary = ctx.tokens.palette.secondary;
  const textColor = ctx.tokens.palette.text;
  const mutedColor = ctx.tokens.palette.mutedText;
  const borderColor = ctx.tokens.palette.border;

  const seriesColors = [accent, secondary, '#0F766E', '#B45309', '#4F46E5', '#64748B'];

  const chart = echarts.init(canvas, undefined, { renderer: 'svg' });

  const labels = [...new Set(dataset.map((d) => d.label))];
  const seriesNames = [...new Set(dataset.map((d) => d.series ?? 'Value'))];

  if (chartType === 'pie') {
    chart.setOption({
      animation: false,
      color: seriesColors,
      textStyle: { fontFamily, color: textColor },
      tooltip: { trigger: 'item', confine: true },
      legend: {
        bottom: 0,
        textStyle: { color: mutedColor, fontSize: 12, fontFamily },
        right: isRtl ? 0 : undefined,
        left: isRtl ? undefined : 'center',
      },
      series: [
        {
          type: 'pie',
          radius: ['42%', '70%'],
          center: ['50%', '46%'],
          label: { color: textColor, fontSize: 12, fontFamily },
          data: dataset.slice(0, 6).map((d) => ({ name: d.label, value: d.value })),
        },
      ],
    });
  } else if (chartType === 'radar') {
    const maxVal = Math.max(...dataset.map((d) => Math.abs(d.value)), 1) * 1.2;
    chart.setOption({
      animation: false,
      color: seriesColors,
      textStyle: { fontFamily, color: textColor },
      tooltip: { trigger: 'item', confine: true },
      legend: {
        bottom: 0,
        show: seriesNames.length > 1,
        textStyle: { color: mutedColor, fontSize: 12, fontFamily },
      },
      radar: {
        indicator: labels.slice(0, 6).map((l) => ({ name: l, max: maxVal })),
        axisName: { color: textColor, fontSize: 12, fontFamily },
        splitLine: { lineStyle: { color: borderColor } },
        splitArea: { show: false },
      },
      series: [
        {
          type: 'radar',
          data: seriesNames.map((name) => ({
            name,
            value: labels.slice(0, 6).map((lbl) => dataset.find((d) => d.label === lbl && (d.series ?? 'Value') === name)?.value ?? 0),
          })),
        },
      ],
    });
  } else {
    chart.setOption({
      animation: false,
      color: seriesColors,
      textStyle: { fontFamily, color: textColor },
      tooltip: { trigger: 'axis', confine: true },
      legend: {
        top: 0,
        show: seriesNames.length > 1,
        right: isRtl ? 0 : undefined,
        left: isRtl ? undefined : 'center',
        textStyle: { color: mutedColor, fontSize: 12, fontFamily },
      },
      grid: {
        top: seriesNames.length > 1 ? 32 : 16,
        bottom: axisLabels.x ? 40 : 28,
        left: isRtl ? 20 : 48,
        right: isRtl ? 48 : 20,
        containLabel: true,
      },
      xAxis: {
        type: 'category',
        data: labels,
        inverse: isRtl,
        name: axisLabels.x ?? '',
        nameLocation: 'middle',
        nameGap: 24,
        axisLabel: { color: mutedColor, fontSize: 12, fontFamily },
        axisLine: { lineStyle: { color: borderColor } },
      },
      yAxis: {
        type: 'value',
        position: isRtl ? 'right' : 'left',
        name: axisLabels.y ?? '',
        axisLabel: { color: mutedColor, fontSize: 12, fontFamily },
        splitLine: { lineStyle: { color: borderColor, type: 'dashed' } },
      },
      series: seriesNames.map((name) => ({
        name,
        type: chartType,
        smooth: chartType === 'line',
        barMaxWidth: 42,
        data: labels.map((lbl) => dataset.find((d) => d.label === lbl && (d.series ?? 'Value') === name)?.value ?? 0),
      })),
    });
  }

  let observer: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => {
      try {
        chart.resize();
      } catch {
        // Ignore resize calls after disposal
      }
    });
    observer.observe(canvas);
  }

  return {
    element: wrap,
    cleanup: () => {
      observer?.disconnect();
      chart.dispose();
    },
  };
}
