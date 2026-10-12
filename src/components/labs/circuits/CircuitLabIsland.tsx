'use client';

/**
 * R1 Circuit Lab island — client-only boundary (Web Worker, canvas,
 * localStorage). Heavy bench code loads only inside this route chunk.
 */
import CircuitLabView from './CircuitLabView';
import './circuit-lab.css';

export default function CircuitLabIsland() {
  return <CircuitLabView />;
}
