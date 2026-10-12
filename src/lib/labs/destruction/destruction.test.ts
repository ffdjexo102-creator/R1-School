/**
 * R1 Destruction Lab — integration regression tests (vitest).
 * Covers the WASM-free project model (no three.js / rapier needed):
 * preset creation must validate and invalid projects must be rejected
 * rather than simulated.
 */
import { describe, expect, it } from 'vitest';
import { createProject, validateProject } from './model';

describe('r1-destruction-lab project model parity', () => {
  it.each(['storefront', 'structure', 'range', 'blank'] as const)(
    'preset %s creates a validatable project',
    (preset) => {
      const project = createProject(preset);
      expect(() => validateProject(project)).not.toThrow();
      const valid = validateProject(project);
      expect(Array.isArray(valid.objects)).toBe(true);
    },
  );

  it('glasshouse preset ships solids, bonds and an impact', () => {
    const valid = validateProject(createProject('storefront'));
    expect(valid.objects.length).toBeGreaterThan(0);
    expect(valid.connections.length).toBeGreaterThan(0);
    expect(valid.impacts.length).toBeGreaterThan(0);
  });

  it('rejects a corrupt project instead of simulating it', () => {
    expect(() => validateProject({})).toThrow();
    expect(() => validateProject(null)).toThrow();
    expect(() => createProject('unknown' as never)).toThrow();
  });
});
