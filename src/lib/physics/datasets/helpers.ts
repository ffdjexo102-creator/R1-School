// ─── Dataset helpers — reduce repetition across the physics datasets ─────────

import { node, type PhysicsDomain, type PhysicsNode } from '../capabilityGraph';
import type { EquationSymbolDef, PhysicsEquation } from '../capabilityGraph';

export const sym = (symbol: string, name: string, unit: string): EquationSymbolDef => ({ symbol, name, unit });

export const eq = (
  id: string,
  text: string,
  symbols: EquationSymbolDef[],
  extra: Partial<PhysicsEquation> = {},
): PhysicsEquation => ({ id, text, symbols, ...extra });

/** Factory bound to a physics domain so datasets stay terse. */
export function dset(domain: PhysicsDomain) {
  return (n: Omit<Partial<PhysicsNode>, 'domain'>): PhysicsNode => node({ domain, ...n } as PhysicsNode);
}