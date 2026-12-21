import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const PACKAGES_DIR = path.resolve(THIS_DIR, '../../packages');

/** Spec §3.1 Explicit Acyclic Dependency Matrix */
const ALLOWED_R1_DEPS: Record<string, string[]> = {
  contracts: [],
  security: ['@r1/contracts'],
  resilience: ['@r1/contracts'],
  assets: ['@r1/contracts', '@r1/security'],
  packager: ['@r1/contracts', '@r1/security'],
  player: ['@r1/contracts', '@r1/security'],
  validator: ['@r1/contracts', '@r1/player'],
  'ai-core': ['@r1/contracts', '@r1/resilience', '@r1/assets', '@r1/validator'],
};

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      results.push(...collectTsFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('Architecture: Spec §3.1 Acyclic Dependency Matrix', () => {
  it('enforces allowed @r1/* imports for every package present', () => {
    const pkgDirs = fs
      .readdirSync(PACKAGES_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name in ALLOWED_R1_DEPS)
      .map((d) => d.name);

    expect(pkgDirs).toContain('contracts');
    expect(pkgDirs).toContain('security');
    expect(pkgDirs).toContain('packager');
    expect(pkgDirs).toContain('player');
    expect(pkgDirs).toContain('resilience');
    expect(pkgDirs).toContain('assets');
    expect(pkgDirs).toContain('validator');
    expect(pkgDirs).toContain('ai-core');

    const importRe = /from\s+['"](@r1\/[^'"]+)['"]/g;

    for (const pkg of pkgDirs) {
      const allowed = new Set(ALLOWED_R1_DEPS[pkg] ?? []);
      const files = collectTsFiles(path.join(PACKAGES_DIR, pkg, 'src'));
      expect(files.length).toBeGreaterThan(0);

      for (const file of files) {
        const content = fs.readFileSync(file, 'utf8');
        let match: RegExpExecArray | null;
        while ((match = importRe.exec(content)) !== null) {
          const fullDep = match[1]!;
          const depPkg = fullDep.split('/').slice(0, 2).join('/');
          expect(
            allowed.has(depPkg),
            `Forbidden import "${fullDep}" in ${path.relative(PACKAGES_DIR, file)} (allowed: ${[...allowed].join(', ') || 'none'})`,
          ).toBe(true);
        }
      }
    }
  });

  it('keeps optional @r1/hyperframes-adapter strictly isolated to @r1/contracts (zero Remotion/Three.js)', () => {
    const extDir = path.join(PACKAGES_DIR, 'extensions/hyperframes-adapter/src');
    const files = collectTsFiles(extDir);
    expect(files.length).toBeGreaterThan(0);
    const importRe = /from\s+['"]([^'"]+)['"]/g;

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      let match: RegExpExecArray | null;
      while ((match = importRe.exec(content)) !== null) {
        const spec = match[1]!;
        if (spec.startsWith('.')) continue;
        expect(spec, `Forbidden dependency "${spec}" in hyperframes-adapter`).toBe('@r1/contracts');
      }
      expect(content).not.toMatch(/require\s*\(\s*['"](?:remotion|three)/i);
    }
    const extPkg = JSON.parse(
      fs.readFileSync(path.join(PACKAGES_DIR, 'extensions/hyperframes-adapter/package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(extPkg.dependencies ?? {})).toEqual(['@r1/contracts']);
  });
});
