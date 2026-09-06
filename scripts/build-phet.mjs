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

// The sims integrated into R1 University Simulation Library — must match src/lib/phet/registry.ts (167).
const SIMS = [
  'acid-base-solutions',
  'alpha-decay',
  'area-builder',
  'area-model-algebra',
  'area-model-decimals',
  'area-model-introduction',
  'area-model-multiplication',
  'arithmetic',
  'atomic-interactions',
  'balancing-act',
  'balancing-chemical-equations',
  'balloons-and-static-electricity',
  'battery-resistor-circuit',
  'battery-voltage',
  'beers-law-lab',
  'bending-light',
  'beta-decay',
  'blackbody-spectrum',
  'bound-states',
  'build-a-fraction',
  'build-a-molecule',
  'build-a-nucleus',
  'build-an-atom',
  'buoyancy',
  'buoyancy-basics',
  'calculus-grapher',
  'capacitor-lab',
  'capacitor-lab-basics',
  'center-and-spread',
  'center-and-variability',
  'charges-and-fields',
  'circuit-construction-kit-ac',
  'circuit-construction-kit-ac-virtual-lab',
  'circuit-construction-kit-dc',
  'circuit-construction-kit-dc-virtual-lab',
  'collision-lab',
  'color-vision',
  'concentration',
  'conductivity',
  'coulombs-law',
  'curve-fitting',
  'density',
  'density-and-buoyancy',
  'diffusion',
  'discharge-lamps',
  'eating-and-exercise',
  'efield',
  'electric-hockey',
  'energy-forms-and-changes',
  'energy-skate-park',
  'energy-skate-park-basics',
  'equality-explorer',
  'equality-explorer-basics',
  'equality-explorer-two-variables',
  'equation-grapher',
  'expression-exchange',
  'faraday',
  'faradays-electromagnetic-lab',
  'faradays-law',
  'fluid-pressure-and-flow',
  'forces-1d',
  'forces-and-motion-basics',
  'fourier',
  'fourier-making-waves',
  'fraction-matcher',
  'fractions-equality',
  'fractions-intro',
  'fractions-mixed-numbers',
  'friction',
  'function-builder',
  'function-builder-basics',
  'gas-properties',
  'gases-intro',
  'gene-expression-essentials',
  'gene-network',
  'generator',
  'geometric-optics',
  'geometric-optics-basics',
  'glaciers',
  'graphing-lines',
  'graphing-quadratics',
  'graphing-slope-intercept',
  'gravity-and-orbits',
  'gravity-force-lab',
  'gravity-force-lab-basics',
  'greenhouse',
  'greenhouse-effect',
  'hookes-law',
  'hydrogen-atom',
  'ideal-gas',
  'isotopes-and-atomic-mass',
  'john-travoltage',
  'keplers-laws',
  'ladybug-motion-2d',
  'lasers',
  'least-squares-regression',
  'lunar-lander',
  'magnet-and-compass',
  'magnets-and-electromagnets',
  'make-a-ten',
  'mass-spring-lab',
  'masses-and-springs',
  'masses-and-springs-basics',
  'mean-share-and-balance',
  'membrane-channels',
  'membrane-transport',
  'microwaves',
  'models-of-the-hydrogen-atom',
  'molarity',
  'molecule-polarity',
  'molecule-shapes',
  'molecule-shapes-basics',
  'molecules-and-light',
  'motion-2d',
  'motion-series',
  'moving-man',
  'mri',
  'my-solar-system',
  'natural-selection',
  'neuron',
  'normal-modes',
  'nuclear-physics',
  'number-compare',
  'number-line-distance',
  'number-line-integers',
  'number-line-operations',
  'number-pairs',
  'number-play',
  'ohms-law',
  'optical-quantum-control',
  'optical-tweezers',
  'pendulum-lab',
  'ph-scale',
  'ph-scale-basics',
  'photoelectric',
  'plinko-probability',
  'projectile-data-lab',
  'projectile-motion',
  'projectile-sampling-distributions',
  'proportion-playground',
  'quadrilateral',
  'quantum-bound-states',
  'quantum-coin-toss',
  'quantum-measurement',
  'quantum-tunneling',
  'quantum-wave-interference',
  'radio-waves',
  'ratio-and-proportion',
  'reactants-products-and-leftovers',
  'reactions-and-rates',
  'resistance-in-a-wire',
  'resonance',
  'rotation',
  'rutherford-scattering',
  'sound',
  'sound-waves',
  'states-of-matter',
  'states-of-matter-basics',
  'trig-tour',
  'under-pressure',
  'unit-rates',
  'vector-addition',
  'vector-addition-equations',
  'wave-interference',
  'wave-on-a-string',
  'waves-intro',
  'xray-diffraction',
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