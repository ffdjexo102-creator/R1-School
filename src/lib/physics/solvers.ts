// ─── R1 Solver Registry & Selection Graph ──────────────────────────────────────
// Numerical solver registry covering ODEs, PDEs, constrained dynamics,
// stiff systems, symplectic integrators, root finders, and Monte Carlo methods.
// The engine records explicit rationale for every solver selection.

import type { SolverEntry, SolverProblemType, SolverSelection } from './types';

export const SOLVER_REGISTRY: Record<string, SolverEntry> = {
  'solver.rk4': {
    id: 'solver.rk4',
    name: 'Explicit Runge-Kutta 4th Order (RK4)',
    category: 'ODE Integrator',
    problemTypes: ['ode', 'wave'],
    algorithm: 'Classical 4-stage 4th order explicit Runge-Kutta',
    stabilityProperties: ['Conditionally stable; bounded stability region along imaginary axis'],
    accuracyOrder: 4,
    complexity: 'O(N) per step (4 force evaluations)',
    parameters: {
      dt: { default: 0.001, description: 'Time step size (seconds)' },
    },
    applicableDomains: ['classical-mechanics', 'waves', 'electromagnetism', 'quantum'],
    limitations: ['Not symplectic (energy drifts over long runs)', 'Unstable for stiff ODEs'],
    references: ['Hairer, Nørsett, Wanner — Solving Ordinary Differential Equations I'],
  },
  'solver.symplectic-euler': {
    id: 'solver.symplectic-euler',
    name: 'Symplectic Euler (Semi-implicit)',
    category: 'Hamiltonian Integrator',
    problemTypes: ['ode', 'hamiltonian', 'constrained_dynamics'],
    algorithm: 'First-order symplectic integrator updating velocity then position',
    stabilityProperties: ['Symplectic (preserves phase-space volume and bounded energy drift)'],
    accuracyOrder: 1,
    complexity: 'O(N) per step (1 force evaluation)',
    parameters: {
      dt: { default: 0.01, description: 'Fixed time step size (seconds)' },
    },
    applicableDomains: ['classical-mechanics', 'astro'],
    limitations: ['First-order accurate (requires small dt for precise trajectories)'],
    references: ['Hairer, Lubich, Wanner — Geometric Numerical Integration'],
  },
  'solver.verlet': {
    id: 'solver.verlet',
    name: 'Velocity Verlet Integration',
    category: 'Hamiltonian Integrator',
    problemTypes: ['ode', 'hamiltonian', 'constrained_dynamics'],
    algorithm: 'Second-order time-reversible symplectic integrator',
    stabilityProperties: ['Symplectic, time-reversible, excellent energy conservation for molecular dynamics'],
    accuracyOrder: 2,
    complexity: 'O(N) per step',
    parameters: {
      dt: { default: 0.005, description: 'Fixed time step size (seconds)' },
    },
    applicableDomains: ['classical-mechanics', 'atomic', 'condensed', 'astro'],
    limitations: ['Velocity-dependent forces (e.g. magnetic field) require predictor-corrector modifications'],
    references: ['Verlet (1967) — Computer Experiments on Classical Fluids'],
  },
  'solver.bdf': {
    id: 'solver.bdf',
    name: 'Backward Differentiation Formulas (BDF / Radau)',
    category: 'Stiff ODE Integrator',
    problemTypes: ['stiff_ode', 'circuit', 'thermal', 'fluid'],
    algorithm: 'Implicit multi-step method using backward differences',
    stabilityProperties: ['A-stable / L-stable up to order 2; stiffly stable up to order 5'],
    accuracyOrder: 5,
    complexity: 'O(N³) per Newton step due to Jacobian inversion',
    parameters: {
      dtMin: { default: 1e-9, description: 'Minimum allowed step size' },
      dtMax: { default: 0.1, description: 'Maximum allowed step size' },
      relTol: { default: 1e-4, description: 'Relative error tolerance' },
    },
    applicableDomains: ['thermodynamics', 'electromagnetism', 'fluids', 'plasma'],
    limitations: ['Requires Jacobian calculation and non-linear system solve per step'],
    references: ['Shampine & Reichelt (1997) — The MATLAB ODE Suite'],
  },
  'solver.constraint-pgs': {
    id: 'solver.constraint-pgs',
    name: 'Projected Gauss-Seidel (PGS / Impulse Constraint)',
    category: 'Constraint Solver',
    problemTypes: ['constrained_dynamics'],
    algorithm: 'Iterative velocity-level constraint solver with unilateral limits (contact, friction)',
    stabilityProperties: ['Unconditionally stable for rigid-body contact networks'],
    accuracyOrder: 1,
    complexity: 'O(N · iterations) where N is contact count',
    parameters: {
      maxIterations: { default: 20, description: 'Maximum solver iterations per frame' },
      erp: { default: 0.2, description: 'Error reduction parameter (position correction)' },
      cfm: { default: 1e-5, description: 'Constraint force mixing (softness)' },
    },
    applicableDomains: ['classical-mechanics', 'fluids'],
    limitations: ['Iterative convergence can exhibit soft/spongy constraints under high mass ratios'],
    references: ['Catto (2005) — Iterative Dynamics with Projected Gauss-Seidel'],
  },
  'solver.finite-volume': {
    id: 'solver.finite-volume',
    name: 'Finite Volume Method (FVM / Godunov)',
    category: 'PDE Solver',
    problemTypes: ['pde', 'fluid', 'diffusion'],
    algorithm: 'Discretizes conservation laws over control volumes with Riemann flux solvers',
    stabilityProperties: ['Strictly conservative; TVD (Total Variation Diminishing) schemes prevent oscillations'],
    accuracyOrder: 2,
    complexity: 'O(N_cells) per step',
    parameters: {
      cfl: { default: 0.5, description: 'Courant-Friedrichs-Lewy stability number (CFL ≤ 1)' },
    },
    applicableDomains: ['fluids', 'plasma', 'astro'],
    limitations: ['CFL condition restricts time step size by spatial mesh resolution (dt ≤ CFL · dx / c)'],
    references: ['Toro (2009) — Riemann Solvers and Numerical Methods for Fluid Dynamics'],
  },
  'solver.finite-element': {
    id: 'solver.finite-element',
    name: 'Finite Element Method (FEM / Galerkin)',
    category: 'PDE Solver',
    problemTypes: ['pde', 'thermal', 'eigenvalue'],
    algorithm: 'Variational formulation using piecewise polynomial basis functions on unstructured meshes',
    stabilityProperties: ['Symmetric positive-definite system matrix for elliptic problems'],
    accuracyOrder: 2,
    complexity: 'O(N^1.5 to N²) depending on sparse matrix solver',
    parameters: {
      elementOrder: { default: 1, description: 'Polynomial degree of elements' },
    },
    applicableDomains: ['elasticity', 'thermodynamics', 'electromagnetism'],
    limitations: ['High memory footprint for 3D fine meshes'],
    references: ['Zienkiewicz & Taylor — The Finite Element Method'],
  },
  'solver.newton-raphson': {
    id: 'solver.newton-raphson',
    name: 'Newton-Raphson Root Finder',
    category: 'Nonlinear Solver',
    problemTypes: ['algebraic', 'nonlinear_root'],
    algorithm: 'Quadratically convergent iterative root finder x_{n+1} = x_n - f(x_n)/f\'(x_n)',
    stabilityProperties: ['Quadratically convergent near root; diverges if initial guess is poor'],
    accuracyOrder: 2,
    complexity: 'O(N³) per iteration for N-dimensional system',
    parameters: {
      tol: { default: 1e-8, description: 'Root tolerance' },
      maxIter: { default: 50, description: 'Maximum iterations' },
    },
    applicableDomains: ['math', 'thermodynamics', 'classical-mechanics'],
    limitations: ['Requires analytical or numerical Jacobian matrix'],
    references: ['Press et al. — Numerical Recipes'],
  },
  'solver.fdtd': {
    id: 'solver.fdtd',
    name: 'Finite-Difference Time-Domain (FDTD / Yee Grid)',
    category: 'Field Solver',
    problemTypes: ['pde', 'wave'],
    algorithm: 'Staggered spatial-temporal grid discretization of Maxwell equations',
    stabilityProperties: ['Exindex-stable under 3D Courant condition c·dt·√(1/dx² + 1/dy² + 1/dz²) ≤ 1'],
    accuracyOrder: 2,
    complexity: 'O(N_grid) per step',
    parameters: {
      courantNumber: { default: 0.9, description: 'CFL fraction relative to stability limit' },
    },
    applicableDomains: ['electromagnetism', 'optics', 'waves'],
    limitations: ['Numerical dispersion on coarse grids; staircasing errors on curved boundaries'],
    references: ['Taflove & Hagness — Computational Electrodynamics: The Finite-Difference Time-Domain Method'],
  },
  'solver.monte-carlo': {
    id: 'solver.monte-carlo',
    name: 'Metropolis Monte Carlo Sampling',
    category: 'Statistical Sampler',
    problemTypes: ['monte_carlo'],
    algorithm: 'Markov chain Monte Carlo (MCMC) generating states with Boltzmann probability distribution',
    stabilityProperties: ['Asymptotically exact by Ergodic Theorem; error scales as 1/√N_samples'],
    accuracyOrder: 1, // 1/sqrt(N)
    complexity: 'O(N_samples) independent of spatial dimension count',
    parameters: {
      numSamples: { default: 10000, description: 'Total Markov chain samples' },
      stepSize: { default: 0.1, description: 'Trial move step magnitude' },
    },
    applicableDomains: ['thermodynamics', 'quantum', 'nuclear', 'condensed'],
    limitations: ['Slow convergence 1/√N; critical slowing down near phase transitions'],
    references: ['Metropolis et al. (1953) — Equation of State Calculations by Fast Computing Machines'],
  },
  'solver.algebraic': {
    id: 'solver.algebraic',
    name: 'Algebraic Equation Solver',
    category: 'Root Finders',
    problemTypes: ['algebraic'],
    algorithm: 'Direct analytical solution or Newton-Raphson root finding for closed-form equations',
    stabilityProperties: ['Converges when initial guess is sufficiently close to root'],
    accuracyOrder: 0, // depends on underlying method
    complexity: 'O(1) for analytical; O(N³) per Newton iteration',
    parameters: {
      tol: { default: 1e-8, description: 'Root tolerance' },
      maxIter: { default: 50, description: 'Maximum iterations' },
    },
    applicableDomains: ['math', 'electromagnetism', 'classical-mechanics'],
    limitations: ['May diverge if initial guess is poor; does not handle systems of nonlinear equations'],
    references: ['Press et al. — Numerical Recipes'],
  },
};

const SOLVER_MAP = new Map<string, SolverEntry>(Object.entries(SOLVER_REGISTRY).map(([id, entry]) => [id, entry]));

export function getSolver(id: string): SolverEntry | undefined {
  return SOLVER_MAP.get(id);
}

export function selectSolver(req: SolverSelectionRequirement): SolverSelection {
  if (req.hasContacts || req.problemType === 'constrained_dynamics') {
    return {
      solverId: 'solver.constraint-pgs',
      rationale:
        'Projected Gauss-Seidel selected because system involves unilateral contact/friction constraints.',
      confidence: 'high',
    };
  }

  if (req.stiff || req.problemType === 'stiff_ode') {
    return {
      solverId: 'solver.bdf',
      rationale:
        'BDF selected because system is stiff; implicit method preserves stability.',
      confidence: 'high',
    };
  }

  if (req.requiresSymplectic) {
    return {
      solverId: 'solver.verlet',
      rationale:
        'Velocity Verlet selected because problem is Hamiltonian and symplectic integration is required.',
      confidence: 'high',
    };
  }

  if (req.hasAnalyticalSolution) {
    return {
      solverId: 'solver.algebraic',
      rationale:
        'Algebraic Equation Solver selected because analytical solution is available; used for verification.',
      confidence: 'high',
    };
  }

  // Default: choose based on problem type and domain
  const entry = SOLVER_REGISTRY[req.problemType] ?? SOLVER_REGISTRY['solver.rk4'];
  return {
    solverId: entry.id,
    rationale: `Solver ${entry.name} selected for problem type ${req.problemType} in domain ${req.domain}.`,
    confidence: 'medium',
  };
}

export interface SolverSelectionRequirement {
  problemType: SolverProblemType;
  stiff?: boolean;
  symplecticRequired?: boolean;
  hasAnalyticalSolution?: boolean;
  requiresSymplectic?: boolean;
  dimensionality?: number;
  domain?: string;
  hasContacts?: boolean;
}

