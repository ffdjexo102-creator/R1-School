import type { SlideElement } from '@r1/contracts';
import { el, svgEl } from './dom';
import type { PrimitiveRenderContext, RenderedPrimitive } from './types';

type DiagramElement = Extract<SlideElement, { primitive: 'SvgDiagram' }>;

/**
 * Data-only safe SVG diagram templates (`createElementNS` + `createTextNode` ONLY).
 * Raw SVG markup strings are structurally impossible.
 */
export function renderSvgDiagram(node: DiagramElement, ctx: PrimitiveRenderContext): RenderedPrimitive {
  const { diagramType, nodes } = node.props;
  const isRtl = ctx.dir === 'rtl';
  const accent = ctx.tokens.palette.accent;
  const secondary = ctx.tokens.palette.secondary;
  const surface = ctx.tokens.palette.surface;
  const textColor = ctx.tokens.palette.text;
  const border = ctx.tokens.palette.border;
  const fontFamily = isRtl ? ctx.tokens.fonts.arabic : ctx.tokens.fonts.latin;

  const wrap = el('div', { className: 'r1p-diagram-wrap' });
  const svg = svgEl('svg', {
    class: 'r1p-diagram-svg',
    viewBox: '0 0 600 320',
    role: 'img',
    'aria-label': `${diagramType} diagram`,
    style: `font-family: ${fontFamily};`,
  });

  const mirrorX = (x: number) => (isRtl ? 600 - x : x);

  const drawLabelNode = (cx: number, cy: number, label: string, w = 128, h = 48, highlight = false) => {
    const g = svgEl('g');
    g.appendChild(
      svgEl('rect', {
        x: String(cx - w / 2),
        y: String(cy - h / 2),
        width: String(w),
        height: String(h),
        rx: '10',
        fill: highlight ? accent : surface,
        stroke: highlight ? accent : border,
        'stroke-width': '2',
      }),
    );
    const t = svgEl(
      'text',
      {
        x: String(cx),
        y: String(cy + 5),
        'text-anchor': 'middle',
        fill: highlight ? '#FFFFFF' : textColor,
        'font-size': '14',
        'font-weight': '600',
      },
      label.slice(0, 26),
    );
    g.appendChild(t);
    svg.appendChild(g);
  };

  if (diagramType === 'cycle') {
    const count = nodes.length;
    const cx0 = 300;
    const cy0 = 160;
    const radius = 104;
    svg.appendChild(
      svgEl('circle', {
        cx: String(cx0),
        cy: String(cy0),
        r: String(radius),
        fill: 'none',
        stroke: accent,
        'stroke-width': '2',
        'stroke-dasharray': '6 6',
      }),
    );
    nodes.forEach((n, i) => {
      const dirSign = isRtl ? -1 : 1;
      const angle = -Math.PI / 2 + dirSign * ((2 * Math.PI * i) / count);
      const x = cx0 + Math.cos(angle) * radius;
      const y = cy0 + Math.sin(angle) * radius;
      drawLabelNode(x, y, n.label, 120, 42, i === 0);
    });
  } else if (diagramType === 'hierarchy') {
    const root = nodes[0];
    if (root) {
      drawLabelNode(300, 62, root.label, 160, 48, true);
    }
    const children = nodes.slice(1);
    const stepX = children.length > 0 ? 520 / children.length : 0;
    children.forEach((n, i) => {
      const x = mirrorX(40 + stepX * i + stepX / 2);
      svg.appendChild(
        svgEl('path', {
          d: `M 300 86 L 300 138 L ${x} 138 L ${x} 188`,
          fill: 'none',
          stroke: border,
          'stroke-width': '2',
        }),
      );
      drawLabelNode(x, 212, n.label, Math.min(130, stepX - 16), 46, false);
    });
  } else if (diagramType === 'venn') {
    const shown = nodes.slice(0, 3);
    const coords =
      shown.length === 2
        ? [
            { x: mirrorX(235), y: 160 },
            { x: mirrorX(365), y: 160 },
          ]
        : [
            { x: mirrorX(240), y: 132 },
            { x: mirrorX(360), y: 132 },
            { x: 300, y: 215 },
          ];
    shown.forEach((n, i) => {
      const c = coords[i] ?? { x: 300, y: 160 };
      svg.appendChild(
        svgEl('circle', {
          cx: String(c.x),
          cy: String(c.y),
          r: '86',
          fill: i === 0 ? accent : secondary,
          'fill-opacity': '0.16',
          stroke: i === 0 ? accent : secondary,
          'stroke-width': '2',
        }),
      );
      svg.appendChild(
        svgEl(
          'text',
          {
            x: String(c.x),
            y: String(c.y + 5),
            'text-anchor': 'middle',
            fill: textColor,
            'font-size': '14',
            'font-weight': '600',
          },
          n.label.slice(0, 20),
        ),
      );
    });
  } else if (diagramType === 'hub-spoke') {
    const hub = nodes[0];
    const spokes = nodes.slice(1);
    spokes.forEach((n, i) => {
      const angle = -Math.PI / 2 + (isRtl ? -1 : 1) * ((2 * Math.PI * i) / Math.max(spokes.length, 1));
      const x = 300 + Math.cos(angle) * 185;
      const y = 160 + Math.sin(angle) * 104;
      svg.appendChild(
        svgEl('line', {
          x1: '300',
          y1: '160',
          x2: String(x),
          y2: String(y),
          stroke: border,
          'stroke-width': '2',
        }),
      );
      drawLabelNode(x, y, n.label, 118, 42, false);
    });
    if (hub) drawLabelNode(300, 160, hub.label, 134, 52, true);
  } else {
    // timeline
    svg.appendChild(
      svgEl('line', {
        x1: '52',
        y1: '160',
        x2: '548',
        y2: '160',
        stroke: accent,
        'stroke-width': '3',
      }),
    );
    const span = nodes.length > 1 ? 496 / (nodes.length - 1) : 0;
    nodes.forEach((n, i) => {
      const x = mirrorX(52 + span * i);
      const yOffset = i % 2 === 0 ? -56 : 56;
      svg.appendChild(svgEl('circle', { cx: String(x), cy: '160', r: '8', fill: accent }));
      svg.appendChild(
        svgEl('line', {
          x1: String(x),
          y1: '160',
          x2: String(x),
          y2: String(160 + (yOffset > 0 ? 32 : -32)),
          stroke: border,
          'stroke-width': '2',
        }),
      );
      drawLabelNode(x, 160 + yOffset, n.label, 112, 42, i === 0);
    });
  }

  wrap.appendChild(svg);
  return { element: wrap };
}
