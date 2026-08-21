#!/usr/bin/env node
/**
 * R1 School — PhET simulation build + sync script.
 *
 * Rebuilds every simulation in the PhET checkout and copies the produced
 * single-file HTML builds into public/phet/sims/<id>/, ready for the Next.js
 * app to serve.
 *
 * Prerequisites (PhET development environment):
 *   - Checkout at a SPACE-FREE path (chipper spawns unquoted paths):
 *       git clone https://github.com/phetsims/perennial.git <parent>/perennial
 *       cd <parent>/perennial && npm install
 *     then check out chipper, the shared libs and the sims from
 *     https://github.com/phetsims (see phet-info/doc/phet-development-overview.md).
 *   - npm install inside chipper, perennial, perennial-alias and each sim.
 *   - grunt-cli installed: npm install -g grunt-cli
 *
 * Usage:
 *   node scripts/build-phet.mjs [--checkout <path>] [--sim <id>]
 *
 * The R1 simulation registry lives in src/lib/phet/registry.ts; adding a sim
 * = adding a registry entry + running this script with its id.
 */

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

const checkoutFlag = args.indexOf('--checkout');
const checkout =
  checkoutFlag >= 0 && args[checkoutFlag + 1]
    ? args[checkoutFlag + 1]
    : process.env.PHET_CHECKOUT || join(dirname(dirname(repoRoot)), 'phetsims');

const simFlag = args.indexOf('--sim');
const onlySim = simFlag >= 0 ? args[simFlag + 1] : null;

// The sims integrated into R1 Physics Lab — must match src/lib/phet/registry.ts.
const SIMS = [
  'projectile-motion',
  'forces-and-motion-basics',
  'pendulum-lab',
  'masses-and-springs',
  'hookes-law',
  'collision-lab',
  'balancing-act',
  'friction',
  'circuit-construction-kit-dc',
  'circuit-construction-kit-dc-virtual-lab',
  'ohms-law',
  'capacitor-lab-basics',
  'faradays-law',
  'magnets-and-electromagnets',
  'magnet-and-compass',
  'waves-intro',
  'wave-interference',
  'normal-modes',
  'bending-light',
  'geometric-optics',
  'color-vision',
  'energy-skate-park-basics',
  'energy-skate-park',
  'energy-forms-and-changes',
  'gas-properties',
  'states-of-matter',
  'states-of-matter-basics',
  'quantum-wave-interference',
  'beta-decay',
  'isotopes-and-atomic-mass',
  'gravity-force-lab',
  'gravity-force-lab-basics',
  'gravity-and-orbits',
  'keplers-laws',
  'circuit-construction-kit-ac',
  'circuit-construction-kit-ac-virtual-lab',
  'charges-and-fields',
  'balloons-and-static-electricity',
  'resistance-in-a-wire',
  'generator',
  'faradays-electromagnetic-lab',
  'beers-law-lab',
  'under-pressure',
  'density',
  'build-an-atom',
  'alpha-decay',
  'blackbody-spectrum',
  'atomic-interactions',
  'buoyancy',
  'buoyancy-basics',
  'calculus-grapher',
  'coulombs-law',
  'curve-fitting',
  'diffusion',
  'fourier-making-waves',
  'gases-intro',
  'geometric-optics-basics',
  'greenhouse-effect',
  'john-travoltage',
  'least-squares-regression',
  'masses-and-springs-basics',
  'models-of-the-hydrogen-atom',
  'molecule-polarity',
  'molecules-and-light',
  'my-solar-system',
  'plinko-probability',
  'projectile-data-lab',
  'quantum-coin-toss',
  'quantum-measurement',
  'rutherford-scattering',
  'sound-waves',
  'trig-tour',
  'vector-addition',
  'vector-addition-equations',
  'wave-on-a-string',
  'build-a-nucleus',
  'molarity',
  'concentration',
  'acid-base-solutions',
  'balancing-chemical-equations',
  'build-a-molecule',
  'reactants-products-and-leftovers',
  'molecule-shapes',
  'molecule-shapes-basics',
  'ph-scale',
  'ph-scale-basics',
  'graphing-lines',
  'graphing-slope-intercept',
  'graphing-quadratics',
  'mean-share-and-balance',
  'center-and-spread',
  'center-and-variability',
  'equality-explorer',
  'projectile-sampling-distributions',
  'quantum-bound-states',
  'xray-diffraction',
  'sound',
];

const targets = onlySim ? [onlySim] : SIMS;

if (!existsSync(join(checkout, 'chipper'))) {
  console.error(`PhET checkout not found at "${checkout}". Pass --checkout <path>.`);
  process.exit(1);
}

for (const sim of targets) {
  const simDir = join(checkout, sim);
  if (!existsSync(join(simDir, 'package.json'))) {
    console.error(`Simulation repo not found: ${simDir}`);
    process.exitCode = 1;
    continue;
  }

  console.log(`\n=== Building ${sim} ===`);
  execSync('grunt --brands=phet', { cwd: simDir, stdio: 'inherit' });

  const buildDir = join(simDir, 'build', 'phet');
  const html = join(buildDir, `${sim}_en_phet.html`);
  if (!existsSync(html)) {
    console.error(`Build output missing: ${html}`);
    process.exitCode = 1;
    continue;
  }

  const destDir = join(repoRoot, 'public', 'phet', 'sims', sim);
  rmSync(destDir, { recursive: true, force: true });
  mkdirSync(destDir, { recursive: true });
  copyFileSync(html, join(destDir, `${sim}_en_phet.html`));
  for (const meta of ['dependencies.json', 'buildInfo.json']) {
    const src = join(buildDir, meta);
    if (existsSync(src)) copyFileSync(src, join(destDir, meta));
  }
  console.log(`  -> copied to public/phet/sims/${sim}/`);
}

console.log('\nDone.');