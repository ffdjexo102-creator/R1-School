import type { DesignTokens, SlideElement } from '@r1/contracts';

export interface RenderedPrimitive {
  element: HTMLElement;
  cleanup?: () => void;
}

export interface PrimitiveRenderContext {
  dir: 'ltr' | 'rtl';
  tokens: DesignTokens;
  resolveAssetUrl: (assetId: string) => string | undefined;
  renderChild: (element: SlideElement) => RenderedPrimitive;
}
