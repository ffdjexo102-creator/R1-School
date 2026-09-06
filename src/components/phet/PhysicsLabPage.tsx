'use client';
import { SimulationLibraryPage } from './SimulationLibraryPage';

// Backwards-compatible export: Physics Lab is now the unified Simulation Library.
// The original physics-only view is preserved as the "Physics" discipline filter
// inside the library (R1 Lab expansion: Physics, Chemistry, Biology, Earth & Space, Mathematics).
export function PhysicsLabPage() {
  return <SimulationLibraryPage />;
}
export default PhysicsLabPage;
