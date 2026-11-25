// Auto-generated from src/lib/phet/registry.ts — DO NOT HAND-EDIT.

export type LabDiscipline = 'physics' | 'chemistry' | 'mathematics';

export interface LabSimulation {
  id: string;
  title: string;
  discipline: LabDiscipline;
  category: string;
  subjects: string[];
  description: string;
  difficulty: number;
  educationalLevel: string;
  launchUrl: string;
  phetUrl: string;
  keywords: string[];
}

export const LAB_SIMULATIONS: readonly LabSimulation[] = [
  {
    "id": "projectile-motion",
    "title": "Projectile Motion",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Projectiles",
      "Kinematics",
      "Vectors"
    ],
    "description": "Launch projectiles and explore how initial speed, launch angle and air resistance shape the trajectory, range, height and flight time.",
    "difficulty": 2,
    "educationalLevel": "High school / Introductory university",
    "launchUrl": "/phet/sims/projectile-motion/projectile-motion_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/projectile-motion",
    "keywords": [
      "trajectory",
      "parabola",
      "range",
      "air resistance",
      "kinematics"
    ]
  },
  {
    "id": "forces-and-motion-basics",
    "title": "Forces & Motion: Basics",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Force",
      "Newton’s laws",
      "Friction"
    ],
    "description": "Apply forces to objects and observe motion from Newton’s laws — from a single pushed box to net force, friction and acceleration scenarios.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/forces-and-motion-basics/forces-and-motion-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/forces-and-motion-basics",
    "keywords": [
      "net force",
      "friction",
      "newton",
      "acceleration",
      "push"
    ]
  },
  {
    "id": "pendulum-lab",
    "title": "Pendulum Lab",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Oscillation",
      "Period",
      "Energy"
    ],
    "description": "Investigate the simple pendulum: how length, mass, amplitude and gravity affect the period, and watch the energy exchange between kinetic and potential forms.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/pendulum-lab/pendulum-lab_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/pendulum-lab",
    "keywords": [
      "period",
      "simple harmonic",
      "oscillator",
      "gravity"
    ]
  },
  {
    "id": "masses-and-springs",
    "title": "Masses & Springs",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Hooke’s law",
      "Oscillation",
      "Energy"
    ],
    "description": "Hang masses on springs to study Hooke’s law, spring constant, damped oscillations and the exchange of elastic and gravitational energy.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/masses-and-springs/masses-and-springs_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/masses-and-springs",
    "keywords": [
      "hooke",
      "spring constant",
      "oscillator",
      "damping",
      "elastic"
    ]
  },
  {
    "id": "hookes-law",
    "title": "Hooke’s Law",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Elasticity",
      "Springs",
      "Force"
    ],
    "description": "Stretch and compress springs to measure force versus displacement, verify Hooke’s law and explore elastic energy with real spring constants.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/hookes-law/hookes-law_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/hookes-law",
    "keywords": [
      "hooke",
      "spring",
      "elastic",
      "force",
      "stiffness"
    ]
  },
  {
    "id": "collision-lab",
    "title": "Collision Lab",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Momentum",
      "Collisions",
      "Conservation"
    ],
    "description": "Run 1D and 2D collisions between pucks with adjustable mass and velocity, measuring momentum and kinetic energy before and after impact.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/collision-lab/collision-lab_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/collision-lab",
    "keywords": [
      "momentum",
      "collision",
      "elastic",
      "inelastic",
      "conservation"
    ]
  },
  {
    "id": "balancing-act",
    "title": "Balancing Act",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Torque",
      "Equilibrium",
      "Levers"
    ],
    "description": "Balance beams, masses and humans on a plank to explore torque, rotational equilibrium and the lever principle.",
    "difficulty": 2,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/balancing-act/balancing-act_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/balancing-act",
    "keywords": [
      "torque",
      "balance",
      "lever",
      "equilibrium",
      "moment arm"
    ]
  },
  {
    "id": "friction",
    "title": "Friction",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Friction",
      "Forces",
      "Motion"
    ],
    "description": "Push a crate across different surfaces while force graphs track static and kinetic friction, applied force and acceleration.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/friction/friction_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/friction",
    "keywords": [
      "friction",
      "static",
      "kinetic",
      "normal force",
      "crate"
    ]
  },
  {
    "id": "circuit-construction-kit-dc",
    "title": "Circuit Construction Kit: DC",
    "discipline": "physics",
    "category": "electricity",
    "subjects": [
      "Circuits",
      "Ohm’s law",
      "Kirchhoff"
    ],
    "description": "Build series and parallel circuits with batteries, resistors, bulbs and switches. Measure current and voltage with lab instruments.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/circuit-construction-kit-dc/circuit-construction-kit-dc_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/circuit-construction-kit-dc",
    "keywords": [
      "circuit",
      "ohm",
      "kirchhoff",
      "resistor",
      "battery",
      "bulb"
    ]
  },
  {
    "id": "circuit-construction-kit-dc-virtual-lab",
    "title": "Circuit Construction Kit: DC — Virtual Lab",
    "discipline": "physics",
    "category": "electricity",
    "subjects": [
      "Circuits",
      "Ohm’s law",
      "Kirchhoff"
    ],
    "description": "The lab-only variant of the DC circuit kit: build series and parallel circuits and take precise readings with the full instrument toolkit.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/circuit-construction-kit-dc-virtual-lab/circuit-construction-kit-dc-virtual-lab_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/circuit-construction-kit-dc-virtual-lab",
    "keywords": [
      "circuit",
      "ohm",
      "voltmeter",
      "ammeter",
      "lab"
    ]
  },
  {
    "id": "ohms-law",
    "title": "Ohm’s Law",
    "discipline": "physics",
    "category": "electricity",
    "subjects": [
      "Ohm’s law",
      "Resistance",
      "Circuits"
    ],
    "description": "Vary voltage and resistance on a simple circuit and watch current respond instantly — the cleanest possible verification of V = IR.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/ohms-law/ohms-law_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/ohms-law",
    "keywords": [
      "ohm",
      "voltage",
      "current",
      "resistance",
      "circuit"
    ]
  },
  {
    "id": "capacitor-lab-basics",
    "title": "Capacitor Lab: Basics",
    "discipline": "physics",
    "category": "electricity",
    "subjects": [
      "Capacitance",
      "Charge",
      "Electric fields"
    ],
    "description": "Charge plates, change area and separation, and read the voltmeter to build intuition for capacitance, charge storage and stored energy.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/capacitor-lab-basics/capacitor-lab-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/capacitor-lab-basics",
    "keywords": [
      "capacitor",
      "capacitance",
      "charge",
      "dielectric",
      "energy"
    ]
  },
  {
    "id": "faradays-law",
    "title": "Faraday’s Law",
    "discipline": "physics",
    "category": "magnetism",
    "subjects": [
      "Induction",
      "Magnetic flux",
      "EMF"
    ],
    "description": "Move a magnet through a coil and watch induced current and field. Experiment with coil turns, magnet strength and speed to probe Faraday’s law.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/faradays-law/faradays-law_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/faradays-law",
    "keywords": [
      "induction",
      "emf",
      "flux",
      "lenz",
      "coil",
      "magnet"
    ]
  },
  {
    "id": "magnets-and-electromagnets",
    "title": "Magnets & Electromagnets",
    "discipline": "physics",
    "category": "magnetism",
    "subjects": [
      "Fields",
      "Electromagnets",
      "Polarity"
    ],
    "description": "Probe bar magnets, compasses and electromagnets to visualize magnetic field lines and see how current and coil turns shape the field.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/magnets-and-electromagnets/magnets-and-electromagnets_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/magnets-and-electromagnets",
    "keywords": [
      "magnet",
      "field lines",
      "electromagnet",
      "compass",
      "solenoid"
    ]
  },
  {
    "id": "magnet-and-compass",
    "title": "Magnet and Compass",
    "discipline": "physics",
    "category": "magnetism",
    "subjects": [
      "Fields",
      "Compass",
      "Polarity"
    ],
    "description": "Drag a compass around magnets, electromagnets and the Earth to trace magnetic field lines and understand compass behavior.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/magnet-and-compass/magnet-and-compass_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/magnet-and-compass",
    "keywords": [
      "compass",
      "magnet",
      "field",
      "earth",
      "polarity"
    ]
  },
  {
    "id": "waves-intro",
    "title": "Waves: Intro",
    "discipline": "physics",
    "category": "waves",
    "subjects": [
      "Superposition",
      "Interference",
      "Sound"
    ],
    "description": "Create water, sound and light waves with one or two sources and observe interference, phase and amplitude effects in real time.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/waves-intro/waves-intro_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/waves-intro",
    "keywords": [
      "wave",
      "interference",
      "amplitude",
      "frequency",
      "superposition"
    ]
  },
  {
    "id": "wave-interference",
    "title": "Wave Interference",
    "discipline": "physics",
    "category": "waves",
    "subjects": [
      "Interference",
      "Diffraction",
      "Slits"
    ],
    "description": "Full wave laboratory: water, sound and light waves with one or two sources, slit diffraction, and detector measurements of intensity.",
    "difficulty": 2,
    "educationalLevel": "High school / Introductory university",
    "launchUrl": "/phet/sims/wave-interference/wave-interference_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/wave-interference",
    "keywords": [
      "interference",
      "diffraction",
      "slit",
      "intensity",
      "water",
      "sound",
      "light"
    ]
  },
  {
    "id": "normal-modes",
    "title": "Normal Modes",
    "discipline": "physics",
    "category": "waves",
    "subjects": [
      "Standing waves",
      "Resonance",
      "Harmonics"
    ],
    "description": "Excite standing waves on strings and plates and count the harmonics — a visual introduction to modes and resonance.",
    "difficulty": 2,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/normal-modes/normal-modes_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/normal-modes",
    "keywords": [
      "standing wave",
      "harmonics",
      "resonance",
      "node",
      "mode"
    ]
  },
  {
    "id": "bending-light",
    "title": "Bending Light",
    "discipline": "physics",
    "category": "optics",
    "subjects": [
      "Refraction",
      "Snell’s law",
      "Prisms"
    ],
    "description": "Shine a laser through different media and prisms to study refraction, total internal reflection, dispersion and the bending of light.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/bending-light/bending-light_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/bending-light",
    "keywords": [
      "refraction",
      "snell",
      "prism",
      "critical angle",
      "laser",
      "dispersion"
    ]
  },
  {
    "id": "geometric-optics",
    "title": "Geometric Optics",
    "discipline": "physics",
    "category": "optics",
    "subjects": [
      "Lenses",
      "Mirrors",
      "Images"
    ],
    "description": "Place objects before converging and diverging lenses and mirrors, then trace rays to find real and virtual images with the lens equation.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/geometric-optics/geometric-optics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/geometric-optics",
    "keywords": [
      "lens",
      "mirror",
      "focal",
      "image",
      "ray",
      "magnification"
    ]
  },
  {
    "id": "color-vision",
    "title": "Color Vision",
    "discipline": "physics",
    "category": "optics",
    "subjects": [
      "Color",
      "RGB",
      "Vision"
    ],
    "description": "Shine red, green and blue light on objects and see how their intensities combine — additive color mixing in action.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/color-vision/color-vision_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/color-vision",
    "keywords": [
      "color",
      "rgb",
      "light",
      "vision",
      "additive"
    ]
  },
  {
    "id": "energy-skate-park-basics",
    "title": "Energy Skate Park: Basics",
    "discipline": "physics",
    "category": "energy",
    "subjects": [
      "Conservation",
      "Kinetic & potential energy"
    ],
    "description": "Skate on ramps and tracks while bar graphs track kinetic, potential and thermal energy, with or without friction.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/energy-skate-park-basics/energy-skate-park-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/energy-skate-park-basics",
    "keywords": [
      "energy",
      "conservation",
      "kinetic",
      "potential",
      "friction",
      "skate"
    ]
  },
  {
    "id": "energy-skate-park",
    "title": "Energy Skate Park",
    "discipline": "physics",
    "category": "energy",
    "subjects": [
      "Conservation",
      "Work",
      "Energy pie charts"
    ],
    "description": "The full skate park: design custom tracks, add friction and measure kinetic, potential and thermal energy with pie charts and bar graphs.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/energy-skate-park/energy-skate-park_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/energy-skate-park",
    "keywords": [
      "energy",
      "skate",
      "conservation",
      "work",
      "thermal"
    ]
  },
  {
    "id": "energy-forms-and-changes",
    "title": "Energy Forms and Changes",
    "discipline": "physics",
    "category": "energy",
    "subjects": [
      "Transfers",
      "Transformation",
      "Systems"
    ],
    "description": "Build systems that convert energy from one form to another — sun to panel to water to steam to turbine — with live energy flow diagrams.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/energy-forms-and-changes/energy-forms-and-changes_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/energy-forms-and-changes",
    "keywords": [
      "energy",
      "transformation",
      "transfer",
      "system",
      "heat"
    ]
  },
  {
    "id": "gas-properties",
    "title": "Gas Properties",
    "discipline": "physics",
    "category": "thermodynamics",
    "subjects": [
      "Ideal gas",
      "Kinetic theory",
      "Pressure"
    ],
    "description": "Pump gas molecules into a chamber, heat or cool it, and observe pressure, volume and temperature relations from the kinetic theory of gases.",
    "difficulty": 2,
    "educationalLevel": "High school / Introductory university",
    "launchUrl": "/phet/sims/gas-properties/gas-properties_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/gas-properties",
    "keywords": [
      "ideal gas",
      "pressure",
      "temperature",
      "kinetic theory",
      "molecules"
    ]
  },
  {
    "id": "states-of-matter",
    "title": "States of Matter",
    "discipline": "physics",
    "category": "thermodynamics",
    "subjects": [
      "Phase changes",
      "Kinetic theory",
      "Latent heat"
    ],
    "description": "Heat or cool atoms and molecules to drive transitions between solid, liquid and gas, and explore the particle-level picture of phase changes.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/states-of-matter/states-of-matter_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/states-of-matter",
    "keywords": [
      "states of matter",
      "phase change",
      "melting",
      "boiling",
      "latent heat"
    ]
  },
  {
    "id": "states-of-matter-basics",
    "title": "States of Matter: Basics",
    "discipline": "physics",
    "category": "thermodynamics",
    "subjects": [
      "Phase changes",
      "Particles",
      "Heat"
    ],
    "description": "The introductory version: watch atoms vibrate, slide and fly apart as you heat and cool — solids, liquids and gases made visible.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/states-of-matter-basics/states-of-matter-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/states-of-matter-basics",
    "keywords": [
      "states of matter",
      "phase",
      "solid",
      "liquid",
      "gas",
      "heat"
    ]
  },
  {
    "id": "quantum-wave-interference",
    "title": "Quantum Wave Interference",
    "discipline": "physics",
    "category": "modern-physics",
    "subjects": [
      "Quantum",
      "Interference",
      "Photons"
    ],
    "description": "Fire single electrons, photons and neutrons through double slits to explore wave–particle duality and quantum interference patterns.",
    "difficulty": 3,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/quantum-wave-interference/quantum-wave-interference_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/quantum-wave-interference",
    "keywords": [
      "quantum",
      "double slit",
      "wave particle duality",
      "electron",
      "photon"
    ]
  },
  {
    "id": "beta-decay",
    "title": "Beta Decay",
    "discipline": "physics",
    "category": "modern-physics",
    "subjects": [
      "Radioactivity",
      "Beta emission",
      "Half-life"
    ],
    "description": "Fire neutrons at atomic nuclei to trigger beta decay chains and watch the atom transform — an interactive look at radioactivity and half-life.",
    "difficulty": 3,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/beta-decay/beta-decay_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/beta-decay",
    "keywords": [
      "beta decay",
      "radioactivity",
      "half-life",
      "nucleus",
      "neutrino"
    ]
  },
  {
    "id": "isotopes-and-atomic-mass",
    "title": "Isotopes and Atomic Mass",
    "discipline": "physics",
    "category": "modern-physics",
    "subjects": [
      "Isotopes",
      "Atomic mass",
      "Stability"
    ],
    "description": "Build isotopes by adding protons and neutrons, watch the nucleus become stable or radioactive, and compute the weighted average atomic mass.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/isotopes-and-atomic-mass/isotopes-and-atomic-mass_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/isotopes-and-atomic-mass",
    "keywords": [
      "isotope",
      "atomic mass",
      "proton",
      "neutron",
      "stability"
    ]
  },
  {
    "id": "gravity-force-lab",
    "title": "Gravity Force Lab",
    "discipline": "physics",
    "category": "gravity",
    "subjects": [
      "Gravity",
      "Inverse-square law",
      "Forces"
    ],
    "description": "Drag two masses together and watch the gravitational attraction — verify that the force falls off with the square of the distance and scales with each mass.",
    "difficulty": 2,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/gravity-force-lab/gravity-force-lab_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/gravity-force-lab",
    "keywords": [
      "gravity",
      "gravitation",
      "inverse square",
      "mass",
      "force"
    ]
  },
  {
    "id": "gravity-force-lab-basics",
    "title": "Gravity Force Lab: Basics",
    "discipline": "physics",
    "category": "gravity",
    "subjects": [
      "Gravity",
      "Mass",
      "Force"
    ],
    "description": "A simplified gravity lab: move the masses, change their sizes and read the force — perfect for a first encounter with gravitational attraction.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/gravity-force-lab-basics/gravity-force-lab-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/gravity-force-lab-basics",
    "keywords": [
      "gravity",
      "mass",
      "force",
      "attraction",
      "basics"
    ]
  },
  {
    "id": "gravity-and-orbits",
    "title": "Gravity and Orbits",
    "discipline": "physics",
    "category": "gravity",
    "subjects": [
      "Orbits",
      "Kepler",
      "Gravity"
    ],
    "description": "Put the Sun, Earth and Moon into motion and watch the orbital dance — toggle gravity and velocity to see what keeps planets in their paths.",
    "difficulty": 2,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/gravity-and-orbits/gravity-and-orbits_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/gravity-and-orbits",
    "keywords": [
      "orbit",
      "gravity",
      "sun",
      "earth",
      "moon"
    ]
  },
  {
    "id": "keplers-laws",
    "title": "Kepler’s Laws",
    "discipline": "physics",
    "category": "gravity",
    "subjects": [
      "Orbits",
      "Kepler",
      "Ellipses"
    ],
    "description": "Drive planets through elliptical orbits and check Kepler’s three laws in action — swept areas, orbit periods and the geometry of the ellipse.",
    "difficulty": 3,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/keplers-laws/keplers-laws_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/keplers-laws",
    "keywords": [
      "kepler",
      "orbit",
      "ellipse",
      "period",
      "area"
    ]
  },
  {
    "id": "circuit-construction-kit-ac",
    "title": "Circuit Construction Kit: AC",
    "discipline": "physics",
    "category": "electricity",
    "subjects": [
      "AC circuits",
      "Reactance",
      "Capacitors"
    ],
    "description": "Build alternating-current circuits with resistors, capacitors, inductors, AC voltage sources and a real-time scope — watch current and voltage phase behaviour.",
    "difficulty": 3,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/circuit-construction-kit-ac/circuit-construction-kit-ac_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/circuit-construction-kit-ac",
    "keywords": [
      "ac",
      "alternating current",
      "capacitor",
      "inductor",
      "scope"
    ]
  },
  {
    "id": "circuit-construction-kit-ac-virtual-lab",
    "title": "Circuit Construction Kit: AC — Virtual Lab",
    "discipline": "physics",
    "category": "electricity",
    "subjects": [
      "AC circuits",
      "Reactance",
      "Measurement"
    ],
    "description": "The AC kit in clean virtual-lab form: schematic-only workspace with ideal wires and all the meters — built for systematic measurements, not tampering.",
    "difficulty": 3,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/circuit-construction-kit-ac-virtual-lab/circuit-construction-kit-ac-virtual-lab_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/circuit-construction-kit-ac-virtual-lab",
    "keywords": [
      "ac",
      "virtual lab",
      "reactance",
      "scope",
      "measurement"
    ]
  },
  {
    "id": "resistance-in-a-wire",
    "title": "Resistance in a Wire",
    "discipline": "physics",
    "category": "electricity",
    "subjects": [
      "Resistance",
      "Geometry",
      "Ohm’s law"
    ],
    "description": "Change the length, cross-sectional area and resistivity of a wire and watch its resistance update instantly — the geometry of Ohm’s law made visible.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/resistance-in-a-wire/resistance-in-a-wire_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/resistance-in-a-wire",
    "keywords": [
      "resistance",
      "resistivity",
      "wire",
      "length",
      "area"
    ]
  },
  {
    "id": "generator",
    "title": "Generator",
    "discipline": "physics",
    "category": "magnetism",
    "subjects": [
      "Induction",
      "Generators",
      "Energy"
    ],
    "description": "Spin the turbine or crank the coil by hand and light up the bulbs — induction, mechanical work and electrical energy in one classic machine.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/generator/generator_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/generator",
    "keywords": [
      "generator",
      "induction",
      "turbine",
      "faraday",
      "power"
    ]
  },
  {
    "id": "faradays-electromagnetic-lab",
    "title": "Faraday’s Electromagnetic Lab",
    "discipline": "physics",
    "category": "magnetism",
    "subjects": [
      "Induction",
      "Flux",
      "Transformers"
    ],
    "description": "The full Faraday lab: move magnets through coils, build electromagnets, wire up transformers and pick up voltage with a pick-up coil.",
    "difficulty": 3,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/faradays-electromagnetic-lab/faradays-electromagnetic-lab_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/faradays-electromagnetic-lab",
    "keywords": [
      "faraday",
      "induction",
      "transformer",
      "electromagnet",
      "flux"
    ]
  },
  {
    "id": "charges-and-fields",
    "title": "Charges and Fields",
    "discipline": "physics",
    "category": "electrostatics",
    "subjects": [
      "Electric field",
      "Charge",
      "Field lines"
    ],
    "description": "Place positive and negative charges on a field grid, drag sensors through the space and trace the electric field lines and equipotentials.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/charges-and-fields/charges-and-fields_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/charges-and-fields",
    "keywords": [
      "electric field",
      "charge",
      "equipotential",
      "field lines",
      "coulomb"
    ]
  },
  {
    "id": "balloons-and-static-electricity",
    "title": "Balloons and Static Electricity",
    "discipline": "physics",
    "category": "electrostatics",
    "subjects": [
      "Static charge",
      "Polarization",
      "Electrons"
    ],
    "description": "Rub a balloon on a sweater and watch electrons jump — then bring it near the wall and see polarization pull it into place.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/balloons-and-static-electricity/balloons-and-static-electricity_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/balloons-and-static-electricity",
    "keywords": [
      "static electricity",
      "balloon",
      "polarization",
      "electrons",
      "charge"
    ]
  },
  {
    "id": "build-an-atom",
    "title": "Build an Atom",
    "discipline": "physics",
    "category": "nuclear",
    "subjects": [
      "Atoms",
      "Isotopes",
      "Ions"
    ],
    "description": "Assemble atoms from protons, neutrons and electrons and see which element, isotope and ion you built — complete with a symbol game.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/build-an-atom/build-an-atom_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/build-an-atom",
    "keywords": [
      "atom",
      "proton",
      "neutron",
      "electron",
      "isotope"
    ]
  },
  {
    "id": "alpha-decay",
    "title": "Alpha Decay",
    "discipline": "physics",
    "category": "nuclear",
    "subjects": [
      "Radioactivity",
      "Alpha decay",
      "Half-life"
    ],
    "description": "Watch alpha particles tunnel out of unstable nuclei, follow decay chains down to lead, and study half-life and probability decay curves.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/alpha-decay/alpha-decay_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/alpha-decay",
    "keywords": [
      "alpha decay",
      "radioactivity",
      "half-life",
      "nucleus",
      "decay series"
    ]
  },
  {
    "id": "under-pressure",
    "title": "Under Pressure",
    "discipline": "physics",
    "category": "fluids",
    "subjects": [
      "Fluid pressure",
      "Buoyancy",
      "Atmosphere"
    ],
    "description": "Dive a fluid-filled tank with the atmosphere above it: add fluids, change gravity, and read pressure at any depth with a probe.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/under-pressure/under-pressure_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/under-pressure",
    "keywords": [
      "pressure",
      "fluid",
      "depth",
      "buoyancy",
      "hydrostatic"
    ]
  },
  {
    "id": "density",
    "title": "Density",
    "discipline": "physics",
    "category": "fluids",
    "subjects": [
      "Density",
      "Buoyancy",
      "Mass & volume"
    ],
    "description": "Drop blocks into water and read their mass, volume and density — compare mystery materials and verify that density determines sinking and floating.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/density/density_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/density",
    "keywords": [
      "density",
      "mass",
      "volume",
      "buoyancy",
      "float"
    ]
  },
  {
    "id": "beers-law-lab",
    "title": "Beer’s Law Lab",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "Absorbance",
      "Concentration",
      "Solutions"
    ],
    "description": "Shine light through cuvettes of drink mix and measure transmittance and absorbance — the quantitative link between concentration and light absorption.",
    "difficulty": 2,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/beers-law-lab/beers-law-lab_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/beers-law-lab",
    "keywords": [
      "beer lambert",
      "absorbance",
      "concentration",
      "spectrophotometer",
      "solution"
    ]
  },
  {
    "id": "blackbody-spectrum",
    "title": "Blackbody Spectrum",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "Thermal radiation",
      "Spectra",
      "Planck"
    ],
    "description": "Heat the lamp from 3 000 K to 10 000 K and watch the blackbody spectrum shift — the Planck curve, Wien’s law and thermal radiation made visible.",
    "difficulty": 3,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/blackbody-spectrum/blackbody-spectrum_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/blackbody-spectrum",
    "keywords": [
      "blackbody",
      "thermal radiation",
      "wien",
      "planck",
      "spectrum"
    ]
  },
  {
    "id": "atomic-interactions",
    "title": "Atomic Interactions",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "Intermolecular forces",
      "Potential energy",
      "Bonding"
    ],
    "description": "Drag two atoms together and trace the potential-energy curve — watch attraction and repulsion balance into a stable bond, then compare interaction types.",
    "difficulty": 3,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/atomic-interactions/atomic-interactions_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/atomic-interactions",
    "keywords": [
      "intermolecular forces",
      "lennard-jones",
      "potential energy",
      "bond",
      "atoms"
    ]
  },
  {
    "id": "projectile-data-lab",
    "title": "Projectile Data Lab",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Projectiles",
      "Data analysis",
      "Kinematics"
    ],
    "description": "Launch projectiles and collect landing-position data across many trials, then analyse the statistics of range — physics as an experimental data science.",
    "difficulty": 2,
    "educationalLevel": "High school / Introductory university",
    "launchUrl": "/phet/sims/projectile-data-lab/projectile-data-lab_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/projectile-data-lab",
    "keywords": [
      "projectile",
      "data",
      "statistics",
      "trials",
      "range",
      "measurement"
    ]
  },
  {
    "id": "masses-and-springs-basics",
    "title": "Masses & Springs: Basics",
    "discipline": "physics",
    "category": "mechanics",
    "subjects": [
      "Hooke’s law",
      "Springs",
      "Oscillation"
    ],
    "description": "A first encounter with springs: stretch three different springs with weights, watch them oscillate and discover how stiffness changes the motion.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/masses-and-springs-basics/masses-and-springs-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/masses-and-springs-basics",
    "keywords": [
      "spring",
      "hooke",
      "stretch",
      "oscillation",
      "basics"
    ]
  },
  {
    "id": "buoyancy",
    "title": "Buoyancy",
    "discipline": "physics",
    "category": "fluids",
    "subjects": [
      "Buoyancy",
      "Archimedes",
      "Density"
    ],
    "description": "Weigh blocks in air and underwater to measure the buoyant force directly, and see how density, volume and fluid choice control floating and sinking.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/buoyancy/buoyancy_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/buoyancy",
    "keywords": [
      "buoyancy",
      "archimedes",
      "displacement",
      "float",
      "sink",
      "weight"
    ]
  },
  {
    "id": "buoyancy-basics",
    "title": "Buoyancy: Basics",
    "discipline": "physics",
    "category": "fluids",
    "subjects": [
      "Buoyancy",
      "Floating",
      "Density"
    ],
    "description": "The introductory buoyancy lab: drop blocks of different materials into fresh or salt water and discover what makes things float.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/buoyancy-basics/buoyancy-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/buoyancy-basics",
    "keywords": [
      "buoyancy",
      "float",
      "sink",
      "density",
      "basics"
    ]
  },
  {
    "id": "gases-intro",
    "title": "Gases Intro",
    "discipline": "physics",
    "category": "thermodynamics",
    "subjects": [
      "Ideal gas",
      "Gas laws",
      "Measurement"
    ],
    "description": "Pump gas into a chamber, then heat, cool and compress it while tracking pressure, volume and temperature with real measuring instruments.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/gases-intro/gases-intro_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/gases-intro",
    "keywords": [
      "gas laws",
      "boyle",
      "charles",
      "pressure",
      "temperature",
      "ideal gas"
    ]
  },
  {
    "id": "greenhouse-effect",
    "title": "Greenhouse Effect",
    "discipline": "physics",
    "category": "thermodynamics",
    "subjects": [
      "Radiation",
      "Absorption",
      "Climate"
    ],
    "description": "Fire sunlight and infrared photons at the Earth and its atmosphere, and watch how greenhouse gases absorb and re-emit radiation to warm the surface.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/greenhouse-effect/greenhouse-effect_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/greenhouse-effect",
    "keywords": [
      "greenhouse",
      "radiation",
      "infrared",
      "photons",
      "climate",
      "atmosphere"
    ]
  },
  {
    "id": "diffusion",
    "title": "Diffusion",
    "discipline": "physics",
    "category": "thermodynamics",
    "subjects": [
      "Diffusion",
      "Kinetic theory",
      "Mixing"
    ],
    "description": "Watch two gases mix at the particle level: open the barrier, adjust temperature and particle counts, and see how random motion drives spreading.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/diffusion/diffusion_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/diffusion",
    "keywords": [
      "diffusion",
      "mixing",
      "gas",
      "particles",
      "entropy"
    ]
  },
  {
    "id": "coulombs-law",
    "title": "Coulomb’s Law",
    "discipline": "physics",
    "category": "electrostatics",
    "subjects": [
      "Coulomb’s law",
      "Charge",
      "Force"
    ],
    "description": "Two charged pith balls, two sliders: measure how the electrostatic force scales with charge product and inverse square of separation, in macro and atomic scales.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/coulombs-law/coulombs-law_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/coulombs-law",
    "keywords": [
      "coulomb",
      "electrostatic force",
      "charge",
      "inverse square"
    ]
  },
  {
    "id": "john-travoltage",
    "title": "John Travoltage",
    "discipline": "physics",
    "category": "electrostatics",
    "subjects": [
      "Static charge",
      "Discharge",
      "Electrons"
    ],
    "description": "Rub John’s foot on the carpet to build up charge, move his hand toward the door handle, and time the spark — charge transfer made playful and precise.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/john-travoltage/john-travoltage_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/john-travoltage",
    "keywords": [
      "static",
      "spark",
      "discharge",
      "friction",
      "charge transfer"
    ]
  },
  {
    "id": "molecule-polarity",
    "title": "Molecule Polarity",
    "discipline": "physics",
    "category": "electrostatics",
    "subjects": [
      "Dipoles",
      "Electronegativity",
      "Bond polarity"
    ],
    "description": "Build two- and three-atom molecules, set electronegativities and geometry, and watch bond dipoles and the molecular dipole arrow respond in real time.",
    "difficulty": 2,
    "educationalLevel": "High school / Introductory university",
    "launchUrl": "/phet/sims/molecule-polarity/molecule-polarity_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/molecule-polarity",
    "keywords": [
      "polarity",
      "dipole",
      "electronegativity",
      "bond",
      "molecule"
    ]
  },
  {
    "id": "wave-on-a-string",
    "title": "Wave on a String",
    "discipline": "physics",
    "category": "waves",
    "subjects": [
      "Transverse waves",
      "Superposition",
      "Reflection"
    ],
    "description": "Wiggle, pulse or oscillate the end of a string: watch transverse waves travel, reflect from fixed and loose ends, and interfere when two waves meet.",
    "difficulty": 2,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/wave-on-a-string/wave-on-a-string_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/wave-on-a-string",
    "keywords": [
      "transverse",
      "string",
      "pulse",
      "reflection",
      "superposition",
      "damping"
    ]
  },
  {
    "id": "sound-waves",
    "title": "Sound Waves",
    "discipline": "physics",
    "category": "waves",
    "subjects": [
      "Sound",
      "Standing waves",
      "Resonance"
    ],
    "description": "Excite the air inside a tube and build standing sound waves node by node — compare open and closed pipes and measure their resonant frequencies.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/sound-waves/sound-waves_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/sound-waves",
    "keywords": [
      "sound",
      "standing wave",
      "tube",
      "harmonics",
      "resonance",
      "longitudinal"
    ]
  },
  {
    "id": "fourier-making-waves",
    "title": "Fourier: Making Waves",
    "discipline": "physics",
    "category": "waves",
    "subjects": [
      "Fourier series",
      "Harmonics",
      "Synthesis"
    ],
    "description": "Add sine harmonics together and watch complex waveforms emerge — decompose and synthesise waves, and connect time-domain graphs to Fourier space.",
    "difficulty": 3,
    "educationalLevel": "University",
    "launchUrl": "/phet/sims/fourier-making-waves/fourier-making-waves_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/fourier-making-waves",
    "keywords": [
      "fourier",
      "harmonics",
      "synthesis",
      "series",
      "transform",
      "waveform"
    ]
  },
  {
    "id": "geometric-optics-basics",
    "title": "Geometric Optics: Basics",
    "discipline": "physics",
    "category": "optics",
    "subjects": [
      "Lenses",
      "Images",
      "Refraction"
    ],
    "description": "Move a candle toward and away from a converging lens and watch the image form — a gentle introduction to lenses and image formation.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/geometric-optics-basics/geometric-optics-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/geometric-optics-basics",
    "keywords": [
      "lens",
      "image",
      "converging",
      "basics",
      "focal"
    ]
  },
  {
    "id": "my-solar-system",
    "title": "My Solar System",
    "discipline": "physics",
    "category": "gravity",
    "subjects": [
      "Orbits",
      "N-body gravity",
      "Kepler"
    ],
    "description": "Build your own planetary system: place up to ten bodies with positions, velocities and masses, then watch n-body gravity play out — stable orbits, binary stars and chaos.",
    "difficulty": 2,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/my-solar-system/my-solar-system_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/my-solar-system",
    "keywords": [
      "n-body",
      "orbit",
      "solar system",
      "binary star",
      "gravity",
      "initial conditions"
    ]
  },
  {
    "id": "rutherford-scattering",
    "title": "Rutherford Scattering",
    "discipline": "physics",
    "category": "nuclear",
    "subjects": [
      "Atomic structure",
      "Scattering",
      "Nucleus"
    ],
    "description": "Fire alpha particles at a plum-pudding atom and then at a nuclear atom, and see why the observed large-angle scattering demanded a tiny, dense nucleus.",
    "difficulty": 2,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/rutherford-scattering/rutherford-scattering_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/rutherford-scattering",
    "keywords": [
      "rutherford",
      "gold foil",
      "alpha",
      "nucleus",
      "scattering",
      "atomic model"
    ]
  },
  {
    "id": "build-a-nucleus",
    "title": "Build a Nucleus",
    "discipline": "physics",
    "category": "nuclear",
    "subjects": [
      "Nucleus",
      "Stability",
      "Decay"
    ],
    "description": "Assemble protons and neutrons into nuclei and discover the line of stability: too many of either nucleon and the nucleus decays to find balance.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/build-a-nucleus/build-a-nucleus_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/build-a-nucleus",
    "keywords": [
      "nucleus",
      "proton",
      "neutron",
      "stability",
      "decay",
      "nuclide"
    ]
  },
  {
    "id": "models-of-the-hydrogen-atom",
    "title": "Models of the Hydrogen Atom",
    "discipline": "physics",
    "category": "modern-physics",
    "subjects": [
      "Energy levels",
      "Spectra",
      "Quantum model"
    ],
    "description": "Shoot photons at hydrogen atoms and compare the classical planetary model with Bohr’s quantized orbits — only one predicts the observed spectral lines.",
    "difficulty": 3,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/models-of-the-hydrogen-atom/models-of-the-hydrogen-atom_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/models-of-the-hydrogen-atom",
    "keywords": [
      "hydrogen",
      "bohr",
      "energy levels",
      "spectrum",
      "photon",
      "absorption"
    ]
  },
  {
    "id": "quantum-coin-toss",
    "title": "Quantum Coin Toss",
    "discipline": "physics",
    "category": "modern-physics",
    "subjects": [
      "Quantum probability",
      "Superposition",
      "Measurement"
    ],
    "description": "Flip quantum coins that exist in superpositions of heads and tails, and contrast genuine quantum randomness with classical ignorance about hidden outcomes.",
    "difficulty": 3,
    "educationalLevel": "University",
    "launchUrl": "/phet/sims/quantum-coin-toss/quantum-coin-toss_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/quantum-coin-toss",
    "keywords": [
      "quantum",
      "superposition",
      "probability",
      "measurement",
      "collapse"
    ]
  },
  {
    "id": "quantum-measurement",
    "title": "Quantum Measurement",
    "discipline": "physics",
    "category": "modern-physics",
    "subjects": [
      "Spin",
      "Measurement",
      "Quantum states"
    ],
    "description": "Send spin-½ particles through Stern–Gerlach analysers oriented along different axes and confront the strangeness of quantum measurement sequences.",
    "difficulty": 3,
    "educationalLevel": "University",
    "launchUrl": "/phet/sims/quantum-measurement/quantum-measurement_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/quantum-measurement",
    "keywords": [
      "spin",
      "stern-gerlach",
      "measurement",
      "projection",
      "quantum"
    ]
  },
  {
    "id": "vector-addition",
    "title": "Vector Addition",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Vectors",
      "Components",
      "Resultants"
    ],
    "description": "Drag vectors onto a grid, arrange them tip-to-tail and read the resultant — graphical and component views of vector algebra side by side.",
    "difficulty": 1,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/vector-addition/vector-addition_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/vector-addition",
    "keywords": [
      "vector",
      "components",
      "resultant",
      "tip-to-tail",
      "addition"
    ]
  },
  {
    "id": "vector-addition-equations",
    "title": "Vector Addition: Equations",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Vectors",
      "Components",
      "Algebra"
    ],
    "description": "The analytical companion to Vector Addition: compute resultants from components, verify with the graphical view and practise the component method.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/vector-addition-equations/vector-addition-equations_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/vector-addition-equations",
    "keywords": [
      "vector",
      "components",
      "equations",
      "analytical",
      "trigonometry"
    ]
  },
  {
    "id": "trig-tour",
    "title": "Trig Tour",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Trigonometry",
      "Unit circle",
      "Functions"
    ],
    "description": "Ride a point around the unit circle and trace sine, cosine and tangent — connecting angles, triangles and periodic functions in one continuous tour.",
    "difficulty": 1,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/trig-tour/trig-tour_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/trig-tour",
    "keywords": [
      "trigonometry",
      "unit circle",
      "sine",
      "cosine",
      "tangent",
      "angle"
    ]
  },
  {
    "id": "calculus-grapher",
    "title": "Calculus Grapher",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Derivatives",
      "Integrals",
      "Functions"
    ],
    "description": "Sketch any function and watch its derivative and integral appear — the visual heart of differential and integral calculus, from slopes to accumulated area.",
    "difficulty": 2,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/calculus-grapher/calculus-grapher_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/calculus-grapher",
    "keywords": [
      "derivative",
      "integral",
      "slope",
      "area",
      "calculus",
      "graph"
    ]
  },
  {
    "id": "plinko-probability",
    "title": "Plinko Probability",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Probability",
      "Binomial distribution",
      "Statistics"
    ],
    "description": "Drop balls through a Galton board of pegs and watch the binomial distribution emerge — then let the normal curve take over as trials accumulate.",
    "difficulty": 2,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/plinko-probability/plinko-probability_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/plinko-probability",
    "keywords": [
      "probability",
      "galton",
      "binomial",
      "normal",
      "distribution",
      "random"
    ]
  },
  {
    "id": "curve-fitting",
    "title": "Curve Fitting",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Regression",
      "Residuals",
      "Data analysis"
    ],
    "description": "Drag data points and fit polynomial curves by least squares — residuals update live, showing exactly what “best fit” means.",
    "difficulty": 2,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/curve-fitting/curve-fitting_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/curve-fitting",
    "keywords": [
      "fitting",
      "least squares",
      "residuals",
      "polynomial",
      "regression"
    ]
  },
  {
    "id": "least-squares-regression",
    "title": "Least-Squares Regression",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Linear regression",
      "Correlation",
      "Data analysis"
    ],
    "description": "Place your own data points and find the best straight line through them — the workhorse of experimental physics data reduction, with r and r² readouts.",
    "difficulty": 2,
    "educationalLevel": "High school / University",
    "launchUrl": "/phet/sims/least-squares-regression/least-squares-regression_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/least-squares-regression",
    "keywords": [
      "regression",
      "line of best fit",
      "correlation",
      "data",
      "slope"
    ]
  },
  {
    "id": "molecules-and-light",
    "title": "Molecules and Light",
    "discipline": "physics",
    "category": "modern-physics",
    "subjects": [
      "Photon absorption",
      "Infrared",
      "Molecular motion"
    ],
    "description": "Shine infrared, visible and ultraviolet photons at molecules and watch them stretch, bend, spin and jump — how light of each colour interacts with matter.",
    "difficulty": 2,
    "educationalLevel": "High school / Introductory university",
    "launchUrl": "/phet/sims/molecules-and-light/molecules-and-light_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/molecules-and-light",
    "keywords": [
      "photon",
      "absorption",
      "infrared",
      "vibration",
      "greenhouse gas",
      "molecule"
    ]
  },
  {
    "id": "molarity",
    "title": "Molarity",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "Concentration",
      "Solutions",
      "Moles"
    ],
    "description": "Dissolve drink mix or cobalt chloride in water, vary solute moles and solution volume, and watch the colour track concentration — a direct exploration of M = n/V.",
    "difficulty": 2,
    "educationalLevel": "High school / Introductory university",
    "launchUrl": "/phet/sims/molarity/molarity_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/molarity",
    "keywords": [
      "molarity",
      "concentration",
      "moles",
      "solution",
      "dilution",
      "saturation"
    ]
  },
  {
    "id": "concentration",
    "title": "Concentration",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "Solutions",
      "Mixtures",
      "Saturation"
    ],
    "description": "Add concentrated stock or pure water to a beaker, evaporate solvent, and watch colour intensity reveal how much solute is dissolved per litre.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/concentration/concentration_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/concentration",
    "keywords": [
      "concentration",
      "dilution",
      "evaporation",
      "saturated",
      "solution"
    ]
  },
  {
    "id": "acid-base-solutions",
    "title": "Acid-Base Solutions",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "Acids & bases",
      "pH",
      "Dissociation"
    ],
    "description": "Compare strong and weak acids at the particle level, insert probes to read pH and conductivity, and see why equal concentrations can give very different acidity.",
    "difficulty": 2,
    "educationalLevel": "High school / Introductory university",
    "launchUrl": "/phet/sims/acid-base-solutions/acid-base-solutions_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/acid-base-solutions",
    "keywords": [
      "acid",
      "base",
      "ph",
      "dissociation",
      "conductivity",
      "weak",
      "strong"
    ]
  },
  {
    "id": "balancing-chemical-equations",
    "title": "Balancing Chemical Equations",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "Stoichiometry",
      "Conservation",
      "Reactions"
    ],
    "description": "Balance skeleton equations from simple combustion to challenging redox-style reactions while bar charts verify that no atom is created or destroyed.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/balancing-chemical-equations/balancing-chemical-equations_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/balancing-chemical-equations",
    "keywords": [
      "balancing",
      "stoichiometry",
      "conservation of mass",
      "coefficients",
      "reaction"
    ]
  },
  {
    "id": "build-a-molecule",
    "title": "Build a Molecule",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "Molecules",
      "Formulas",
      "Bonding"
    ],
    "description": "Drag atoms together to assemble molecules from H₂ to caffeine-scale structures, then match formulas and collect the molecules you build.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/build-a-molecule/build-a-molecule_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/build-a-molecule",
    "keywords": [
      "molecule",
      "formula",
      "atoms",
      "bonding",
      "collection"
    ]
  },
  {
    "id": "reactants-products-and-leftovers",
    "title": "Reactants, Products and Leftovers",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "Reactions",
      "Limiting reagent",
      "Stoichiometry"
    ],
    "description": "Feed sandwiches and chemical reactions with fixed ingredient ratios, then count what reacts, what forms and what is left over — limiting reagents made concrete.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/reactants-products-and-leftovers/reactants-products-and-leftovers_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/reactants-products-and-leftovers",
    "keywords": [
      "limiting reagent",
      "leftover",
      "reaction",
      "products",
      "reactants"
    ]
  },
  {
    "id": "molecule-shapes",
    "title": "Molecule Shapes",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "VSEPR",
      "Geometry",
      "Bond angles"
    ],
    "description": "Build molecules with two to six electron groups and watch lone pairs squeeze bond angles — molecular geometry emerging from electron-pair repulsion.",
    "difficulty": 2,
    "educationalLevel": "High school / Introductory university",
    "launchUrl": "/phet/sims/molecule-shapes/molecule-shapes_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/molecule-shapes",
    "keywords": [
      "vsepr",
      "geometry",
      "lone pair",
      "bond angle",
      "tetrahedral"
    ]
  },
  {
    "id": "molecule-shapes-basics",
    "title": "Molecule Shapes: Basics",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "VSEPR",
      "Geometry",
      "Shapes"
    ],
    "description": "The introductory version: add bonds and lone pairs to a central atom and discover why molecules take up flat, pyramidal and tetrahedral shapes.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/molecule-shapes-basics/molecule-shapes-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/molecule-shapes-basics",
    "keywords": [
      "vsepr",
      "shapes",
      "lone pair",
      "molecular geometry"
    ]
  },
  {
    "id": "ph-scale",
    "title": "pH Scale",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "pH",
      "Acids & bases",
      "Logarithms"
    ],
    "description": "Dip into everyday liquids from battery acid to drain cleaner, zoom from macro to molecular scale, and read how each pH step is a tenfold change in acidity.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/ph-scale/ph-scale_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/ph-scale",
    "keywords": [
      "ph",
      "acid",
      "base",
      "logarithm",
      "hydronium",
      "hydroxide"
    ]
  },
  {
    "id": "ph-scale-basics",
    "title": "pH Scale: Basics",
    "discipline": "chemistry",
    "category": "chemistry",
    "subjects": [
      "pH",
      "Everyday chemistry",
      "Acids & bases"
    ],
    "description": "The introductory version: test common liquids, rank them from acidic to basic, and watch the colour of cabbage-juice style indicators change.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/ph-scale-basics/ph-scale-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/ph-scale-basics",
    "keywords": [
      "ph",
      "acidic",
      "basic",
      "indicator",
      "everyday liquids"
    ]
  },
  {
    "id": "graphing-lines",
    "title": "Graphing Lines",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Linear graphs",
      "Slope",
      "Intercepts"
    ],
    "description": "Slide slope and intercept values and watch lines sweep the plane — slope–intercept, point–slope and line-game screens make linear functions visual.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/graphing-lines/graphing-lines_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/graphing-lines",
    "keywords": [
      "line",
      "slope",
      "intercept",
      "linear",
      "graph"
    ]
  },
  {
    "id": "graphing-slope-intercept",
    "title": "Graphing Slope-Intercept",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Linear graphs",
      "Slope",
      "Game"
    ],
    "description": "A focused challenge: build the line y = mx + b that passes through floating stars by tuning slope and intercept — linear-function intuition as a game.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/graphing-slope-intercept/graphing-slope-intercept_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/graphing-slope-intercept",
    "keywords": [
      "slope intercept",
      "line",
      "graph",
      "game",
      "linear"
    ]
  },
  {
    "id": "graphing-quadratics",
    "title": "Graphing Quadratics",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Parabolas",
      "Vertex form",
      "Roots"
    ],
    "description": "Morph parabolas through vertex, standard and factored forms while watching roots, axis of symmetry and opening direction respond instantly.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/graphing-quadratics/graphing-quadratics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/graphing-quadratics",
    "keywords": [
      "quadratic",
      "parabola",
      "vertex",
      "roots",
      "factored"
    ]
  },
  {
    "id": "mean-share-and-balance",
    "title": "Mean: Share and Balance",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Statistics",
      "Mean",
      "Data"
    ],
    "description": "Share candies equally or balance a seesaw of data points — two complementary models that turn the arithmetic mean into something you can see and feel.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/mean-share-and-balance/mean-share-and-balance_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/mean-share-and-balance",
    "keywords": [
      "mean",
      "average",
      "balance point",
      "statistics",
      "fair share"
    ]
  },
  {
    "id": "center-and-spread",
    "title": "Center and Spread",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Statistics",
      "Median",
      "Variability"
    ],
    "description": "Drag data points and watch median, mean, interquartile range and mean absolute deviation respond — building judgement about what “typical” and “spread out” mean.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/center-and-spread/center-and-spread_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/center-and-spread",
    "keywords": [
      "median",
      "quartiles",
      "variability",
      "distribution",
      "statistics"
    ]
  },
  {
    "id": "center-and-variability",
    "title": "Center and Variability",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Statistics",
      "Data comparison",
      "Variability"
    ],
    "description": "Compare datasets that share a center but differ wildly in spread — the essential statistical idea behind measurement uncertainty in every physics lab.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/center-and-variability/center-and-variability_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/center-and-variability",
    "keywords": [
      "variability",
      "standard deviation",
      "comparison",
      "statistics"
    ]
  },
  {
    "id": "equality-explorer",
    "title": "Equality Explorer",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Equations",
      "Algebra",
      "Balance model"
    ],
    "description": "Solve linear equations by keeping a balance level: whatever you do to one side you must do to the other, with positive and negative tiles as manipulatives.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/equality-explorer/equality-explorer_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/equality-explorer",
    "keywords": [
      "equation",
      "solve",
      "balance",
      "algebra",
      "unknown"
    ]
  },
  {
    "id": "projectile-sampling-distributions",
    "title": "Projectile Sampling Distributions",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Sampling",
      "Central limit theorem",
      "Measurement"
    ],
    "description": "Fire samples of projectiles at fixed settings, collect their ranges, and watch the distribution of sample means tighten around μ — statistics inside a physics experiment.",
    "difficulty": 3,
    "educationalLevel": "University",
    "launchUrl": "/phet/sims/projectile-sampling-distributions/projectile-sampling-distributions_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/projectile-sampling-distributions",
    "keywords": [
      "sampling distribution",
      "standard error",
      "central limit theorem",
      "uncertainty",
      "measurement"
    ]
  },
  {
    "id": "quantum-bound-states",
    "title": "Quantum Bound States",
    "discipline": "physics",
    "category": "modern-physics",
    "subjects": [
      "Energy levels",
      "Wavefunctions",
      "Potential wells"
    ],
    "description": "Trap particles in boxes, wells and Coulomb potentials and watch discrete energy levels and standing-wave wavefunctions appear — quantisation from boundary conditions.",
    "difficulty": 3,
    "educationalLevel": "University",
    "launchUrl": "/phet/sims/quantum-bound-states/quantum-bound-states_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/quantum-bound-states",
    "keywords": [
      "energy levels",
      "wavefunction",
      "schrodinger",
      "particle in a box",
      "quantisation"
    ]
  },
  {
    "id": "xray-diffraction",
    "title": "X-Ray Diffraction",
    "discipline": "physics",
    "category": "modern-physics",
    "subjects": [
      "Bragg’s law",
      "Crystals",
      "Waves"
    ],
    "description": "Rotate a crystal in an X-ray beam and record interference maxima — the technique that revealed DNA’s double helix, governed by Bragg’s law.",
    "difficulty": 3,
    "educationalLevel": "University",
    "launchUrl": "/phet/sims/xray-diffraction/xray-diffraction_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/xray-diffraction",
    "keywords": [
      "bragg",
      "diffraction",
      "crystal",
      "lattice",
      "x-ray"
    ]
  },
  {
    "id": "sound",
    "title": "Sound",
    "discipline": "physics",
    "category": "waves",
    "subjects": [
      "Sound waves",
      "Frequency",
      "Amplitude"
    ],
    "description": "Drive a speaker, send pressure waves through air toward a listener, and tune frequency and amplitude to explore pitch, loudness and wave propagation.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/sound/sound_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/sound",
    "keywords": [
      "sound",
      "speaker",
      "pitch",
      "loudness",
      "pressure wave"
    ]
  },
  {
    "id": "equality-explorer-basics",
    "title": "Equality Explorer: Basics",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Equations",
      "Balance model",
      "Algebra"
    ],
    "description": "A first balance scale for equations: add or remove positive tiles from each side until the unknown is isolated — the concrete foundation of solving equations.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/equality-explorer-basics/equality-explorer-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/equality-explorer-basics",
    "keywords": [
      "equation",
      "balance",
      "solve",
      "tiles",
      "basics"
    ]
  },
  {
    "id": "equality-explorer-two-variables",
    "title": "Equality Explorer: Two Variables",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Equations",
      "Linear systems",
      "Algebra"
    ],
    "description": "Two unknowns on one balance: explore how x and y terms combine, why one equation cannot pin down both, and what it takes to constrain a solution.",
    "difficulty": 2,
    "educationalLevel": "High school",
    "launchUrl": "/phet/sims/equality-explorer-two-variables/equality-explorer-two-variables_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/equality-explorer-two-variables",
    "keywords": [
      "two variables",
      "linear equation",
      "simplify",
      "like terms"
    ]
  },
  {
    "id": "function-builder",
    "title": "Function Builder",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Functions",
      "Composition",
      "Transformations"
    ],
    "description": "Stack function machines into pipelines and feed them numbers or shapes — composition, order of operations and inverse functions as tangible machinery.",
    "difficulty": 2,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/function-builder/function-builder_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/function-builder",
    "keywords": [
      "function machine",
      "composition",
      "inverse",
      "order of operations"
    ]
  },
  {
    "id": "function-builder-basics",
    "title": "Function Builder: Basics",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Functions",
      "Machines",
      "Patterns"
    ],
    "description": "The introductory version: guess the rule of a mystery machine from what comes out, then build your own with double-number inputs.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/function-builder-basics/function-builder-basics_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/function-builder-basics",
    "keywords": [
      "function machine",
      "rule guessing",
      "input output",
      "patterns"
    ]
  },
  {
    "id": "expression-exchange",
    "title": "Expression Exchange",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Algebra tiles",
      "Expressions",
      "Simplification"
    ],
    "description": "Build and simplify algebraic expressions with tiles, then match simplified forms — the game screens turn like-term collection into fluent practice.",
    "difficulty": 2,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/expression-exchange/expression-exchange_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/expression-exchange",
    "keywords": [
      "algebra tiles",
      "like terms",
      "simplify",
      "expand",
      "equivalent expressions"
    ]
  },
  {
    "id": "number-line-distance",
    "title": "Number Line: Distance",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Number line",
      "Absolute value",
      "Distance"
    ],
    "description": "Explore distance on a number line: |a − b| as steps between points, distance from zero, and why order of subtraction does not change a distance.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/number-line-distance/number-line-distance_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/number-line-distance",
    "keywords": [
      "number line",
      "distance",
      "absolute value",
      "magnitude"
    ]
  },
  {
    "id": "number-line-integers",
    "title": "Number Line: Integers",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Integers",
      "Ordering",
      "Number sense"
    ],
    "description": "Place integers on an unlabelled number line using only neighbouring landmarks — estimation and ordering skills that anchor every later measurement.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/number-line-integers/number-line-integers_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/number-line-integers",
    "keywords": [
      "integers",
      "number line",
      "ordering",
      "estimation"
    ]
  },
  {
    "id": "number-line-operations",
    "title": "Number Line: Operations",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Arithmetic",
      "Addition",
      "Subtraction"
    ],
    "description": "Slide net-worth chips along a financial number line: addition and subtraction become directed movement, making signed-number arithmetic visible.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/number-line-operations/number-line-operations_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/number-line-operations",
    "keywords": [
      "addition",
      "subtraction",
      "signed numbers",
      "net worth",
      "operations"
    ]
  },
  {
    "id": "quadrilateral",
    "title": "Quadrilateral",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Geometry",
      "Quadrilaterals",
      "Classification"
    ],
    "description": "Drag the vertices of a quadrilateral and watch side lengths, angles and diagonals update live — discover what makes a shape a parallelogram, rhombus or kite.",
    "difficulty": 1,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/quadrilateral/quadrilateral_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/quadrilateral",
    "keywords": [
      "quadrilateral",
      "parallelogram",
      "rhombus",
      "diagonals",
      "geometry"
    ]
  },
  {
    "id": "ratio-and-proportion",
    "title": "Ratio and Proportion",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Ratios",
      "Proportionality",
      "Double number line"
    ],
    "description": "Mix paint recipes and race proportional runners: keep ratios constant while totals grow, and see unit rates emerge on a double number line.",
    "difficulty": 2,
    "educationalLevel": "Middle school / High school",
    "launchUrl": "/phet/sims/ratio-and-proportion/ratio-and-proportion_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/ratio-and-proportion",
    "keywords": [
      "ratio",
      "proportion",
      "unit rate",
      "double number line",
      "scaling"
    ]
  },
  {
    "id": "proportion-playground",
    "title": "Proportion Playground",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Proportions",
      "Scaling",
      "Measurement"
    ],
    "description": "Scale rings, balloons and recipes to match a target proportion — direct and inverse proportional reasoning across playful, measurable scenes.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/proportion-playground/proportion-playground_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/proportion-playground",
    "keywords": [
      "proportional",
      "scaling",
      "constant of proportionality",
      "matching"
    ]
  },
  {
    "id": "unit-rates",
    "title": "Unit Rates",
    "discipline": "mathematics",
    "category": "mathematics",
    "subjects": [
      "Rates",
      "Price per unit",
      "Best buy"
    ],
    "description": "Compare prices per pound across market stalls and race cars at different speeds — build the rate intuition behind every “per” in physics.",
    "difficulty": 1,
    "educationalLevel": "Middle school",
    "launchUrl": "/phet/sims/unit-rates/unit-rates_en_phet.html",
    "phetUrl": "https://phet.colorado.edu/en/simulations/unit-rates",
    "keywords": [
      "unit rate",
      "price",
      "speed",
      "comparison",
      "best buy"
    ]
  }
];
