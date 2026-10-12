'use client';

/**
 * R1 CAD Lab island — client-only boundary (SVG canvas, pointer capture,
 * localStorage). Heavy bench code loads only inside this route chunk.
 */
import CadView from './CadView';
import './cad-lab.css';

export default function CadIsland() {
  return <CadView />;
}
