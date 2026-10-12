'use client';

/**
 * R1 Destruction Lab island — client-only boundary (three.js WebGL2,
 * Rapier WASM, WebM muxer, localStorage-free). Heavy bench code loads
 * only inside this route chunk.
 */
import DestructionView from './DestructionView';
import './destruction-lab.css';

export default function DestructionIsland() {
  return <DestructionView />;
}
