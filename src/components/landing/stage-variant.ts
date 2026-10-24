import { createContext, useContext } from 'react';

/**
 * The landing renders its sections twice — the desktop virtual stage and
 * the mobile flow — and both copies stay mounted so a breakpoint switch
 * never flashes (see LandingStage). This context tells a section which
 * copy it is inside, so document-level semantics (the page's one <h1>)
 * are claimed by exactly one copy while the other keeps identical visuals
 * and screen-reader heading structure via role="heading".
 */
export const StageVariantContext = createContext<'flow' | 'desktop'>('flow');

export function useStageVariant(): 'flow' | 'desktop' {
  return useContext(StageVariantContext);
}
