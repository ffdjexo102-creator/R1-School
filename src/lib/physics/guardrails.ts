// ─── R1 Physics Safety & Numerical Guardrails ───────────────────────────────
// Real-time checks for NaNs, infinites, division by zero, superluminal speeds,
// negative mass/density, nonphysical probabilities, unstable time steps,
// and out-of-domain model parameters.

export interface GuardrailIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  field?: string;
}

export interface StateCheckInput {
  mass?: number;
  density?: number;
  temperature?: number; // Kelvin
  velocity?: { x: number; y: number; z: number };
  probabilities?: number[];
  pressure?: number;
  volume?: number;
}

export interface ParameterCheckInput {
  dt?: number;
  cfl?: number;
  waveSpeed?: number;
  gridSpacing?: number;
  stiffness?: number;
  damping?: number;
}

/** Check general numerical states and parameters for physics model violations. */
export function checkNumericalState(state: StateCheckInput): GuardrailIssue[] {
  const issues: GuardrailIssue[] = [];

  const checkNan = (val: number | undefined, name: string) => {
    if (val !== undefined) {
      if (isNaN(val)) {
        issues.push({ severity: 'error', code: 'NAN_PROPAGATION', message: `NaN detected in ${name}.` });
      } else if (!isFinite(val)) {
        issues.push({ severity: 'error', code: 'INFINITY_PROPAGATION', message: `Infinity detected in ${name}.` });
      }
    }
  };

  checkNan(state.mass, 'mass');
  checkNan(state.density, 'density');
  checkNan(state.temperature, 'temperature');
  checkNan(state.pressure, 'pressure');
  checkNan(state.volume, 'volume');
  if (state.velocity) {
    checkNan(state.velocity.x, 'velocity.x');
    checkNan(state.velocity.y, 'velocity.y');
    checkNan(state.velocity.z, 'velocity.z');
  }

  // Mass/Density checks
  if (state.mass !== undefined && state.mass <= 0) {
    issues.push({
      severity: 'error',
      code: 'INVALID_MASS',
      message: `Negative or zero mass (${state.mass} kg) is nonphysical.`,
      field: 'mass',
    });
  }
  if (state.density !== undefined && state.density < 0) {
    issues.push({
      severity: 'error',
      code: 'INVALID_DENSITY',
      message: `Negative density (${state.density} kg/m³) is nonphysical.`,
      field: 'density',
    });
  }

  // Absolute temperature checks
  if (state.temperature !== undefined && state.temperature < 0) {
    issues.push({
      severity: 'error',
      code: 'INVALID_TEMPERATURE',
      message: `Negative absolute temperature (${state.temperature} K) is physically impossible.`,
      field: 'temperature',
    });
  }

  // Superluminal speeds (Special Relativity limit)
  if (state.velocity) {
    const c = 299792458; // m/s
    const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
    if (speed >= c) {
      issues.push({
        severity: 'error',
        code: 'SUPERLUMINAL_SPEED',
        message: `Velocity (${speed.toExponential(4)} m/s) is superluminal (exceeds speed of light c).`,
        field: 'velocity',
      });
    } else if (speed > 0.1 * c) {
      issues.push({
        severity: 'warning',
        code: 'RELATIVISTIC_REGIME',
        message: `Speed (${speed.toExponential(2)} m/s) exceeds 10% of c. Non-relativistic models are inaccurate.`,
        field: 'velocity',
      });
    }
  }

  // Quantum Probability normalization
  if (state.probabilities) {
    const sum = state.probabilities.reduce((acc, p) => acc + p, 0);
    if (Math.abs(sum - 1.0) > 1e-4) {
      issues.push({
        severity: 'error',
        code: 'PROBABILITY_UNNORMALIZED',
        message: `Quantum probabilities sum to ${sum.toFixed(4)} (must sum to 1.0).`,
        field: 'probabilities',
      });
    }
    for (const p of state.probabilities) {
      if (p < 0 || p > 1) {
        issues.push({
          severity: 'error',
          code: 'INVALID_PROBABILITY',
          message: `Individual probability ${p.toFixed(4)} is outside valid physical range [0, 1].`,
        });
      }
    }
  }

  return issues;
}

/** Check parameter safety (e.g. CFL conditions, damping ratios, solver step sizes). */
export function validateParameters(params: ParameterCheckInput): GuardrailIssue[] {
  const issues: GuardrailIssue[] = [];

  // Stable time step / stiffness
  if (params.dt !== undefined && params.dt <= 0) {
    issues.push({
      severity: 'error',
      code: 'INVALID_DT',
      message: `Time step size dt (${params.dt}) must be positive.`,
      field: 'dt',
    });
  }

  // CFL Stability condition for wave equation solver
  if (params.dt !== undefined && params.waveSpeed !== undefined && params.gridSpacing !== undefined) {
    const cfl = (params.waveSpeed * params.dt) / params.gridSpacing;
    if (cfl > 1.0) {
      issues.push({
        severity: 'error',
        code: 'CFL_INSTABILITY',
        message: `CFL condition violated: CFL = ${cfl.toFixed(2)} > 1.0. Solver will diverge. Decrease dt or increase gridSpacing.`,
        field: 'dt',
      });
    } else if (cfl > 0.9) {
      issues.push({
        severity: 'warning',
        code: 'CFL_HIGH',
        message: `CFL number is high (${cfl.toFixed(2)}). Watch for numerical dispersion.`,
        field: 'dt',
      });
    }
  }

  // Spring mass damper stable damping
  if (params.stiffness !== undefined && params.damping !== undefined) {
    if (params.stiffness < 0) {
      issues.push({
        severity: 'error',
        code: 'INVALID_STIFFNESS',
        message: `Spring stiffness (${params.stiffness}) cannot be negative (would act as an active repeller).`,
        field: 'stiffness',
      });
    }
    if (params.damping < 0) {
      issues.push({
        severity: 'error',
        code: 'INVALID_DAMPING',
        message: `Damping coefficient (${params.damping}) cannot be negative (would amplify motion).`,
        field: 'damping',
      });
    }
  }

  return issues;
}
