/**
 * R1 Physics Lab — Simulation Registry.
 *
 * Single source of truth for every simulation exposed by the Lab. Adding a
 * new PhET simulation = adding one entry here (+ its build under
 * public/phet/sims/<id>/). No Lab code changes are required.
 *
 * The registry deliberately stores only descriptive metadata. All physics
 * behavior lives in the PhET builds (public/phet/sims/<id>/<file>).
 */

import type {
  SimulationCategory,
  SimulationCategoryId,
  SimulationDefinition,
} from './types';

export const SIMULATION_CATEGORIES: SimulationCategory[] = [
  {
    id: 'mechanics',
    label: 'Mechanics',
    description: 'Forces, motion, momentum, energy and oscillations.',
    subjects: ['Force', 'Motion', 'Energy', 'Oscillation'],
  },
  {
    id: 'electricity',
    label: 'Electricity',
    description: 'Circuits, voltage, current and resistance.',
    subjects: ['Circuits', 'Ohm’s law', 'Kirchhoff'],
  },
  {
    id: 'magnetism',
    label: 'Magnetism',
    description: 'Magnetic fields, induction and electromagnetic effects.',
    subjects: ['Induction', 'Flux', 'Fields'],
  },
  {
    id: 'waves',
    label: 'Waves',
    description: 'Wave propagation, interference and sound.',
    subjects: ['Superposition', 'Interference', 'Sound'],
  },
  {
    id: 'optics',
    label: 'Optics',
    description: 'Refraction, reflection, dispersion and prisms.',
    subjects: ['Refraction', 'Snell’s law', 'Prisms'],
  },
  {
    id: 'energy',
    label: 'Energy',
    description: 'Energy conservation, transfers and transformations.',
    subjects: ['Conservation', 'Kinetic & potential'],
  },
  {
    id: 'thermodynamics',
    label: 'Thermodynamics',
    description: 'Gas laws, kinetic theory and temperature.',
    subjects: ['Ideal gas', 'Kinetic theory', 'Heat'],
  },
  {
    id: 'modern-physics',
    label: 'Modern Physics',
    description: 'Quantum phenomena beyond classical physics.',
    subjects: ['Quantum', 'Interference', 'Photons'],
  },
  {
    id: 'gravity',
    label: 'Gravity & Orbits',
    description: 'Gravitational attraction, orbital motion and Kepler’s laws.',
    subjects: ['Gravity', 'Orbits', 'Kepler'],
  },
  {
    id: 'electrostatics',
    label: 'Electrostatics',
    description: 'Static electric charge, fields and polarization.',
    subjects: ['Charge', 'Electric field', 'Polarization'],
  },
  {
    id: 'nuclear',
    label: 'Nuclear & Atoms',
    description: 'Atomic structure, isotopes and radioactive decay.',
    subjects: ['Atoms', 'Isotopes', 'Decay'],
  },
  {
    id: 'fluids',
    label: 'Fluids & Density',
    description: 'Fluid pressure, buoyancy and density.',
    subjects: ['Pressure', 'Buoyancy', 'Density'],
  },
  {
    id: 'chemistry',
    label: 'Chemistry',
    description: 'Matter, solutions, spectra and molecular interactions.',
    subjects: ['Solutions', 'Spectra', 'Interactions'],
  },
];

function def(d: SimulationDefinition): SimulationDefinition {
  return d;
}

export const SIMULATIONS: SimulationDefinition[] = [
  // ─── Mechanics ────────────────────────────────────────────────────────────
  def({
    id: 'projectile-motion',
    title: 'Projectile Motion',
    category: 'mechanics',
    subjects: ['Projectiles', 'Kinematics', 'Vectors'],
    description:
      'Launch projectiles and explore how initial speed, launch angle and air resistance shape the trajectory, range, height and flight time.',
    difficulty: 2,
    educationalLevel: 'High school / Introductory university',
    objectives: [
      'Predict the range and maximum height of a projectile from its launch velocity and angle',
      'Compare trajectories with and without air resistance',
      'Verify that horizontal and vertical motion are independent',
    ],
    variables: [
      { symbol: 'v₀', name: 'Initial velocity', unit: 'm/s' },
      { symbol: 'θ', name: 'Launch angle', unit: '°' },
      { symbol: 'g', name: 'Gravitational acceleration', unit: 'm/s²' },
      { symbol: 'R', name: 'Range', unit: 'm' },
    ],
    equations: [
      { latex: 'R = \\frac{v_0^2 \\sin 2\\theta}{g}', description: 'Range of a projectile on level ground' },
      { latex: 'H = \\frac{v_0^2 \\sin^2\\theta}{2g}', description: 'Maximum height' },
      { latex: 'x = v_0 \\cos\\theta \\, t', description: 'Horizontal position' },
      { latex: 'y = v_0 \\sin\\theta \\, t - \\tfrac{1}{2} g t^2', description: 'Vertical position' },
    ],
    screens: ['Intro', 'Vectors', 'Drag', 'Lab', 'Stats'],
    version: '1.1.0-dev.41',
    file: 'projectile-motion_en_phet.html',
    keywords: ['trajectory', 'parabola', 'range', 'air resistance', 'kinematics'],
  }),
  def({
    id: 'forces-and-motion-basics',
    title: 'Forces & Motion: Basics',
    category: 'mechanics',
    subjects: ['Force', 'Newton’s laws', 'Friction'],
    description:
      'Apply forces to objects and observe motion from Newton’s laws — from a single pushed box to net force, friction and acceleration scenarios.',
    difficulty: 1,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Relate net force to acceleration (F = ma)',
      'Distinguish static and kinetic friction',
      'Interpret force arrows in equilibrium',
    ],
    variables: [
      { symbol: 'F', name: 'Applied force', unit: 'N' },
      { symbol: 'm', name: 'Mass', unit: 'kg' },
      { symbol: 'a', name: 'Acceleration', unit: 'm/s²' },
    ],
    equations: [
      { latex: 'F_{\\text{net}} = m a', description: 'Newton’s second law' },
      { latex: 'F_{\\text{net}} = \\sum_i \\vec{F}_i', description: 'Net force as vector sum' },
    ],
    screens: ['Net Force', 'Motion', 'Friction', 'Acceleration'],
    version: '2.7.0-dev.0',
    file: 'forces-and-motion-basics_en_phet.html',
    keywords: ['net force', 'friction', 'newton', 'acceleration', 'push'],
  }),
  def({
    id: 'pendulum-lab',
    title: 'Pendulum Lab',
    category: 'mechanics',
    subjects: ['Oscillation', 'Period', 'Energy'],
    description:
      'Investigate the simple pendulum: how length, mass, amplitude and gravity affect the period, and watch the energy exchange between kinetic and potential forms.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Verify that the period is independent of mass and amplitude for small angles',
      'Measure T ∝ √L for the pendulum length',
      'Observe kinetic ↔ potential energy exchange',
    ],
    variables: [
      { symbol: 'L', name: 'Pendulum length', unit: 'm' },
      { symbol: 'T', name: 'Period', unit: 's' },
      { symbol: 'θ', name: 'Amplitude', unit: '°' },
      { symbol: 'g', name: 'Gravity', unit: 'm/s²' },
    ],
    equations: [
      { latex: 'T = 2\\pi \\sqrt{\\frac{L}{g}}', description: 'Period of a simple pendulum (small angles)' },
      { latex: 'E = K + U = \\tfrac{1}{2} m v^2 + m g h', description: 'Mechanical energy conservation' },
    ],
    screens: ['Intro', 'Energy', 'Lab'],
    version: '1.1.0-dev.5',
    file: 'pendulum-lab_en_phet.html',
    keywords: ['period', 'simple harmonic', 'oscillator', 'gravity'],
  }),
  def({
    id: 'masses-and-springs',
    title: 'Masses & Springs',
    category: 'mechanics',
    subjects: ['Hooke’s law', 'Oscillation', 'Energy'],
    description:
      'Hang masses on springs to study Hooke’s law, spring constant, damped oscillations and the exchange of elastic and gravitational energy.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Verify Hooke’s law F = −kx from the mass–displacement relation',
      'Measure the period of a mass–spring oscillator',
      'Track energy between elastic, kinetic and gravitational forms',
    ],
    variables: [
      { symbol: 'k', name: 'Spring constant', unit: 'N/m' },
      { symbol: 'x', name: 'Displacement', unit: 'm' },
      { symbol: 'm', name: 'Hanging mass', unit: 'kg' },
      { symbol: 'T', name: 'Period', unit: 's' },
    ],
    equations: [
      { latex: 'F = -k x', description: 'Hooke’s law' },
      { latex: 'T = 2\\pi \\sqrt{\\frac{m}{k}}', description: 'Period of a mass–spring oscillator' },
      { latex: 'U = \\tfrac{1}{2} k x^2', description: 'Elastic potential energy' },
    ],
    screens: ['Intro', 'Vectors', 'Energy', 'Lab'],
    version: '1.1.0-dev.2',
    file: 'masses-and-springs_en_phet.html',
    keywords: ['hooke', 'spring constant', 'oscillator', 'damping', 'elastic'],
  }),
  def({
    id: 'hookes-law',
    title: 'Hooke’s Law',
    category: 'mechanics',
    subjects: ['Elasticity', 'Springs', 'Force'],
    description:
      'Stretch and compress springs to measure force versus displacement, verify Hooke’s law and explore elastic energy with real spring constants.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Measure spring force as a function of displacement',
      'Determine the spring constant from the force–displacement graph',
      'Relate elastic potential energy to displacement',
    ],
    variables: [
      { symbol: 'F', name: 'Spring force', unit: 'N' },
      { symbol: 'k', name: 'Spring constant', unit: 'N/m' },
      { symbol: 'x', name: 'Displacement', unit: 'm' },
      { symbol: 'U', name: 'Elastic potential energy', unit: 'J' },
    ],
    equations: [
      { latex: 'F = -k x', description: 'Hooke’s law' },
      { latex: 'U = \\tfrac{1}{2} k x^2', description: 'Elastic potential energy' },
      { latex: 'k = \\frac{F}{x}', description: 'Spring constant from force and displacement' },
    ],
    screens: ['Intro', 'Energy'],
    version: '1.3.0-dev.0',
    file: 'hookes-law_en_phet.html',
    keywords: ['hooke', 'spring', 'elastic', 'force', 'stiffness'],
  }),
  def({
    id: 'collision-lab',
    title: 'Collision Lab',
    category: 'mechanics',
    subjects: ['Momentum', 'Collisions', 'Conservation'],
    description:
      'Run 1D and 2D collisions between pucks with adjustable mass and velocity, measuring momentum and kinetic energy before and after impact.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Verify conservation of momentum in elastic and inelastic collisions',
      'Compare kinetic energy before and after an elastic collision',
      'Analyze two-dimensional collisions with vector components',
    ],
    variables: [
      { symbol: 'p', name: 'Momentum', unit: 'kg·m/s' },
      { symbol: 'm', name: 'Mass', unit: 'kg' },
      { symbol: 'v', name: 'Velocity', unit: 'm/s' },
      { symbol: 'K', name: 'Kinetic energy', unit: 'J' },
    ],
    equations: [
      { latex: 'm_1 v_{1i} + m_2 v_{2i} = m_1 v_{1f} + m_2 v_{2f}', description: 'Conservation of momentum (1D)' },
      { latex: 'K = \\tfrac{1}{2} m v^2', description: 'Kinetic energy before/after' },
      { latex: 'e = \\frac{v_{2f} - v_{1f}}{v_{1i} - v_{2i}}', description: 'Coefficient of restitution' },
    ],
    screens: ['1D', '2D'],
    version: '1.2.0-dev.0',
    file: 'collision-lab_en_phet.html',
    keywords: ['momentum', 'collision', 'elastic', 'inelastic', 'conservation'],
  }),
  def({
    id: 'balancing-act',
    title: 'Balancing Act',
    category: 'mechanics',
    subjects: ['Torque', 'Equilibrium', 'Levers'],
    description:
      'Balance beams, masses and humans on a plank to explore torque, rotational equilibrium and the lever principle.',
    difficulty: 2,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Determine when a beam balances from torques about the pivot',
      'Verify the lever rule τ = rF for unequal masses',
      'Use balance labs to find unknown masses',
    ],
    variables: [
      { symbol: 'τ', name: 'Torque', unit: 'N·m' },
      { symbol: 'r', name: 'Lever arm', unit: 'm' },
      { symbol: 'F', name: 'Weight', unit: 'N' },
    ],
    equations: [
      { latex: '\\tau = r F \\sin\\theta', description: 'Torque about the pivot' },
      { latex: '\\sum \\tau = 0', description: 'Rotational equilibrium condition' },
      { latex: 'm_1 r_1 = m_2 r_2', description: 'Balance condition for two masses' },
    ],
    screens: ['Intro', 'Balance Lab', 'Game'],
    version: '1.4.0-dev.2',
    file: 'balancing-act_en_phet.html',
    keywords: ['torque', 'balance', 'lever', 'equilibrium', 'moment arm'],
  }),
  def({
    id: 'friction',
    title: 'Friction',
    category: 'mechanics',
    subjects: ['Friction', 'Forces', 'Motion'],
    description:
      'Push a crate across different surfaces while force graphs track static and kinetic friction, applied force and acceleration.',
    difficulty: 1,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Distinguish static and kinetic friction regimes',
      'Relate friction to normal force and surface type',
      'Observe the transition from rest to motion',
    ],
    variables: [
      { symbol: 'f_s', name: 'Static friction', unit: 'N' },
      { symbol: 'f_k', name: 'Kinetic friction', unit: 'N' },
      { symbol: 'F', name: 'Applied force', unit: 'N' },
      { symbol: 'μ', name: 'Friction coefficient', unit: '—' },
    ],
    equations: [
      { latex: 'f_s \\leq \\mu_s N', description: 'Static friction bound' },
      { latex: 'f_k = \\mu_k N', description: 'Kinetic friction' },
      { latex: 'F_{\\text{net}} = F - f', description: 'Net force with friction' },
    ],
    screens: ['Friction'],
    version: '1.7.0-dev.0',
    file: 'friction_en_phet.html',
    keywords: ['friction', 'static', 'kinetic', 'normal force', 'crate'],
  }),

  // ─── Electricity ──────────────────────────────────────────────────────────
  def({
    id: 'circuit-construction-kit-dc',
    title: 'Circuit Construction Kit: DC',
    category: 'electricity',
    subjects: ['Circuits', 'Ohm’s law', 'Kirchhoff'],
    description:
      'Build series and parallel circuits with batteries, resistors, bulbs and switches. Measure current and voltage with lab instruments.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Verify Ohm’s law V = IR with ammeter and voltmeter readings',
      'Compare series and parallel equivalent resistance',
      'Check Kirchhoff’s current and voltage laws',
    ],
    variables: [
      { symbol: 'V', name: 'Voltage', unit: 'V' },
      { symbol: 'I', name: 'Current', unit: 'A' },
      { symbol: 'R', name: 'Resistance', unit: 'Ω' },
    ],
    equations: [
      { latex: 'V = I R', description: 'Ohm’s law' },
      { latex: 'R_s = R_1 + R_2 + \\cdots', description: 'Series equivalent resistance' },
      { latex: '\\frac{1}{R_p} = \\frac{1}{R_1} + \\frac{1}{R_2} + \\cdots', description: 'Parallel equivalent resistance' },
      { latex: '\\sum_{\\text{node}} I = 0, \\quad \\sum_{\\text{loop}} V = 0', description: 'Kirchhoff’s laws' },
    ],
    screens: ['Intro', 'Lab'],
    version: '1.6.0-dev.2',
    file: 'circuit-construction-kit-dc_en_phet.html',
    keywords: ['circuit', 'ohm', 'kirchhoff', 'resistor', 'battery', 'bulb'],
  }),
  def({
    id: 'circuit-construction-kit-dc-virtual-lab',
    title: 'Circuit Construction Kit: DC — Virtual Lab',
    category: 'electricity',
    subjects: ['Circuits', 'Ohm’s law', 'Kirchhoff'],
    description:
      'The lab-only variant of the DC circuit kit: build series and parallel circuits and take precise readings with the full instrument toolkit.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Measure voltage and current in series and parallel circuits',
      'Verify equivalent resistance formulas experimentally',
      'Use the voltmeter and ammeter correctly',
    ],
    variables: [
      { symbol: 'V', name: 'Voltage', unit: 'V' },
      { symbol: 'I', name: 'Current', unit: 'A' },
      { symbol: 'R', name: 'Resistance', unit: 'Ω' },
    ],
    equations: [
      { latex: 'V = I R', description: 'Ohm’s law' },
      { latex: 'R_s = \\sum_i R_i', description: 'Series equivalent resistance' },
      { latex: '\\frac{1}{R_p} = \\sum_i \\frac{1}{R_i}', description: 'Parallel equivalent resistance' },
    ],
    screens: ['Lab'],
    version: '1.6.0-dev.0',
    file: 'circuit-construction-kit-dc-virtual-lab_en_phet.html',
    keywords: ['circuit', 'ohm', 'voltmeter', 'ammeter', 'lab'],
  }),
  def({
    id: 'ohms-law',
    title: 'Ohm’s Law',
    category: 'electricity',
    subjects: ['Ohm’s law', 'Resistance', 'Circuits'],
    description:
      'Vary voltage and resistance on a simple circuit and watch current respond instantly — the cleanest possible verification of V = IR.',
    difficulty: 1,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Verify Ohm’s law V = IR',
      'Predict current for given voltage and resistance',
      'Recognize the linear relationship between current and voltage',
    ],
    variables: [
      { symbol: 'V', name: 'Voltage', unit: 'V' },
      { symbol: 'I', name: 'Current', unit: 'A' },
      { symbol: 'R', name: 'Resistance', unit: 'Ω' },
    ],
    equations: [
      { latex: 'V = I R', description: 'Ohm’s law' },
      { latex: 'I = \\frac{V}{R}', description: 'Current as a function of voltage and resistance' },
    ],
    screens: ['Ohm’s Law'],
    version: '1.5.0-dev.6',
    file: 'ohms-law_en_phet.html',
    keywords: ['ohm', 'voltage', 'current', 'resistance', 'circuit'],
  }),
  def({
    id: 'capacitor-lab-basics',
    title: 'Capacitor Lab: Basics',
    category: 'electricity',
    subjects: ['Capacitance', 'Charge', 'Electric fields'],
    description:
      'Charge plates, change area and separation, and read the voltmeter to build intuition for capacitance, charge storage and stored energy.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Relate plate area and separation to capacitance',
      'Observe stored charge for a given voltage',
      'Estimate the energy stored on a capacitor',
    ],
    variables: [
      { symbol: 'C', name: 'Capacitance', unit: 'F' },
      { symbol: 'Q', name: 'Charge', unit: 'C' },
      { symbol: 'V', name: 'Voltage', unit: 'V' },
      { symbol: 'U', name: 'Stored energy', unit: 'J' },
    ],
    equations: [
      { latex: 'C = \\frac{Q}{V}', description: 'Definition of capacitance' },
      { latex: 'C = \\varepsilon_0 \\frac{A}{d}', description: 'Parallel-plate capacitance' },
      { latex: 'U = \\tfrac{1}{2} C V^2', description: 'Energy stored on a capacitor' },
    ],
    screens: ['Introduction', 'Capacitance Lab', 'Dielectric', 'Multiple Capacitors'],
    version: '1.8.0-dev.6',
    file: 'capacitor-lab-basics_en_phet.html',
    keywords: ['capacitor', 'capacitance', 'charge', 'dielectric', 'energy'],
  }),

  // ─── Magnetism ────────────────────────────────────────────────────────────
  def({
    id: 'faradays-law',
    title: 'Faraday’s Law',
    category: 'magnetism',
    subjects: ['Induction', 'Magnetic flux', 'EMF'],
    description:
      'Move a magnet through a coil and watch induced current and field. Experiment with coil turns, magnet strength and speed to probe Faraday’s law.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Relate induced current to the rate of change of magnetic flux',
      'Investigate the effect of coil turns and magnet speed',
      'Apply Lenz’s law to the direction of induced current',
    ],
    variables: [
      { symbol: 'Φ', name: 'Magnetic flux', unit: 'Wb' },
      { symbol: 'ε', name: 'Induced EMF', unit: 'V' },
      { symbol: 'N', name: 'Coil turns', unit: '—' },
      { symbol: 'B', name: 'Magnetic field', unit: 'T' },
    ],
    equations: [
      { latex: '\\mathcal{E} = -N \\frac{d\\Phi_B}{dt}', description: 'Faraday’s law of induction' },
      { latex: '\\Phi_B = B A \\cos\\theta', description: 'Magnetic flux through a loop' },
    ],
    screens: ['Faraday’s Law'],
    version: '1.5.0-dev.3',
    file: 'faradays-law_en_phet.html',
    keywords: ['induction', 'emf', 'flux', 'lenz', 'coil', 'magnet'],
  }),
  def({
    id: 'magnets-and-electromagnets',
    title: 'Magnets & Electromagnets',
    category: 'magnetism',
    subjects: ['Fields', 'Electromagnets', 'Polarity'],
    description:
      'Probe bar magnets, compasses and electromagnets to visualize magnetic field lines and see how current and coil turns shape the field.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Visualize magnetic field lines around bar magnets',
      'Relate electromagnet field strength to current and coil turns',
      'Use a compass to determine field direction',
    ],
    variables: [
      { symbol: 'B', name: 'Magnetic field', unit: 'T' },
      { symbol: 'I', name: 'Current', unit: 'A' },
      { symbol: 'N', name: 'Coil turns', unit: '—' },
    ],
    equations: [
      { latex: 'B = \\mu_0 \\frac{N I}{L}', description: 'Field inside a long solenoid' },
      { latex: '\\vec{F} = q\\vec{v} \\times \\vec{B}', description: 'Magnetic force on a moving charge' },
    ],
    screens: ['Bar Magnet', 'Electromagnet', 'Pickup Coil'],
    version: '1.1.0-dev.0',
    file: 'magnets-and-electromagnets_en_phet.html',
    keywords: ['magnet', 'field lines', 'electromagnet', 'compass', 'solenoid'],
  }),
  def({
    id: 'magnet-and-compass',
    title: 'Magnet and Compass',
    category: 'magnetism',
    subjects: ['Fields', 'Compass', 'Polarity'],
    description:
      'Drag a compass around magnets, electromagnets and the Earth to trace magnetic field lines and understand compass behavior.',
    difficulty: 1,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Map the magnetic field around a bar magnet with a compass',
      'Explain why compasses point north',
      'Compare fields of permanent and electromagnets',
    ],
    variables: [
      { symbol: 'B', name: 'Magnetic field', unit: 'T' },
      { symbol: 'θ', name: 'Compass deflection', unit: '°' },
    ],
    equations: [
      { latex: '\\tau = \\vec{m} \\times \\vec{B}', description: 'Torque on a magnetic dipole' },
    ],
    screens: ['Magnet and Compass', 'Electromagnet', 'Earth'],
    version: '1.1.0-dev.0',
    file: 'magnet-and-compass_en_phet.html',
    keywords: ['compass', 'magnet', 'field', 'earth', 'polarity'],
  }),

  // ─── Waves ────────────────────────────────────────────────────────────────
  def({
    id: 'waves-intro',
    title: 'Waves: Intro',
    category: 'waves',
    subjects: ['Superposition', 'Interference', 'Sound'],
    description:
      'Create water, sound and light waves with one or two sources and observe interference, phase and amplitude effects in real time.',
    difficulty: 1,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Identify wavelength, amplitude and frequency in a wave',
      'Observe constructive and destructive interference',
      'Compare two-source interference across wave types',
    ],
    variables: [
      { symbol: 'λ', name: 'Wavelength', unit: 'm' },
      { symbol: 'A', name: 'Amplitude', unit: 'm' },
      { symbol: 'f', name: 'Frequency', unit: 'Hz' },
      { symbol: 'v', name: 'Wave speed', unit: 'm/s' },
    ],
    equations: [
      { latex: 'v = f \\lambda', description: 'Wave speed relation' },
      { latex: 'y = A_1 \\sin(kx - \\omega t) + A_2 \\sin(kx - \\omega t + \\phi)', description: 'Superposition of two waves' },
    ],
    screens: ['Water', 'Sound', 'Light'],
    version: '1.2.0-dev.0',
    file: 'waves-intro_en_phet.html',
    keywords: ['wave', 'interference', 'amplitude', 'frequency', 'superposition'],
  }),
  def({
    id: 'wave-interference',
    title: 'Wave Interference',
    category: 'waves',
    subjects: ['Interference', 'Diffraction', 'Slits'],
    description:
      'Full wave laboratory: water, sound and light waves with one or two sources, slit diffraction, and detector measurements of intensity.',
    difficulty: 2,
    educationalLevel: 'High school / Introductory university',
    objectives: [
      'Measure wavelength from interference fringe spacing',
      'Study single- and double-slit diffraction',
      'Use the detector to measure wave intensity',
    ],
    variables: [
      { symbol: 'λ', name: 'Wavelength', unit: 'm' },
      { symbol: 'd', name: 'Slit separation', unit: 'm' },
      { symbol: 'a', name: 'Slit width', unit: 'm' },
      { symbol: 'I', name: 'Intensity', unit: 'W/m²' },
    ],
    equations: [
      { latex: 'd \\sin\\theta = m \\lambda', description: 'Double-slit maxima' },
      { latex: 'a \\sin\\theta = m \\lambda', description: 'Single-slit minima' },
      { latex: 'I = I_0 \\cos^2\\left(\\frac{\\pi d \\sin\\theta}{\\lambda}\\right)', description: 'Two-slit intensity pattern' },
    ],
    screens: ['Water', 'Sound', 'Light', 'Slits', 'Diffraction'],
    version: '2.1.0-dev.2',
    file: 'wave-interference_en_phet.html',
    keywords: ['interference', 'diffraction', 'slit', 'intensity', 'water', 'sound', 'light'],
  }),
  def({
    id: 'normal-modes',
    title: 'Normal Modes',
    category: 'waves',
    subjects: ['Standing waves', 'Resonance', 'Harmonics'],
    description:
      'Excite standing waves on strings and plates and count the harmonics — a visual introduction to modes and resonance.',
    difficulty: 2,
    educationalLevel: 'High school / University',
    objectives: [
      'Identify the harmonics of a vibrating string',
      'Relate mode number to the number of nodes',
      'Compare one- and two-dimensional standing waves',
    ],
    variables: [
      { symbol: 'λ', name: 'Wavelength', unit: 'm' },
      { symbol: 'n', name: 'Mode number', unit: '—' },
      { symbol: 'L', name: 'String length', unit: 'm' },
    ],
    equations: [
      { latex: '\\lambda_n = \\frac{2L}{n}', description: 'Standing wave wavelength for mode n' },
      { latex: 'f_n = n f_1', description: 'Harmonic frequencies' },
    ],
    screens: ['Strings', '2D'],
    version: '1.1.0-dev.0',
    file: 'normal-modes_en_phet.html',
    keywords: ['standing wave', 'harmonics', 'resonance', 'node', 'mode'],
  }),

  // ─── Optics ───────────────────────────────────────────────────────────────
  def({
    id: 'bending-light',
    title: 'Bending Light',
    category: 'optics',
    subjects: ['Refraction', 'Snell’s law', 'Prisms'],
    description:
      'Shine a laser through different media and prisms to study refraction, total internal reflection, dispersion and the bending of light.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Verify Snell’s law across material boundaries',
      'Find the critical angle and observe total internal reflection',
      'Explore dispersion through a prism',
    ],
    variables: [
      { symbol: 'n₁, n₂', name: 'Refractive indices', unit: '—' },
      { symbol: 'θ₁', name: 'Angle of incidence', unit: '°' },
      { symbol: 'θ₂', name: 'Angle of refraction', unit: '°' },
      { symbol: 'θ_c', name: 'Critical angle', unit: '°' },
    ],
    equations: [
      { latex: 'n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2', description: 'Snell’s law' },
      { latex: '\\sin\\theta_c = \\frac{n_2}{n_1}', description: 'Critical angle for total internal reflection' },
    ],
    screens: ['Intro', 'Prisms', 'More Tools'],
    version: '1.3.0-dev.0',
    file: 'bending-light_en_phet.html',
    keywords: ['refraction', 'snell', 'prism', 'critical angle', 'laser', 'dispersion'],
  }),
  def({
    id: 'geometric-optics',
    title: 'Geometric Optics',
    category: 'optics',
    subjects: ['Lenses', 'Mirrors', 'Images'],
    description:
      'Place objects before converging and diverging lenses and mirrors, then trace rays to find real and virtual images with the lens equation.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Trace principal rays through lenses and mirrors',
      'Predict image position, size and orientation',
      'Verify the thin lens equation',
    ],
    variables: [
      { symbol: 'f', name: 'Focal length', unit: 'm' },
      { symbol: 'd_o', name: 'Object distance', unit: 'm' },
      { symbol: 'd_i', name: 'Image distance', unit: 'm' },
      { symbol: 'M', name: 'Magnification', unit: '—' },
    ],
    equations: [
      { latex: '\\frac{1}{f} = \\frac{1}{d_o} + \\frac{1}{d_i}', description: 'Thin lens equation' },
      { latex: 'M = -\\frac{d_i}{d_o}', description: 'Magnification' },
    ],
    screens: ['Lens', 'Mirror'],
    version: '1.4.0-dev.2',
    file: 'geometric-optics_en_phet.html',
    keywords: ['lens', 'mirror', 'focal', 'image', 'ray', 'magnification'],
  }),
  def({
    id: 'color-vision',
    title: 'Color Vision',
    category: 'optics',
    subjects: ['Color', 'RGB', 'Vision'],
    description:
      'Shine red, green and blue light on objects and see how their intensities combine — additive color mixing in action.',
    difficulty: 1,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Explain additive color mixing with RGB sources',
      'Predict the perceived color of an object under colored light',
      'Compare the effects of object color and light color',
    ],
    variables: [
      { symbol: 'R, G, B', name: 'Primary intensities', unit: '—' },
      { symbol: 'λ', name: 'Wavelength', unit: 'nm' },
    ],
    equations: [
      { latex: 'C = R + G + B', description: 'Additive color model' },
    ],
    screens: ['Single Bulb', 'RGB Bulbs'],
    version: '1.4.0-dev.0',
    file: 'color-vision_en_phet.html',
    keywords: ['color', 'rgb', 'light', 'vision', 'additive'],
  }),

  // ─── Energy ───────────────────────────────────────────────────────────────
  def({
    id: 'energy-skate-park-basics',
    title: 'Energy Skate Park: Basics',
    category: 'energy',
    subjects: ['Conservation', 'Kinetic & potential energy'],
    description:
      'Skate on ramps and tracks while bar graphs track kinetic, potential and thermal energy, with or without friction.',
    difficulty: 1,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Verify conservation of mechanical energy without friction',
      'Describe energy transfers between kinetic and potential forms',
      'Account for thermal energy when friction is present',
    ],
    variables: [
      { symbol: 'K', name: 'Kinetic energy', unit: 'J' },
      { symbol: 'U', name: 'Gravitational potential energy', unit: 'J' },
      { symbol: 'E_th', name: 'Thermal energy', unit: 'J' },
      { symbol: 'v', name: 'Speed', unit: 'm/s' },
    ],
    equations: [
      { latex: 'E_{\\text{total}} = K + U + E_{\\text{th}}', description: 'Total energy with friction' },
      { latex: 'K = \\tfrac{1}{2} m v^2', description: 'Kinetic energy' },
      { latex: 'U = m g h', description: 'Gravitational potential energy' },
    ],
    screens: ['Introduction', 'Friction', 'Track Playground'],
    version: '1.6.0-dev.0',
    file: 'energy-skate-park-basics_en_phet.html',
    keywords: ['energy', 'conservation', 'kinetic', 'potential', 'friction', 'skate'],
  }),
  def({
    id: 'energy-skate-park',
    title: 'Energy Skate Park',
    category: 'energy',
    subjects: ['Conservation', 'Work', 'Energy pie charts'],
    description:
      'The full skate park: design custom tracks, add friction and measure kinetic, potential and thermal energy with pie charts and bar graphs.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Design tracks that convert potential into kinetic energy',
      'Quantify energy lost to friction and thermal energy',
      'Use pie charts and bar graphs to track conservation',
    ],
    variables: [
      { symbol: 'K', name: 'Kinetic energy', unit: 'J' },
      { symbol: 'U', name: 'Potential energy', unit: 'J' },
      { symbol: 'Q', name: 'Thermal energy', unit: 'J' },
      { symbol: 'v', name: 'Speed', unit: 'm/s' },
    ],
    equations: [
      { latex: 'E_{\\text{total}} = K + U + Q', description: 'Total energy including thermal loss' },
      { latex: 'K = \\tfrac{1}{2} m v^2', description: 'Kinetic energy' },
      { latex: 'W = \\Delta E', description: 'Work–energy theorem' },
    ],
    screens: ['Intro', 'Friction', 'Energy Skate Park', 'Energy Graphs'],
    version: '1.6.0-dev.2',
    file: 'energy-skate-park_en_phet.html',
    keywords: ['energy', 'skate', 'conservation', 'work', 'thermal'],
  }),
  def({
    id: 'energy-forms-and-changes',
    title: 'Energy Forms and Changes',
    category: 'energy',
    subjects: ['Transfers', 'Transformation', 'Systems'],
    description:
      'Build systems that convert energy from one form to another — sun to panel to water to steam to turbine — with live energy flow diagrams.',
    difficulty: 1,
    educationalLevel: 'Middle school',
    objectives: [
      'Trace energy through a multi-stage system',
      'Identify energy transformations in appliances',
      'Recognize energy loss as heat in every conversion',
    ],
    variables: [
      { symbol: 'E', name: 'Energy', unit: 'J' },
      { symbol: 'P', name: 'Power', unit: 'W' },
    ],
    equations: [
      { latex: 'E_{\\text{in}} = E_{\\text{out}} + E_{\\text{loss}}', description: 'Energy balance for a system' },
      { latex: 'E = P \\, t', description: 'Energy from power and time' },
    ],
    screens: ['Intro', 'Systems'],
    version: '1.5.0-dev.5',
    file: 'energy-forms-and-changes_en_phet.html',
    keywords: ['energy', 'transformation', 'transfer', 'system', 'heat'],
  }),

  // ─── Thermodynamics ───────────────────────────────────────────────────────
  def({
    id: 'gas-properties',
    title: 'Gas Properties',
    category: 'thermodynamics',
    subjects: ['Ideal gas', 'Kinetic theory', 'Pressure'],
    description:
      'Pump gas molecules into a chamber, heat or cool it, and observe pressure, volume and temperature relations from the kinetic theory of gases.',
    difficulty: 2,
    educationalLevel: 'High school / Introductory university',
    objectives: [
      'Verify the ideal gas law PV = nRT at constant conditions',
      'Relate temperature to average molecular kinetic energy',
      'Observe pressure from molecular collisions with the walls',
    ],
    variables: [
      { symbol: 'P', name: 'Pressure', unit: 'Pa' },
      { symbol: 'V', name: 'Volume', unit: 'm³' },
      { symbol: 'T', name: 'Temperature', unit: 'K' },
      { symbol: 'n', name: 'Amount of gas', unit: 'mol' },
    ],
    equations: [
      { latex: 'PV = nRT', description: 'Ideal gas law' },
      { latex: '\\langle K \\rangle = \\tfrac{3}{2} k_B T', description: 'Mean molecular kinetic energy' },
      { latex: 'P = \\frac{1}{3} \\frac{N m \\bar{v}^2}{V}', description: 'Kinetic theory pressure' },
    ],
    screens: ['Ideal', 'Explore', 'Energy', 'Diffusion'],
    version: '1.2.0-dev.9',
    file: 'gas-properties_en_phet.html',
    keywords: ['ideal gas', 'pressure', 'temperature', 'kinetic theory', 'molecules'],
  }),
  def({
    id: 'states-of-matter',
    title: 'States of Matter',
    category: 'thermodynamics',
    subjects: ['Phase changes', 'Kinetic theory', 'Latent heat'],
    description:
      'Heat or cool atoms and molecules to drive transitions between solid, liquid and gas, and explore the particle-level picture of phase changes.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Describe phase changes at the particle level',
      'Identify melting, boiling and freezing points',
      'Relate temperature to molecular kinetic energy',
    ],
    variables: [
      { symbol: 'T', name: 'Temperature', unit: 'K' },
      { symbol: 'P', name: 'Pressure', unit: 'Pa' },
      { symbol: 'KE', name: 'Mean kinetic energy', unit: 'J' },
    ],
    equations: [
      { latex: 'Q = m L', description: 'Latent heat during a phase change' },
      { latex: 'Q = m c \\Delta T', description: 'Sensible heat' },
    ],
    screens: ['Solid/Liquid/Gas', 'Phase Changes', 'Interaction', 'Pump'],
    version: '1.3.0-dev.3',
    file: 'states-of-matter_en_phet.html',
    keywords: ['states of matter', 'phase change', 'melting', 'boiling', 'latent heat'],
  }),
  def({
    id: 'states-of-matter-basics',
    title: 'States of Matter: Basics',
    category: 'thermodynamics',
    subjects: ['Phase changes', 'Particles', 'Heat'],
    description:
      'The introductory version: watch atoms vibrate, slide and fly apart as you heat and cool — solids, liquids and gases made visible.',
    difficulty: 1,
    educationalLevel: 'Middle school',
    objectives: [
      'Compare particle arrangement in solids, liquids and gases',
      'Observe phase changes while heating or cooling',
      'Connect temperature to particle motion',
    ],
    variables: [
      { symbol: 'T', name: 'Temperature', unit: 'K' },
      { symbol: 'v', name: 'Particle speed', unit: 'm/s' },
    ],
    equations: [
      { latex: '\\langle KE \\rangle \\propto T', description: 'Kinetic energy proportional to temperature' },
    ],
    screens: ['Solid/Liquid/Gas', 'Phase Changes'],
    version: '1.3.0-dev.0',
    file: 'states-of-matter-basics_en_phet.html',
    keywords: ['states of matter', 'phase', 'solid', 'liquid', 'gas', 'heat'],
  }),

  // ─── Modern Physics ───────────────────────────────────────────────────────
  def({
    id: 'quantum-wave-interference',
    title: 'Quantum Wave Interference',
    category: 'modern-physics',
    subjects: ['Quantum', 'Interference', 'Photons'],
    description:
      'Fire single electrons, photons and neutrons through double slits to explore wave–particle duality and quantum interference patterns.',
    difficulty: 3,
    educationalLevel: 'High school / University',
    objectives: [
      'Observe single-particle build-up of an interference pattern',
      'Compare double-slit patterns for electrons, photons and neutrons',
      'Relate the interference pattern to the de Broglie wavelength',
    ],
    variables: [
      { symbol: 'λ', name: 'De Broglie wavelength', unit: 'm' },
      { symbol: 'd', name: 'Slit separation', unit: 'm' },
      { symbol: 'm', name: 'Particle mass', unit: 'kg' },
      { symbol: 'v', name: 'Particle speed', unit: 'm/s' },
    ],
    equations: [
      { latex: '\\lambda = \\frac{h}{mv}', description: 'De Broglie wavelength' },
      { latex: 'd \\sin\\theta = m\\lambda', description: 'Double-slit maxima condition' },
    ],
    screens: ['Experiment', 'High Intensity', 'Single Particles'],
    version: '1.0.0-dev.5',
    file: 'quantum-wave-interference_en_phet.html',
    keywords: ['quantum', 'double slit', 'wave particle duality', 'electron', 'photon'],
  }),
  def({
    id: 'beta-decay',
    title: 'Beta Decay',
    category: 'modern-physics',
    subjects: ['Radioactivity', 'Beta emission', 'Half-life'],
    description:
      'Fire neutrons at atomic nuclei to trigger beta decay chains and watch the atom transform — an interactive look at radioactivity and half-life.',
    difficulty: 3,
    educationalLevel: 'High school / University',
    objectives: [
      'Observe β⁻ and β⁺ decay processes',
      'Relate decay probability to half-life',
      'Track changes in the atomic nucleus during decay',
    ],
    variables: [
      { symbol: 'Z', name: 'Atomic number', unit: '—' },
      { symbol: 'N', name: 'Neutron count', unit: '—' },
      { symbol: 't₁/₂', name: 'Half-life', unit: 's' },
    ],
    equations: [
      { latex: '{}^A_Z X \\rightarrow {}^{A}_{Z+1} Y + e^- + \\bar{\\nu}_e', description: 'β⁻ decay' },
      { latex: 'N(t) = N_0 \\left(\\tfrac{1}{2}\\right)^{t/t_{1/2}}', description: 'Exponential decay law' },
    ],
    screens: ['Beta Decay', 'Custom'],
    version: '1.0.0-dev.0',
    file: 'beta-decay_en_phet.html',
    keywords: ['beta decay', 'radioactivity', 'half-life', 'nucleus', 'neutrino'],
  }),
  def({
    id: 'isotopes-and-atomic-mass',
    title: 'Isotopes and Atomic Mass',
    category: 'modern-physics',
    subjects: ['Isotopes', 'Atomic mass', 'Stability'],
    description:
      'Build isotopes by adding protons and neutrons, watch the nucleus become stable or radioactive, and compute the weighted average atomic mass.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Define isotopes from neutron count',
      'Use the nuclear belt of stability',
      'Compute average atomic mass from isotope abundances',
    ],
    variables: [
      { symbol: 'Z', name: 'Protons', unit: '—' },
      { symbol: 'N', name: 'Neutrons', unit: '—' },
      { symbol: 'A', name: 'Mass number', unit: 'u' },
    ],
    equations: [
      { latex: '\\bar{m} = \\sum_i x_i m_i', description: 'Weighted average atomic mass' },
      { latex: 'A = Z + N', description: 'Mass number' },
    ],
    screens: ['Isotopes', 'Mix Isotopes', 'Symbol'],
    version: '1.3.0-dev.0',
    file: 'isotopes-and-atomic-mass_en_phet.html',
    keywords: ['isotope', 'atomic mass', 'proton', 'neutron', 'stability'],
  }),
  // ─── Gravity & Orbits ─────────────────────────────────────────────────────
  def({
    id: 'gravity-force-lab',
    title: 'Gravity Force Lab',
    category: 'gravity',
    subjects: ['Gravity', 'Inverse-square law', 'Forces'],
    description:
      'Drag two masses together and watch the gravitational attraction — verify that the force falls off with the square of the distance and scales with each mass.',
    difficulty: 2,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Verify that gravitational force is proportional to the product of the masses',
      'Verify the inverse-square dependence on distance',
      'Compare gravitational force across different planet-scale masses',
    ],
    variables: [
      { symbol: 'F_g', name: 'Gravitational force', unit: 'N' },
      { symbol: 'm₁', name: 'Mass 1', unit: 'kg' },
      { symbol: 'm₂', name: 'Mass 2', unit: 'kg' },
      { symbol: 'r', name: 'Separation', unit: 'm' },
    ],
    equations: [
      { latex: 'F_g = G \\frac{m_1 m_2}{r^2}', description: 'Newton’s law of universal gravitation' },
      { latex: 'G = 6.674 \\times 10^{-11}\\,\\frac{\\text{N m}^2}{\\text{kg}^2}', description: 'Gravitational constant' },
    ],
    screens: ['Intro', 'Universal Law', 'My Solar System', 'Curve Fit'],
    version: '2.3.0-dev.5',
    file: 'gravity-force-lab_en_phet.html',
    keywords: ['gravity', 'gravitation', 'inverse square', 'mass', 'force'],
  }),
  def({
    id: 'gravity-force-lab-basics',
    title: 'Gravity Force Lab: Basics',
    category: 'gravity',
    subjects: ['Gravity', 'Mass', 'Force'],
    description:
      'A simplified gravity lab: move the masses, change their sizes and read the force — perfect for a first encounter with gravitational attraction.',
    difficulty: 1,
    educationalLevel: 'Middle school',
    objectives: [
      'Observe that heavier masses attract more strongly',
      'Observe that the force weakens as distance grows',
      'Read forces off the interactive force meters',
    ],
    variables: [
      { symbol: 'F_g', name: 'Gravitational force', unit: 'N' },
      { symbol: 'm₁', name: 'Mass 1', unit: 'kg' },
      { symbol: 'm₂', name: 'Mass 2', unit: 'kg' },
      { symbol: 'r', name: 'Separation', unit: 'm' },
    ],
    equations: [
      { latex: 'F_g = G \\frac{m_1 m_2}{r^2}', description: 'Newton’s law of universal gravitation' },
    ],
    screens: ['Intro', 'Universal Law'],
    version: '1.2.0-dev.0',
    file: 'gravity-force-lab-basics_en_phet.html',
    keywords: ['gravity', 'mass', 'force', 'attraction', 'basics'],
  }),
  def({
    id: 'gravity-and-orbits',
    title: 'Gravity and Orbits',
    category: 'gravity',
    subjects: ['Orbits', 'Kepler', 'Gravity'],
    description:
      'Put the Sun, Earth and Moon into motion and watch the orbital dance — toggle gravity and velocity to see what keeps planets in their paths.',
    difficulty: 2,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Explain how gravity and velocity combine into stable orbits',
      'Observe how changing mass or distance changes the orbit',
      'Compare model and to-scale views of the solar system',
    ],
    variables: [
      { symbol: 'F_g', name: 'Gravitational force', unit: 'N' },
      { symbol: 'v', name: 'Orbital velocity', unit: 'km/s' },
      { symbol: 'r', name: 'Orbit radius', unit: 'AU' },
    ],
    equations: [
      { latex: 'v = \\sqrt{\\frac{GM}{r}}', description: 'Circular orbital speed' },
      { latex: 'F_g = \\frac{GMm}{r^2}', description: 'Gravitational attraction' },
    ],
    screens: ['Model', 'To Scale'],
    version: '1.7.0-dev.7',
    file: 'gravity-and-orbits_en_phet.html',
    keywords: ['orbit', 'gravity', 'sun', 'earth', 'moon'],
  }),
  def({
    id: 'keplers-laws',
    title: 'Kepler’s Laws',
    category: 'gravity',
    subjects: ['Orbits', 'Kepler', 'Ellipses'],
    description:
      'Drive planets through elliptical orbits and check Kepler’s three laws in action — swept areas, orbit periods and the geometry of the ellipse.',
    difficulty: 3,
    educationalLevel: 'High school / University',
    objectives: [
      'Verify that planets sweep equal areas in equal times (Law 2)',
      'Relate orbit period to semi-major axis (Law 3)',
      'Recognize elliptical orbits with the Sun at a focus (Law 1)',
    ],
    variables: [
      { symbol: 'a', name: 'Semi-major axis', unit: 'AU' },
      { symbol: 'T', name: 'Orbital period', unit: 'y' },
      { symbol: 'e', name: 'Eccentricity', unit: '—' },
    ],
    equations: [
      { latex: 'T^2 \\propto a^3', description: 'Kepler’s third law' },
      { latex: 'A = \\tfrac{1}{2} r^2 \\Delta\\theta', description: 'Swept area in a time step' },
    ],
    screens: ['First Law', 'Second Law', 'Third Law', 'Orbits'],
    version: '1.3.0-dev.0',
    file: 'keplers-laws_en_phet.html',
    keywords: ['kepler', 'orbit', 'ellipse', 'period', 'area'],
  }),
  // ─── Electricity (AC) ─────────────────────────────────────────────────────
  def({
    id: 'circuit-construction-kit-ac',
    title: 'Circuit Construction Kit: AC',
    category: 'electricity',
    subjects: ['AC circuits', 'Reactance', 'Capacitors'],
    description:
      'Build alternating-current circuits with resistors, capacitors, inductors, AC voltage sources and a real-time scope — watch current and voltage phase behaviour.',
    difficulty: 3,
    educationalLevel: 'High school / University',
    objectives: [
      'Compare current and voltage phases across R, C and L elements',
      'Observe capacitive and inductive reactance with frequency',
      'Measure AC voltage and current with meters and the scope',
    ],
    variables: [
      { symbol: 'V', name: 'AC voltage', unit: 'V' },
      { symbol: 'I', name: 'Current', unit: 'A' },
      { symbol: 'f', name: 'Frequency', unit: 'Hz' },
      { symbol: 'X_C', name: 'Capacitive reactance', unit: 'Ω' },
    ],
    equations: [
      { latex: 'X_C = \\frac{1}{2\\pi f C}', description: 'Capacitive reactance' },
      { latex: 'X_L = 2\\pi f L', description: 'Inductive reactance' },
    ],
    screens: ['Intro', 'AC Circuits'],
    version: '1.1.0-dev.4',
    file: 'circuit-construction-kit-ac_en_phet.html',
    keywords: ['ac', 'alternating current', 'capacitor', 'inductor', 'scope'],
  }),
  def({
    id: 'circuit-construction-kit-ac-virtual-lab',
    title: 'Circuit Construction Kit: AC — Virtual Lab',
    category: 'electricity',
    subjects: ['AC circuits', 'Reactance', 'Measurement'],
    description:
      'The AC kit in clean virtual-lab form: schematic-only workspace with ideal wires and all the meters — built for systematic measurements, not tampering.',
    difficulty: 3,
    educationalLevel: 'High school / University',
    objectives: [
      'Measure AC voltages and currents in series and parallel',
      'Observe phase relationships with the oscilloscope',
      'Test frequency dependence of capacitors and inductors',
    ],
    variables: [
      { symbol: 'V', name: 'AC voltage', unit: 'V' },
      { symbol: 'I', name: 'Current', unit: 'A' },
      { symbol: 'f', name: 'Frequency', unit: 'Hz' },
    ],
    equations: [
      { latex: 'X_C = \\frac{1}{2\\pi f C}', description: 'Capacitive reactance' },
      { latex: 'V = I Z', description: 'AC Ohm’s law' },
    ],
    screens: ['Intro', 'AC Circuits'],
    version: '1.1.0-dev.0',
    file: 'circuit-construction-kit-ac-virtual-lab_en_phet.html',
    keywords: ['ac', 'virtual lab', 'reactance', 'scope', 'measurement'],
  }),
  def({
    id: 'resistance-in-a-wire',
    title: 'Resistance in a Wire',
    category: 'electricity',
    subjects: ['Resistance', 'Geometry', 'Ohm’s law'],
    description:
      'Change the length, cross-sectional area and resistivity of a wire and watch its resistance update instantly — the geometry of Ohm’s law made visible.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Relate resistance to wire length and cross-sectional area',
      'Control resistivity and identify the material',
      'Predict resistance changes from geometry',
    ],
    variables: [
      { symbol: 'R', name: 'Resistance', unit: 'Ω' },
      { symbol: 'L', name: 'Length', unit: 'm' },
      { symbol: 'A', name: 'Cross-sectional area', unit: 'm²' },
      { symbol: 'ρ', name: 'Resistivity', unit: 'Ω·m' },
    ],
    equations: [
      { latex: 'R = \\rho \\frac{L}{A}', description: 'Resistance of a wire' },
      { latex: 'V = I R', description: 'Ohm’s law' },
    ],
    screens: ['Resistance in a Wire'],
    version: '1.8.0-dev.0',
    file: 'resistance-in-a-wire_en_phet.html',
    keywords: ['resistance', 'resistivity', 'wire', 'length', 'area'],
  }),
  // ─── Magnetism (induction) ────────────────────────────────────────────────
  def({
    id: 'generator',
    title: 'Generator',
    category: 'magnetism',
    subjects: ['Induction', 'Generators', 'Energy'],
    description:
      'Spin the turbine or crank the coil by hand and light up the bulbs — induction, mechanical work and electrical energy in one classic machine.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Relate mechanical input (turbine, crank) to electrical output',
      'Observe that faster rotation produces more electricity',
      'Trace the energy chain: motion → magnetism → electricity → light',
    ],
    variables: [
      { symbol: 'ε', name: 'Induced EMF', unit: 'V' },
      { symbol: 'Φ_B', name: 'Magnetic flux', unit: 'Wb' },
      { symbol: 'ω', name: 'Rotation rate', unit: 'rad/s' },
    ],
    equations: [
      { latex: '\\varepsilon = -\\frac{d\\Phi_B}{dt}', description: 'Faraday’s law' },
      { latex: 'P = V I', description: 'Electrical power' },
    ],
    screens: ['Generator'],
    version: '1.1.0-dev.0',
    file: 'generator_en_phet.html',
    keywords: ['generator', 'induction', 'turbine', 'faraday', 'power'],
  }),
  def({
    id: 'faradays-electromagnetic-lab',
    title: 'Faraday’s Electromagnetic Lab',
    category: 'magnetism',
    subjects: ['Induction', 'Flux', 'Transformers'],
    description:
      'The full Faraday lab: move magnets through coils, build electromagnets, wire up transformers and pick up voltage with a pick-up coil.',
    difficulty: 3,
    educationalLevel: 'High school / University',
    objectives: [
      'Induce voltage by moving a magnet through a coil',
      'Explore how an electromagnet’s field depends on current',
      'Build a transformer and observe voltage ratios',
    ],
    variables: [
      { symbol: 'Φ_B', name: 'Magnetic flux', unit: 'Wb' },
      { symbol: 'ε', name: 'Induced EMF', unit: 'V' },
      { symbol: 'B', name: 'Magnetic field', unit: 'T' },
      { symbol: 'N', name: 'Number of turns', unit: '—' },
    ],
    equations: [
      { latex: '\\varepsilon = -N \\frac{d\\Phi_B}{dt}', description: 'Faraday’s law with N turns' },
      { latex: 'B = \\mu_0 n I', description: 'Solenoid field' },
    ],
    screens: ['Faraday’s Law', 'Pickup Coil', 'Electromagnet', 'Transformer', 'Generator'],
    version: '1.1.0-dev.0',
    file: 'faradays-electromagnetic-lab_en_phet.html',
    keywords: ['faraday', 'induction', 'transformer', 'electromagnet', 'flux'],
  }),
  // ─── Electrostatics ───────────────────────────────────────────────────────
  def({
    id: 'charges-and-fields',
    title: 'Charges and Fields',
    category: 'electrostatics',
    subjects: ['Electric field', 'Charge', 'Field lines'],
    description:
      'Place positive and negative charges on a field grid, drag sensors through the space and trace the electric field lines and equipotentials.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Map the electric field direction and strength around charges',
      'Relate field strength to distance and charge magnitude',
      'Trace equipotential lines in the grid',
    ],
    variables: [
      { symbol: 'E', name: 'Electric field', unit: 'N/C' },
      { symbol: 'q', name: 'Charge', unit: 'C' },
      { symbol: 'V', name: 'Potential', unit: 'V' },
      { symbol: 'r', name: 'Distance', unit: 'm' },
    ],
    equations: [
      { latex: 'E = \\frac{kq}{r^2}', description: 'Field of a point charge' },
      { latex: 'F = qE', description: 'Force on a test charge' },
    ],
    screens: ['Charges and Fields'],
    version: '1.1.0-dev.12',
    file: 'charges-and-fields_en_phet.html',
    keywords: ['electric field', 'charge', 'equipotential', 'field lines', 'coulomb'],
  }),
  def({
    id: 'balloons-and-static-electricity',
    title: 'Balloons and Static Electricity',
    category: 'electrostatics',
    subjects: ['Static charge', 'Polarization', 'Electrons'],
    description:
      'Rub a balloon on a sweater and watch electrons jump — then bring it near the wall and see polarization pull it into place.',
    difficulty: 1,
    educationalLevel: 'Middle school',
    objectives: [
      'Observe electron transfer by rubbing',
      'Explain attraction via charge polarization',
      'Use the charge view to trace where electrons sit',
    ],
    variables: [
      { symbol: 'q', name: 'Net charge', unit: 'C' },
      { symbol: 'F_e', name: 'Electric force', unit: 'N' },
    ],
    equations: [
      { latex: 'F_e = \\frac{k|q_1 q_2|}{r^2}', description: 'Coulomb’s law' },
    ],
    screens: ['Balloons and Static Electricity'],
    version: '1.6.0-dev.5',
    file: 'balloons-and-static-electricity_en_phet.html',
    keywords: ['static electricity', 'balloon', 'polarization', 'electrons', 'charge'],
  }),
  // ─── Nuclear & Atoms ──────────────────────────────────────────────────────
  def({
    id: 'build-an-atom',
    title: 'Build an Atom',
    category: 'nuclear',
    subjects: ['Atoms', 'Isotopes', 'Ions'],
    description:
      'Assemble atoms from protons, neutrons and electrons and see which element, isotope and ion you built — complete with a symbol game.',
    difficulty: 1,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Identify elements by proton number',
      'Distinguish isotopes and ions from particle counts',
      'Use element notation (symbol, mass number, charge)',
    ],
    variables: [
      { symbol: 'Z', name: 'Protons', unit: '—' },
      { symbol: 'N', name: 'Neutrons', unit: '—' },
      { symbol: 'A', name: 'Mass number', unit: 'u' },
      { symbol: 'q', name: 'Ion charge', unit: 'e' },
    ],
    equations: [
      { latex: 'A = Z + N', description: 'Mass number' },
      { latex: 'q = Z - N_e', description: 'Net charge from electron count' },
    ],
    screens: ['Atom', 'Symbol', 'Game'],
    version: '1.10.0-dev.0',
    file: 'build-an-atom_en_phet.html',
    keywords: ['atom', 'proton', 'neutron', 'electron', 'isotope'],
  }),
  def({
    id: 'alpha-decay',
    title: 'Alpha Decay',
    category: 'nuclear',
    subjects: ['Radioactivity', 'Alpha decay', 'Half-life'],
    description:
      'Watch alpha particles tunnel out of unstable nuclei, follow decay chains down to lead, and study half-life and probability decay curves.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Observe alpha emission and the daughter nucleus',
      'Track a decay series from parent to stable lead',
      'Understand half-life from the probability decay curve',
    ],
    variables: [
      { symbol: 'Z', name: 'Atomic number', unit: '—' },
      { symbol: 'N', name: 'Neutron count', unit: '—' },
      { symbol: 't₁/₂', name: 'Half-life', unit: 's' },
    ],
    equations: [
      { latex: '{}^A_Z X \\rightarrow {}^{A-4}_{Z-2} Y + {}^4_2 \\text{He}', description: 'Alpha decay' },
      { latex: 'N(t) = N_0 e^{-\\lambda t}', description: 'Exponential decay' },
    ],
    screens: ['Alpha Decay', 'Single Nucleus', 'Decay Series'],
    version: '1.0.0-dev.3',
    file: 'alpha-decay_en_phet.html',
    keywords: ['alpha decay', 'radioactivity', 'half-life', 'nucleus', 'decay series'],
  }),
  // ─── Fluids & Density ─────────────────────────────────────────────────────
  def({
    id: 'under-pressure',
    title: 'Under Pressure',
    category: 'fluids',
    subjects: ['Fluid pressure', 'Buoyancy', 'Atmosphere'],
    description:
      'Dive a fluid-filled tank with the atmosphere above it: add fluids, change gravity, and read pressure at any depth with a probe.',
    difficulty: 2,
    educationalLevel: 'High school',
    objectives: [
      'Measure pressure as a function of depth',
      'Observe the effect of fluid density and gravity on pressure',
      'Relate atmospheric and gauge pressure readings',
    ],
    variables: [
      { symbol: 'P', name: 'Pressure', unit: 'Pa' },
      { symbol: 'ρ', name: 'Fluid density', unit: 'kg/m³' },
      { symbol: 'h', name: 'Depth', unit: 'm' },
      { symbol: 'g', name: 'Gravity', unit: 'm/s²' },
    ],
    equations: [
      { latex: 'P = P_0 + \\rho g h', description: 'Hydrostatic pressure at depth h' },
      { latex: 'F_B = \\rho g V_{\\text{disp}}', description: 'Buoyant force' },
    ],
    screens: ['Intro', 'Fluid Pressure', 'Flow'],
    version: '1.2.0-dev.0',
    file: 'under-pressure_en_phet.html',
    keywords: ['pressure', 'fluid', 'depth', 'buoyancy', 'hydrostatic'],
  }),
  def({
    id: 'density',
    title: 'Density',
    category: 'fluids',
    subjects: ['Density', 'Buoyancy', 'Mass & volume'],
    description:
      'Drop blocks into water and read their mass, volume and density — compare mystery materials and verify that density determines sinking and floating.',
    difficulty: 1,
    educationalLevel: 'Middle school / High school',
    objectives: [
      'Measure density from mass and volume',
      'Predict sinking vs floating from density',
      'Identify unknown materials by density',
    ],
    variables: [
      { symbol: 'ρ', name: 'Density', unit: 'kg/m³' },
      { symbol: 'm', name: 'Mass', unit: 'kg' },
      { symbol: 'V', name: 'Volume', unit: 'm³' },
    ],
    equations: [
      { latex: '\\rho = \\frac{m}{V}', description: 'Density' },
      { latex: 'F_B = \\rho_{\\text{fluid}} g V_{\\text{disp}}', description: 'Buoyant force' },
    ],
    screens: ['Intro', 'Compare', 'Mystery', 'Custom'],
    version: '1.3.0-dev.0',
    file: 'density_en_phet.html',
    keywords: ['density', 'mass', 'volume', 'buoyancy', 'float'],
  }),
  // ─── Chemistry ────────────────────────────────────────────────────────────
  def({
    id: 'beers-law-lab',
    title: 'Beer’s Law Lab',
    category: 'chemistry',
    subjects: ['Absorbance', 'Concentration', 'Solutions'],
    description:
      'Shine light through cuvettes of drink mix and measure transmittance and absorbance — the quantitative link between concentration and light absorption.',
    difficulty: 2,
    educationalLevel: 'High school / University',
    objectives: [
      'Relate absorbance to concentration (Beer–Lambert law)',
      'Observe the effect of path length on absorbance',
      'Use the Beer’s law line to determine unknown concentration',
    ],
    variables: [
      { symbol: 'A', name: 'Absorbance', unit: '—' },
      { symbol: 'T', name: 'Transmittance', unit: '%' },
      { symbol: 'c', name: 'Concentration', unit: 'mol/L' },
      { symbol: 'b', name: 'Path length', unit: 'cm' },
    ],
    equations: [
      { latex: 'A = \\varepsilon b c', description: 'Beer–Lambert law' },
      { latex: 'T = 10^{-A}', description: 'Transmittance–absorbance relation' },
    ],
    screens: ['Concentration', 'Beer’s Law'],
    version: '1.9.0-dev.0',
    file: 'beers-law-lab_en_phet.html',
    keywords: ['beer lambert', 'absorbance', 'concentration', 'spectrophotometer', 'solution'],
  }),
  def({
    id: 'blackbody-spectrum',
    title: 'Blackbody Spectrum',
    category: 'chemistry',
    subjects: ['Thermal radiation', 'Spectra', 'Planck'],
    description:
      'Heat the lamp from 3 000 K to 10 000 K and watch the blackbody spectrum shift — the Planck curve, Wien’s law and thermal radiation made visible.',
    difficulty: 3,
    educationalLevel: 'High school / University',
    objectives: [
      'Observe how temperature changes the blackbody curve',
      'Use Wien’s law to locate the peak wavelength',
      'Identify the visible region and lamp colour at each temperature',
    ],
    variables: [
      { symbol: 'T', name: 'Temperature', unit: 'K' },
      { symbol: 'λ_max', name: 'Peak wavelength', unit: 'nm' },
      { symbol: 'I', name: 'Spectral radiance', unit: 'W/(m²·sr·nm)' },
    ],
    equations: [
      { latex: '\\lambda_{\\max} = \\frac{b}{T}', description: 'Wien’s displacement law' },
      { latex: 'B(\\lambda, T) = \\frac{2hc^2}{\\lambda^5} \\frac{1}{e^{hc/(\\lambda k_B T)} - 1}', description: 'Planck radiation law' },
    ],
    screens: ['Blackbody Spectrum'],
    version: '1.1.0-dev.0',
    file: 'blackbody-spectrum_en_phet.html',
    keywords: ['blackbody', 'thermal radiation', 'wien', 'planck', 'spectrum'],
  }),
  def({
    id: 'atomic-interactions',
    title: 'Atomic Interactions',
    category: 'chemistry',
    subjects: ['Intermolecular forces', 'Potential energy', 'Bonding'],
    description:
      'Drag two atoms together and trace the potential-energy curve — watch attraction and repulsion balance into a stable bond, then compare interaction types.',
    difficulty: 3,
    educationalLevel: 'High school / University',
    objectives: [
      'Explain the potential-energy well of a covalent bond',
      'Distinguish Lennard-Jones interactions from electrostatic ones',
      'Relate equilibrium separation to bond strength',
    ],
    variables: [
      { symbol: 'U', name: 'Potential energy', unit: 'J' },
      { symbol: 'r', name: 'Separation', unit: 'pm' },
      { symbol: 'F', name: 'Force between atoms', unit: 'N' },
    ],
    equations: [
      { latex: 'U(r) = 4\\varepsilon \\left[\\left(\\frac{\\sigma}{r}\\right)^{12} - \\left(\\frac{\\sigma}{r}\\right)^6\\right]', description: 'Lennard-Jones potential' },
      { latex: 'F = -\\frac{dU}{dr}', description: 'Force from potential energy' },
    ],
    screens: ['Atoms', 'Molecules'],
    version: '1.3.0-dev.0',
    file: 'atomic-interactions_en_phet.html',
    keywords: ['intermolecular forces', 'lennard-jones', 'potential energy', 'bond', 'atoms'],
  }),
];

const byId = new Map(SIMULATIONS.map((s) => [s.id, s]));

export function getSimulationById(id: string): SimulationDefinition | undefined {
  return byId.get(id);
}

export function getSimulationsByCategory(category: SimulationCategoryId): SimulationDefinition[] {
  return SIMULATIONS.filter((s) => s.category === category);
}

export function searchSimulations(query: string): SimulationDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) return SIMULATIONS;
  return SIMULATIONS.filter((s) =>
    [s.title, s.description, s.subjects.join(' '), s.keywords.join(' ')]
      .join(' ')
      .toLowerCase()
      .includes(q)
  );
}

export function getCategoryById(id: string): SimulationCategory | undefined {
  return SIMULATION_CATEGORIES.find((c) => c.id === id);
}

export function categoryLabel(id: SimulationCategoryId): string {
  return getCategoryById(id)?.label ?? id;
}

export function difficultyLabel(difficulty: SimulationDefinition['difficulty']): string {
  switch (difficulty) {
    case 1:
      return 'Beginner';
    case 2:
      return 'Intermediate';
    case 3:
      return 'Advanced';
  }
}