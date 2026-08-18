# R1 Physics Lab — PhET Migration Report

Date: 2026-08-14
Status: Complete

## 1. What was removed

The entire previous R1 Physics Lab implementation (custom physics engine + rule-based simulators):

- **Old lab routes** — `src/app/(app)/lab/`:
  - `[experimentId]/page.tsx` (Rapier rigid-body experiments)
  - `builder/page.tsx` (world builder), `sandbox/page.tsx` (free lab)
  - `waves/`, `fields/`, `optics/`, `circuits/`, `thermo/`, `relativity/`, `quantum/`, `nuclear/` (rule-based sim pages)
- **Old simulation engine** — `src/lib/lab/` (27 files incl. 7 test files): `engine.ts` (Rapier3D wrapper, 1253 lines), `types.ts`, `experimentSchema.ts`, `experimentRegistry.ts`, `experiments.ts`, `objectRegistry.ts`, `assetRegistry.ts`, `constraintRegistry.ts`, `capabilityRegistry.ts`, `capabilityGraph.ts`, `enginePlan.ts`, `aiWorldBuilder.ts`, `measurements.ts`, `labNotebook.ts`, `graphSystem.ts`, `parameterSystem.ts`, `physicsUtils.ts`, `physicsTypes.ts`, `waveSim.ts`, `fieldSim.ts`, `opticsSim.ts`, `circuitSim.ts`, `thermoSim.ts`, `relativitySim.ts`, `quantumSim.ts`, `nuclearSim.ts` and their tests
- **Old lab UI** — `src/components/lab/` (15 files): `LabHost.tsx` (R3F canvas), `LabControls.tsx`, `LabNotebookPanel.tsx`, `SandboxPanel.tsx`, `AiWorldBuilder.tsx`, `SyllabusRules.tsx`, all 8 rule-based lab components, `labObjects.tsx`
- **Old state management** — `src/context/LabContext.tsx` (LabProvider)
- **Old Lab API** — `src/app/api/lab/generate/route.ts` (AI world builder endpoint)
- **Unused dependencies** (traced — no remaining imports): `@dimforge/rapier3d-compat`, `@react-three/drei`, `@react-three/fiber`, `three`, `@types/three`, `framer-motion`, `lenis`

**Kept** (still used elsewhere): `gsap` (landing page), all auth/AI/DB infrastructure. (`src/lib/physics/` knowledge graph and the Syllabus page it served were removed afterwards — see the syllabus removal note below.)

## 2. What was installed

A complete PhET development environment using PhET's official repositories and dependency layout (all repos checked out into one common parent, per PhET's convention):

- Location: `C:\Users\youssouf\Documents\Projects\School\phetsims` (moved out of the app dir — chipper's build spawns unquoted child-process paths, so the checkout must not contain spaces)
- `grunt-cli` installed globally; `npm install` run in `chipper`, `perennial`, `perennial-alias` and every sim repo
- All 48 simulations built from source with `grunt --brands=phet` (the PhET default build task) and copied to `public/phet/sims/<id>/` (single-file HTML, self-contained)
- Reproducibility script: `scripts/build-phet.mjs` (rebuild + sync into `public/phet/`)

## 3. PhET repositories / dependencies added

Common parent: `C:\Users\youssouf\Downloads\Documents\Projects\School\phetsims`

- **Tooling**: perennial, perennial-alias, chipper, brand, sherpa, babel, phetmarks, query-string-machine
- **Shared libraries (SceneryStack)**: scenery, sun, joist, scenery-phet, axon, dot, kite, phet-core, phetcommon, tandem, tambo, twixt, utterance-queue, griddle, bamboo, alpenglow, nitroglycerin, tappi, vibe, sienna, phet-markdown, assert
- **Simulation repos (11)**: projectile-motion, forces-and-motion-basics, pendulum-lab, masses-and-springs, circuit-construction-kit-dc, faradays-law, waves-intro, bending-light, energy-skate-park-basics, gas-properties, quantum-wave-interference
- **Sim-specific shared repos**: circuit-construction-kit-common, wave-interference, energy-skate-park, example-sim (reference)
- **phet-io**: closed-source repo; a minimal documented stub (`phet-io/js/phetioEngine.js`) was created so chipper's build-time `tsc` can resolve joist's type-only import. It is never executed — `Tandem.PHET_IO_ENABLED` is false for `phet`-brand builds.
- A "totality" meta-repo (one empty commit) at the common parent, which chipper's `buildInfo.json` step expects (`git rev-parse HEAD` in `..`)

## 4. New R1 Physics Lab architecture

```
R1 School
│
└── Physics Lab
    ├── Simulation Registry        src/lib/phet/registry.ts, types.ts
    ├── Simulation Launcher        /lab page → /lab/sim/<id> routing (SSG)
    ├── R1 Simulation Adapter      src/lib/phet/simBridge.ts (drives phet.joist.sim)
    ├── R1 Visual Layer            src/components/phet/ (cards, workspace chrome)
    ├── R1 UI Layer                PhysicsLabPage.tsx, SimulationWorkspace.tsx
    ├── Experiment Layer           registry metadata (objectives, variables, equations)
    ├── Data / Measurement Layer   measurements stay inside PhET sims (not duplicated)
    ├── AI Integration Layer       src/lib/phet/aiContext.ts + workspace AI panel
    ├── Progress / Tracking Layer  recent experiments (localStorage) — server-side XP untouched
    └── PhET Physics Foundation    public/phet/sims/* (built PhET sims)
```

**Separation rule**: the R1 layer never re-implements physics. It starts/stops/steps/resets the PhET runtime through the adapter and displays registry-declared metadata. The adapter talks to the documented runtime handle `window.phet.joist.sim` (joist `Sim.ts` assigns it; verified at `joist/js/Sim.ts:645`) — sims are served same-origin from `/phet/sims/<id>/`, so no PhET modification was needed.

**Adding a simulation**: build it (`node scripts/build-phet.mjs --sim <id>`), add one entry to the registry. No Lab code changes.

## 5. New routes / pages

| Route | Type | Purpose |
|---|---|---|
| `/lab` | static | New R1 Physics Lab catalog: search, 8 categories, sim cards, recent experiments |
| `/lab/sim/[simId]` | SSG (11 paths) | R1 Simulation Workspace: viewport, R1 controls, experiment info, AI Tutor |

Old routes (`/lab/builder`, `/lab/sandbox`, `/lab/waves`, …) now return 404. Sidebar/mobile-nav `/lab` links unchanged.

## 6. New components

- `src/components/phet/PhysicsLabPage.tsx` — catalog page (search + category filter + grid + recent)
- `src/components/phet/SimulationCard.tsx` — card with category icon, difficulty badge, subjects, launch
- `src/components/phet/SimulationWorkspace.tsx` — workspace: back/exit, play/pause/step/reset/fullscreen, viewport, experiment panel (description, objectives, equations via KaTeX, variables), streaming AI Tutor panel
- `src/lib/phet/simBridge.ts` — adapter: `SimBridge` + `waitForSimBridge` (play/pause/step/reset via `activeProperty` / `stepSimulation` / `screen.reset()`)
- `src/lib/phet/registry.ts`, `types.ts` — simulation catalog & metadata
- `src/lib/phet/aiContext.ts` — AI context builder (topic, variables, equations, level)
- `src/lib/phet/recent.ts` — recent-experiments store (localStorage, R1 pattern)

## 7. Simulation registry

13 categories · 48 simulations, all built from PhET source:

| Category | Simulations |
|---|---|
| Mechanics | Projectile Motion, Forces & Motion: Basics, Pendulum Lab, Masses & Springs, Hooke's Law, Collision Lab, Balancing Act, Friction |
| Electricity | Circuit Construction Kit: DC, CCK: DC Virtual Lab, Ohm's Law, Capacitor Lab: Basics, CCK: AC, CCK: AC Virtual Lab, Resistance in a Wire |
| Magnetism | Faraday's Law, Magnets & Electromagnets, Magnet and Compass, Generator, Faraday's Electromagnetic Lab |
| Waves | Waves: Intro, Wave Interference, Normal Modes |
| Optics | Bending Light, Geometric Optics, Color Vision |
| Energy | Energy Skate Park: Basics, Energy Skate Park, Energy Forms and Changes |
| Thermodynamics | Gas Properties, States of Matter, States of Matter: Basics |
| Modern Physics | Quantum Wave Interference, Beta Decay, Isotopes and Atomic Mass |
| Gravity & Orbits | Gravity Force Lab, Gravity Force Lab: Basics, Gravity and Orbits, Kepler's Laws |
| Electrostatics | Charges and Fields, Balloons and Static Electricity |
| Nuclear & Atoms | Build an Atom, Alpha Decay |
| Fluids & Density | Under Pressure, Density |
| Chemistry | Beer's Law Lab, Blackbody Spectrum, Atomic Interactions |

Each entry carries title, description, difficulty (1–3), educational level, subjects, objectives, variables, equations (LaTeX), screens, PhET source version, built file name, keywords.

## 8. Asset / visual changes

No external asset packs. The R1 chrome (header, controls, panels, cards, viewport frame) uses the existing R1 design system (slate palette, primary/ai accents, shadow-card, rounded-xl, dark mode). PhET's in-sim visuals are untouched (they are coupled to simulation behavior); the app-level chrome is fully R1. The PhET attribution footer is shown on the catalog page (PhET Interactive Simulations, University of Colorado Boulder).

## 9. Files changed

Added:
- `src/lib/phet/{types,registry,aiContext,simBridge,recent}.ts`
- `src/components/phet/{PhysicsLabPage,SimulationCard,SimulationWorkspace}.tsx`
- `src/app/(app)/lab/page.tsx` (rewritten), `src/app/(app)/lab/sim/[simId]/page.tsx`
- `scripts/build-phet.mjs`
- `public/phet/sims/<id>/…` (48 built sims + buildInfo/dependencies)

Changed: `package.json` (removed 7 obsolete deps)

Deleted: 15 old lab routes, 15 lab components, `LabContext.tsx`, `src/lib/lab/` (27 files), `src/app/api/lab/` (1 route)

External (dev env, outside the app repo): `C:\Users\youssouf\Documents\Projects\School\phetsims` (40+ PhET repos, npm-installed, totality meta-repo, phet-io stub)

## 10. Tests / build results

- `npm run typecheck` — clean (0 errors)
- `npm run build` — succeeds; `/lab` static, `/lab/sim/[simId]` SSG with 48 pre-rendered paths
- `npm test` (e2e audit) — **207/207 passed**
- `npx vitest run` — 2 files / 30 tests passed (registry sanity tests � 6/6 passed (knowledge-graph tests removed with the Syllabus page))
- Live verification (`npm run start` + HTTP): all 48 `/lab/sim/*` workspaces and `/phet/sims/*/*_en_phet.html` 200; `/syllabus` 404 after its removal; non-lab routes (`/dashboard`, `/lessons`, `/portfolio`) unaffected
- Lint: not configured in this repo (`next lint` prompts for setup) — skipped, noted

## 11. Remaining issues

- **Space-free checkout requirement**: the PhET checkout must live outside the "R1 School" path (chipper spawns unquoted paths). Documented in `scripts/build-phet.mjs`.
- **phet-io stub**: minimal, documented, never executed for `phet` brand. If R1 later adopts PhET-iO builds, the stub must be replaced by the licensed repo.
- **Live bridge untested in a real browser**: the same-origin handle is source-verified (`window.phet.joist.sim = this` in joist) and the workspace has a loading overlay + graceful fallback, but no headless browser was available on this machine for an end-to-end interaction test.
- **Fullscreen**: uses the standard Fullscreen API on the viewport element; if a browser blocks it in iframes, the button degrades silently.
- **Sim builds in git**: ~35 MB of built sims in `public/phet/`; regenerable via `scripts/build-phet.mjs`.

