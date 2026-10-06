// ─── R1 Labs direction isolation ────────────────────────────────────────────
// Arabic runs the app shell as dir="rtl". A Lab is a spatial instrument, so it
// must stay LTR: mirroring flips canvas coordinates, drag/drop axes and
// component order. These tests pin the boundary so a future edit cannot quietly
// re-inherit RTL (directly or through a parent).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..', '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('Lab direction isolation', () => {
  it('the (lab) route group forces dir="ltr" on its layout container', () => {
    const layout = read('src/app/(lab)/layout.tsx');
    expect(layout).toMatch(/<main[\s\S]{0,300}dir="ltr"/);
    expect(layout).toContain('data-locale-dir="forced-ltr"');
  });

  it('the PhET simulation workspace is wrapped in the LTR boundary', () => {
    const workspace = read('src/components/phet/SimulationWorkspace.tsx');
    expect(workspace).toContain("from '@/components/labs/LabLTRBoundary'");
    expect(workspace).toMatch(/<LabLTRBoundary[\s\S]*<\/LabLTRBoundary>/);
  });

  it('LabLTRBoundary pins dir="ltr" and exposes a local RTL escape hatch', () => {
    const boundary = read('src/components/labs/LabLTRBoundary.tsx');
    expect(boundary).toMatch(/export function LabLTRBoundary/);
    expect(boundary).toMatch(/<div dir="ltr"/);
    // Arabic labels opt in locally instead of flipping the whole Lab.
    expect(boundary).toMatch(/export function RtlText/);
    expect(boundary).toMatch(/dir="rtl"/);
  });

  it('does not leave RTL overrides scattered through lab internals', () => {
    // A lab that hand-patches its own direction is the failure mode this
    // boundary removes; the only permitted dir= usage inside a lab is the
    // boundary itself.
    for (const rel of [
      'src/components/phet/SimulationWorkspace.tsx',
      'src/app/(lab)/lab/circuits/page.tsx',
      'src/app/(lab)/lab/cad/page.tsx',
      'src/app/(lab)/lab/destruction/page.tsx',
    ]) {
      const src = read(rel);
      expect(src).not.toMatch(/html\[dir=['"]?rtl/);
    }
  });
});
