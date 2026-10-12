'use client';

import React from 'react';
import type { VisualBlock } from '@/lib/lessons/visual-objects/types';
import { TimelineEditor } from './TimelineEditor';
import { GraphEditor } from './GraphEditor';
import { DiagramEditor } from './DiagramEditor';

/** Dispatches a validated VisualBlock to its type-specific editor. */
export function VisualObjectEditor({
  block,
  onCommit,
  selectedId,
  onSelect,
}: {
  block: VisualBlock;
  onCommit: (b: VisualBlock) => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  if (block.type === 'timeline') {
    return <TimelineEditor block={block} onCommit={onCommit} selectedId={selectedId} onSelect={onSelect} />;
  }
  if (block.type === 'graph') {
    return <GraphEditor block={block} onCommit={onCommit} selectedId={selectedId} onSelect={onSelect} />;
  }
  return <DiagramEditor block={block} onCommit={onCommit} selectedId={selectedId} onSelect={onSelect} />;
}
