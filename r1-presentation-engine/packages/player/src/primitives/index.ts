import type { SlideElement } from '@r1/contracts';
import { renderBentoCard } from './BentoCard';
import { renderBodyText } from './BodyText';
import { renderBulletList } from './BulletList';
import { renderCalloutBanner } from './CalloutBanner';
import { renderChartBlock } from './ChartBlock';
import { renderHeroHeadline } from './HeroHeadline';
import { renderMediaFrame } from './MediaFrame';
import { renderMetricSpotlight } from './MetricSpotlight';
import { renderProcessFlow } from './ProcessFlow';
import { renderQuoteBlock } from './QuoteBlock';
import { renderSvgDiagram } from './SvgDiagram';
import { renderComparisonTable } from './ComparisonTable';
import type { PrimitiveRenderContext, RenderedPrimitive } from './types';

export * from './dom';
export * from './styles';
export * from './types';

/**
 * Exhaustive dispatcher rendering all 12 Atomic Primitives safely (Zero HTML).
 */
export function renderSlideElement(node: SlideElement, ctx: PrimitiveRenderContext): RenderedPrimitive {
  switch (node.primitive) {
    case 'HeroHeadline':
      return renderHeroHeadline(node);
    case 'BodyText':
      return renderBodyText(node);
    case 'BulletList':
      return renderBulletList(node);
    case 'BentoCard':
      return renderBentoCard(node, ctx);
    case 'MediaFrame':
      return renderMediaFrame(node, ctx);
    case 'MetricSpotlight':
      return renderMetricSpotlight(node);
    case 'ChartBlock':
      return renderChartBlock(node, ctx);
    case 'ProcessFlow':
      return renderProcessFlow(node, ctx);
    case 'ComparisonTable':
      return renderComparisonTable(node);
    case 'QuoteBlock':
      return renderQuoteBlock(node);
    case 'SvgDiagram':
      return renderSvgDiagram(node, ctx);
    case 'CalloutBanner':
      return renderCalloutBanner(node);
  }
}
