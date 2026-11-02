// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { FlowchartView, TimelineView } from './ElementView';
import type { PresentationElement } from '@/lib/presentations/schema';

// Timeline and flowchart elements have no per-run colour, so their ink used to
// be hardcoded to the light-theme emerald and black. Viewed on a dark slide
// (R1 Ink) that green sat at ~2.9:1 against the background and text inherited
// the app chrome. They must now read the theme variables set on the slide
// stage, with the light-theme values as fallbacks.

function timelineEl(): PresentationElement {
  return {
    id: 'el-timeline',
    kind: 'timeline',
    x: 0,
    y: 0,
    w: 640,
    h: 240,
    layerIndex: 0,
    timelineData: {
      title: 'Term',
      events: [
        { id: 'e1', label: 'Kick-off', date: 'Aug', at: 0 },
        { id: 'e2', label: 'Review', date: 'Dec', at: 1 },
      ],
    },
  } as unknown as PresentationElement;
}

function flowchartEl(): PresentationElement {
  return {
    id: 'el-flow',
    kind: 'flowchart',
    x: 0,
    y: 0,
    w: 640,
    h: 320,
    layerIndex: 0,
    diagramData: {
      title: 'Process',
      nodes: [
        { id: 'n1', label: 'Start' },
        { id: 'n2', label: 'End' },
      ],
      edges: [{ id: 'e1', from: 'n1', to: 'n2' }],
    },
  } as unknown as PresentationElement;
}

describe('theme-aware diagram rendering', () => {
  it('timeline ink reads the theme variables', () => {
    const { container } = render(<TimelineView el={timelineEl()} />);
    const html = container.innerHTML;
    expect(html).toContain('var(--r1-diagram-accent');
    expect(html).toContain('var(--r1-diagram-text');
    expect(html).toContain('var(--r1-diagram-muted');
    // The old hardcoded values only survive as the fallback inside var().
    expect(html).not.toContain('background: #047857');
  });

  it('flowchart ink and node surface read the theme variables', () => {
    const { container } = render(<FlowchartView el={flowchartEl()} />);
    const html = container.innerHTML;
    expect(html).toContain('var(--r1-diagram-accent');
    expect(html).toContain('var(--r1-diagram-surface');
    expect(html).toContain('var(--r1-diagram-text');
  });
});
