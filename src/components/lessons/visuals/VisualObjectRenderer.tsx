'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { VisualBlock } from '@/lib/lessons/visual-objects/types';
import { TimelineRenderer } from './TimelineRenderer';
import { GraphRenderer } from './GraphRenderer';
import { DiagramRenderer } from './DiagramRenderer';

/** Catches renderer failures so a broken visual can never crash the lesson. */
class VisualErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.error('[visual-objects] renderer failed', err);
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <p>This visualization could not be displayed. Your lesson text is unaffected.</p>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Dispatches a validated VisualBlock to its predefined R1 template.
 * Type-specific renderers only — no independent generators.
 */
export function VisualObjectRenderer({
  block,
  selectedId,
  onSelect,
}: {
  block: VisualBlock;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  return (
    <VisualErrorBoundary>
      {block.type === 'timeline' && (
        <TimelineRenderer data={block.data} selectedId={selectedId} onSelect={onSelect} />
      )}
      {block.type === 'graph' && (
        <GraphRenderer data={block.data} selectedId={selectedId} onSelect={onSelect} />
      )}
      {block.type === 'diagram' && (
        <DiagramRenderer data={block.data} selectedId={selectedId} onSelect={onSelect} />
      )}
    </VisualErrorBoundary>
  );
}
