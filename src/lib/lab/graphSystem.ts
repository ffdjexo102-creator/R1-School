// ─── Graph System — generic charts over real measurement buffers ──────────────
// Experiments declare `graphs` in their definition; the UI renders them from
// the graph config alone. Series are decimated from the measurement ring
// buffers (SensorSet), never invented — if a measurement has no samples yet
// the series is simply empty.

import type { GraphConfig, SensorSample } from './types';
import type { RingBuffer } from './measurements';

export const GRAPH_COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#eab308', '#8b5cf6', '#14b8a6'];

export interface SeriesPoints {
  measurementId: string;
  label: string;
  unit: string;
  color: string;
  x: number[];
  y: number[];
}

export interface GraphPointData {
  graph: GraphConfig;
  series: SeriesPoints[];
}

/** Decimate a ring buffer to at most `maxPoints` evenly spaced samples. */
export function sampleSeries(buffer: RingBuffer, maxPoints = 200): SensorSample[] {
  const count = buffer.count;
  if (count === 0) return [];
  const step = Math.max(1, Math.ceil(count / maxPoints));
  const out: SensorSample[] = [];
  for (let i = 0; i < count; i += step) {
    const s = buffer.at(i);
    if (s) out.push(s);
  }
  if (count > 1 && step > 1 && (count - 1) % step !== 0) {
    const last = buffer.at(count - 1);
    if (last) out.push(last);
  }
  return out;
}

/**
 * Build plottable points for every declared graph.
 * `bufferOf` resolves a measurement id to its live ring buffer (owner: engine).
 */
export function buildGraphPoints(
  graphs: GraphConfig[],
  bufferOf: (measurementId: string) => RingBuffer | undefined,
  maxPoints = 200,
): GraphPointData[] {
  return graphs.map((g) => ({
    graph: g,
    series: g.series
      .map((s, i) => {
        const buffer = bufferOf(s.measurementId);
        if (!buffer) return null;
        const samples = sampleSeries(buffer, maxPoints);
        return {
          measurementId: s.measurementId,
          label: s.label,
          unit: s.unit,
          color: s.color ?? GRAPH_COLORS[i % GRAPH_COLORS.length],
          x: samples.map((sm) => sm.t),
          y: samples.map((sm) => sm.v),
        } as SeriesPoints;
      })
      .filter((s): s is SeriesPoints => s !== null),
  }));
}