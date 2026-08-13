// ─── R1 Physics Units & Dimensional Analysis ──────────────────────────────
// SI base dimensions, derived quantities, unit conversion, dimensional checks,
// dimensionless groups, Buckingham Pi theorem helper, significant figures.

import type { PhysicsEquation, EquationSymbolDef } from './types';

// ─── Dimension vectors ──────────────────────────────────────────────────────
// Order: [M, L, T, I, Θ, N, J] — mass, length, time, current, temperature, amount, luminous intensity
export type DimensionVector = readonly [number, number, number, number, number, number, number];

/** Create a dimension vector. */
export const D = (
  M = 0,
  L = 0,
  T = 0,
  I = 0,
  Theta = 0,
  N = 0,
  J = 0,
): DimensionVector => [M, L, T, I, Theta, N, J];

/** Common dimension vectors. */
export const DIM = {
  dimensionless: D(),
  length: D(0, 1),
  time: D(0, 0, 1),
  mass: D(1),
  current: D(0, 0, 0, 1),
  temperature: D(0, 0, 0, 0, 1),
  amount: D(0, 0, 0, 0, 0, 1),
  luminous: D(0, 0, 0, 0, 0, 0, 1),
  velocity: D(0, 1, -1),
  acceleration: D(0, 1, -2),
  force: D(1, 1, -2),
  energy: D(1, 2, -2),
  power: D(1, 2, -3),
  pressure: D(1, -1, -2),
  frequency: D(0, 0, -1),
  charge: D(0, 0, 1, 1),
  voltage: D(1, 2, -3, -1),
  resistance: D(1, 2, -3, -2),
  capacitance: D(-1, -2, 4, 2),
  inductance: D(1, 2, -2, -2),
  magnetic_field: D(1, 0, -2, -1),
  magnetic_flux: D(1, 2, -2, -1),
  angle: D(), // radian = dimensionless
  solid_angle: D(), // steradian
  angular_velocity: D(0, 0, -1),
  angular_acceleration: D(0, 0, -2),
  momentum: D(1, 1, -1),
  angular_momentum: D(1, 2, -1),
  torque: D(1, 2, -2),
  viscosity: D(1, -1, -1),
  kinematic_viscosity: D(0, 2, -1),
  surface_tension: D(1, 0, -2),
  thermal_conductivity: D(1, 1, -3, 0, -1),
  heat_capacity: D(1, 2, -2, 0, -1),
  entropy: D(1, 2, -2, 0, -1),
  thermal_expansion: D(0, 0, 0, 0, -1),
  electric_field: D(1, 1, -3, -1),
  displacement: D(0, -2, 1, 1),
  permittivity: D(-1, -3, 4, 2),
  permeability: D(1, 1, -2, -2),
  conductance: D(-1, -2, 3, 2),
  resistivity: D(1, 3, -3, -2),
  wave_number: D(0, -1),
} as const;

export function dimsEqual(a: DimensionVector, b: DimensionVector): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5] && a[6] === b[6];
}

export function dimsToString(d: DimensionVector): string {
  const parts: string[] = [];
  if (d[0] !== 0) parts.push(`M^${d[0]}`);
  if (d[1] !== 0) parts.push(`L^${d[1]}`);
  if (d[2] !== 0) parts.push(`T^${d[2]}`);
  if (d[3] !== 0) parts.push(`I^${d[3]}`);
  if (d[4] !== 0) parts.push(`Θ^${d[4]}`);
  if (d[5] !== 0) parts.push(`N^${d[5]}`);
  if (d[6] !== 0) parts.push(`J^${d[6]}`);
  return parts.length ? parts.join('·') : '1';
}

// ─── Unit definitions ───────────────────────────────────────────────────────

export interface UnitDef {
  name: string;
  symbol: string;
  dimension: DimensionVector;
  toSI: number; // multiply by this to get SI base units
  aliases?: string[];
}

/**
 * All known units with SI conversion factors. `dimension` declares the physical
 * quantity so that unit conversion can refuse incompatible pairs.
 */
export const UNITS: Record<string, UnitDef> = {
  // SI base
  m: { name: 'metre', symbol: 'm', dimension: DIM.length, toSI: 1 },
  kg: { name: 'kilogram', symbol: 'kg', dimension: DIM.mass, toSI: 1 },
  s: { name: 'second', symbol: 's', dimension: DIM.time, toSI: 1 },
  A: { name: 'ampere', symbol: 'A', dimension: DIM.current, toSI: 1 },
  K: { name: 'kelvin', symbol: 'K', dimension: DIM.temperature, toSI: 1 },
  mol: { name: 'mole', symbol: 'mol', dimension: DIM.amount, toSI: 1 },
  cd: { name: 'candela', symbol: 'cd', dimension: DIM.luminous, toSI: 1 },
  // Derived SI with special names
  Hz: { name: 'hertz', symbol: 'Hz', dimension: DIM.frequency, toSI: 1 },
  N: { name: 'newton', symbol: 'N', dimension: DIM.force, toSI: 1 },
  Pa: { name: 'pascal', symbol: 'Pa', dimension: DIM.pressure, toSI: 1 },
  J: { name: 'joule', symbol: 'J', dimension: DIM.energy, toSI: 1 },
  W: { name: 'watt', symbol: 'W', dimension: DIM.power, toSI: 1 },
  C: { name: 'coulomb', symbol: 'C', dimension: DIM.charge, toSI: 1 },
  V: { name: 'volt', symbol: 'V', dimension: DIM.voltage, toSI: 1 },
  F: { name: 'farad', symbol: 'F', dimension: DIM.capacitance, toSI: 1 },
  Ohm: { name: 'ohm', symbol: 'Ω', dimension: DIM.resistance, toSI: 1, aliases: ['Ω'] },
  S: { name: 'siemens', symbol: 'S', dimension: DIM.conductance, toSI: 1 },
  Wb: { name: 'weber', symbol: 'Wb', dimension: DIM.magnetic_flux, toSI: 1 },
  T: { name: 'tesla', symbol: 'T', dimension: DIM.magnetic_field, toSI: 1 },
  H: { name: 'henry', symbol: 'H', dimension: DIM.inductance, toSI: 1 },
  // Angle
  rad: { name: 'radian', symbol: 'rad', dimension: DIM.angle, toSI: 1 },
  deg: { name: 'degree', symbol: '°', dimension: DIM.angle, toSI: Math.PI / 180 },
  // Units that need a conversion factor to SI
  g: { name: 'gram', symbol: 'g', dimension: DIM.mass, toSI: 1e-3 },
  km: { name: 'kilometre', symbol: 'km', dimension: DIM.length, toSI: 1e3 },
  cm: { name: 'centimetre', symbol: 'cm', dimension: DIM.length, toSI: 1e-2 },
  mm: { name: 'millimetre', symbol: 'mm', dimension: DIM.length, toSI: 1e-3 },
  um: { name: 'micrometre', symbol: 'µm', dimension: DIM.length, toSI: 1e-6 },
  nm: { name: 'nanometre', symbol: 'nm', dimension: DIM.length, toSI: 1e-9 },
  kmh: { name: 'kilometre per hour', symbol: 'km/h', dimension: DIM.velocity, toSI: 1 / 3.6 },
  mph: { name: 'mile per hour', symbol: 'mph', dimension: DIM.velocity, toSI: 0.44704 },
  knot: { name: 'knot', symbol: 'kn', dimension: DIM.velocity, toSI: 0.514444 },
  eV: { name: 'electronvolt', symbol: 'eV', dimension: DIM.energy, toSI: 1.602176634e-19 },
  meV: { name: 'millielectronvolt', symbol: 'meV', dimension: DIM.energy, toSI: 1.602176634e-22 },
  GeV: { name: 'gigaelectronvolt', symbol: 'GeV', dimension: DIM.energy, toSI: 1.602176634e-10 },
  kJ: { name: 'kilojoule', symbol: 'kJ', dimension: DIM.energy, toSI: 1e3 },
  MJ: { name: 'megajoule', symbol: 'MJ', dimension: DIM.energy, toSI: 1e6 },
  cal: { name: 'calorie', symbol: 'cal', dimension: DIM.energy, toSI: 4.184 },
  kcal: { name: 'kilocalorie', symbol: 'kcal', dimension: DIM.energy, toSI: 4184 },
  kWh: { name: 'kilowatt-hour', symbol: 'kWh', dimension: DIM.energy, toSI: 3.6e6 },
  bar: { name: 'bar', symbol: 'bar', dimension: DIM.pressure, toSI: 1e5 },
  atm: { name: 'atmosphere', symbol: 'atm', dimension: DIM.pressure, toSI: 101325 },
  mmHg: { name: 'millimetre of mercury', symbol: 'mmHg', dimension: DIM.pressure, toSI: 133.322387415 },
  mbar: { name: 'millibar', symbol: 'mbar', dimension: DIM.pressure, toSI: 100 },
  Nm: { name: 'newton-metre', symbol: 'N·m', dimension: DIM.torque, toSI: 1 },
  dyn: { name: 'dyne', symbol: 'dyn', dimension: DIM.force, toSI: 1e-5 },
  erg: { name: 'erg', symbol: 'erg', dimension: DIM.energy, toSI: 1e-7 },
  Poise: { name: 'poise', symbol: 'P', dimension: DIM.viscosity, toSI: 0.1 },
  cP: { name: 'centipoise', symbol: 'cP', dimension: DIM.viscosity, toSI: 1e-3 },
  St: { name: 'stokes', symbol: 'St', dimension: DIM.kinematic_viscosity, toSI: 1e-4 },
  cSt: { name: 'centistokes', symbol: 'cSt', dimension: DIM.kinematic_viscosity, toSI: 1e-6 },
  MHz: { name: 'megahertz', symbol: 'MHz', dimension: DIM.frequency, toSI: 1e6 },
  kHz: { name: 'kilohertz', symbol: 'kHz', dimension: DIM.frequency, toSI: 1e3 },
  GHz: { name: 'gigahertz', symbol: 'GHz', dimension: DIM.frequency, toSI: 1e9 },
  THz: { name: 'terahertz', symbol: 'THz', dimension: DIM.frequency, toSI: 1e12 },
  kV: { name: 'kilovolt', symbol: 'kV', dimension: DIM.voltage, toSI: 1e3 },
  mV: { name: 'millivolt', symbol: 'mV', dimension: DIM.voltage, toSI: 1e-3 },
  mA: { name: 'milliamp', symbol: 'mA', dimension: DIM.current, toSI: 1e-3 },
  uA: { name: 'microamp', symbol: 'µA', dimension: DIM.current, toSI: 1e-6 },
  kOhm: { name: 'kiloohm', symbol: 'kΩ', dimension: DIM.resistance, toSI: 1e3, aliases: ['kΩ'] },
  MOhm: { name: 'megaohm', symbol: 'MΩ', dimension: DIM.resistance, toSI: 1e6, aliases: ['MΩ'] },
  mF: { name: 'millifarad', symbol: 'mF', dimension: DIM.capacitance, toSI: 1e-3 },
  uF: { name: 'microfarad', symbol: 'µF', dimension: DIM.capacitance, toSI: 1e-6 },
  nF: { name: 'nanofarad', symbol: 'nF', dimension: DIM.capacitance, toSI: 1e-9 },
  pF: { name: 'picofarad', symbol: 'pF', dimension: DIM.capacitance, toSI: 1e-12 },
  mH: { name: 'millihenry', symbol: 'mH', dimension: DIM.inductance, toSI: 1e-3 },
  uH: { name: 'microhenry', symbol: 'µH', dimension: DIM.inductance, toSI: 1e-6 },
  mT: { name: 'millitesla', symbol: 'mT', dimension: DIM.magnetic_field, toSI: 1e-3 },
  uT: { name: 'microtesla', symbol: 'µT', dimension: DIM.magnetic_field, toSI: 1e-6 },
  nT: { name: 'nanotesla', symbol: 'nT', dimension: DIM.magnetic_field, toSI: 1e-9 },
  G: { name: 'gauss', symbol: 'G', dimension: DIM.magnetic_field, toSI: 1e-4 },
  min: { name: 'minute', symbol: 'min', dimension: DIM.time, toSI: 60 },
  h: { name: 'hour', symbol: 'h', dimension: DIM.time, toSI: 3600 },
  day: { name: 'day', symbol: 'd', dimension: DIM.time, toSI: 86400 },
  yr: { name: 'year', symbol: 'yr', dimension: DIM.time, toSI: 31557600 },
  AU: { name: 'astronomical unit', symbol: 'AU', dimension: DIM.length, toSI: 1.495978707e11 },
  ly: { name: 'light-year', symbol: 'ly', dimension: DIM.length, toSI: 9.4607304725808e15 },
  pc: { name: 'parsec', symbol: 'pc', dimension: DIM.length, toSI: 3.0856775814913673e16 },
  Js: { name: 'joule-second', symbol: 'J·s', dimension: DIM.angular_momentum, toSI: 1 },
};

// ─── Lookup with aliases ────────────────────────────────────────────────────

const UNIT_LOOKUP = new Map<string, UnitDef>();
for (const u of Object.values(UNITS)) {
  UNIT_LOOKUP.set(u.symbol, u);
  UNIT_LOOKUP.set(u.name, u);
  for (const a of u.aliases ?? []) UNIT_LOOKUP.set(a, u);
}

export function getUnit(unit: string): UnitDef | undefined {
  return UNIT_LOOKUP.get(unit.trim()) ?? UNIT_LOOKUP.get(unit.trim().toLowerCase());
}

/**
 * Convert a value between compatible units. Throws when the units are not
 * dimensionally compatible — the engine must never silently combine them.
 */
export function convert(value: number, from: string, to: string): number {
  const f = getUnit(from);
  const t = getUnit(to);
  if (!f) throw new Error(`Unknown unit: ${from}`);
  if (!t) throw new Error(`Unknown unit: ${to}`);
  if (!dimsEqual(f.dimension, t.dimension)) {
    throw new Error(
      `Incompatible unit conversion ${from} (${dimsToString(f.dimension)}) → ${to} (${dimsToString(t.dimension)})`,
    );
  }
  return (value * f.toSI) / t.toSI;
}

// ─── Dimensional analysis ───────────────────────────────────────────────────

/**
 * Attempt to determine the dimension of a symbol from its declared unit.
 * Unknown compound units fall back to null (not an error).
 */
export function dimensionOfUnit(unit: string): DimensionVector | null {
  const u = getUnit(unit);
  if (u) return u.dimension;
  // Compound units like "kg·m/s²", "J/K", "1/m³"
  try {
    let dims: DimensionVector = D();
    for (const part of unit.split(/[·\s]/).filter(Boolean)) {
      const match = /^(?:([A-Za-zµΩ°][A-Za-zµΩ°]*))([\^]?([0-9]+|-[0-9]+))?$/.exec(part);
      if (!match) return null;
      const factor = getUnit(match[1]);
      if (!factor) return null;
      const pow = match[3] ? parseInt(match[3], 10) : 1;
      dims = dimsAdd(dims, dimsScale(factor.dimension, pow));
    }
    // handle division
    if (unit.includes('/')) {
      const [num, den] = unit.split('/');
      if (den) {
        const dDims = dimensionOfUnit(den);
        if (!dDims) return null;
        dims = dimsSub(dimensionOfUnit(num) ?? D(), dDims);
      }
    }
    return dims;
  } catch {
    return null;
  }
}

function dimsAdd(a: DimensionVector, b: DimensionVector): DimensionVector {
  return D(a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3], a[4] + b[4], a[5] + b[5], a[6] + b[6]);
}
function dimsSub(a: DimensionVector, b: DimensionVector): DimensionVector {
  return D(a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3], a[4] - b[4], a[5] - b[5], a[6] - b[6]);
}
function dimsScale(a: DimensionVector, k: number): DimensionVector {
  return D(a[0] * k, a[1] * k, a[2] * k, a[3] * k, a[4] * k, a[5] * k, a[6] * k);
}

export interface DimensionalIssue {
  symbol: string;
  message: string;
}

/**
 * Verify an equation is self-consistent: every declared symbol has a unit, and
 * the unit of every symbol can be assigned a dimension. (Full symbolic
 * dimensional solving is out of scope; we report what we can determine.)
 */
export function checkEquationDimensions(
  eq: PhysicsEquation,
  options?: { resolve?: (symbol: string) => DimensionVector | null },
): { consistent: boolean; issues: DimensionalIssue[] } {
  const issues: DimensionalIssue[] = [];
  const symbols = new Map<string, EquationSymbolDef>();
  for (const s of eq.symbols) symbols.set(s.symbol, s);

  for (const s of eq.symbols) {
    if (!s.unit) {
      issues.push({ symbol: s.symbol, message: `Symbol ${s.symbol} has no unit.` });
      continue;
    }
    if (s.unit === 'dimensionless' || s.unit === '1') continue;
    const dims = dimensionOfUnit(s.unit);
    if (!dims) {
      issues.push({ symbol: s.symbol, message: `Could not resolve dimension for unit "${s.unit}".` });
    } else if (options?.resolve) {
      const expected = options.resolve(s.symbol);
      if (expected && !dimsEqual(expected, dims)) {
        issues.push({
          symbol: s.symbol,
          message: `Symbol ${s.symbol} unit "${s.unit}" → ${dimsToString(dims)} but context requires ${dimsToString(expected)}.`,
        });
      }
    }
  }
  return { consistent: issues.length === 0, issues };
}

// ─── Dimensionless groups ───────────────────────────────────────────────────

export interface DimensionlessGroup {
  name: string;
  symbol: string;
  definition: string;
  physicalSignificance: string;
  typicalRange?: { min: number; max: number };
  regimes?: Record<string, { min: number; max: number }>;
}

/** Well-known dimensionless groups used across the registry. */
export const DIMENSIONLESS_GROUPS: DimensionlessGroup[] = [
  {
    name: 'Reynolds number',
    symbol: 'Re',
    definition: 'Re = ρuL/μ',
    physicalSignificance: 'Ratio of inertial to viscous forces; laminar/turbulent transition.',
    typicalRange: { min: 1e-6, max: 1e9 },
    regimes: {
      creeping: { min: 0, max: 1 },
      laminar: { min: 1, max: 2300 },
      turbulent: { min: 2300, max: 1e9 },
    },
  },
  {
    name: 'Mach number',
    symbol: 'M',
    definition: 'M = u/a',
    physicalSignificance: 'Ratio of flow speed to local sound speed; compressibility.',
    regimes: {
      subsonic: { min: 0, max: 0.8 },
      transonic: { min: 0.8, max: 1.2 },
      supersonic: { min: 1.2, max: 5 },
      hypersonic: { min: 5, max: 1e3 },
    },
  },
  {
    name: 'Froude number',
    symbol: 'Fr',
    definition: 'Fr = u/√(gL)',
    physicalSignificance: 'Ratio of inertial to gravitational forces; open-channel flow.',
  },
  {
    name: 'Knudsen number',
    symbol: 'Kn',
    definition: 'Kn = λ/L',
    physicalSignificance: 'Ratio of mean free path to scale length; continuum validity.',
    regimes: {
      continuum: { min: 0, max: 0.01 },
      slip: { min: 0.01, max: 0.1 },
      transition: { min: 0.1, max: 10 },
      free_molecular: { min: 10, max: 1e6 },
    },
  },
  {
    name: 'Prandtl number',
    symbol: 'Pr',
    definition: 'Pr = ν/α = μc_p/k',
    physicalSignificance: 'Ratio of momentum to thermal diffusivity.',
    typicalRange: { min: 0.01, max: 1e5 },
  },
  {
    name: 'Nusselt number',
    symbol: 'Nu',
    definition: 'Nu = hL/k',
    physicalSignificance: 'Ratio of convective to conductive heat transfer.',
  },
  {
    name: 'Péclet number',
    symbol: 'Pe',
    definition: 'Pe = uL/α',
    physicalSignificance: 'Ratio of advective to diffusive transport.',
  },
  {
    name: 'Drag coefficient',
    symbol: 'C_D',
    definition: 'C_D = 2F_D/(ρu²A)',
    physicalSignificance: 'Dimensionless force coefficient for drag.',
  },
  {
    name: 'Lift coefficient',
    symbol: 'C_L',
    definition: 'C_L = 2F_L/(ρu²A)',
    physicalSignificance: 'Dimensionless force coefficient for lift.',
  },
  {
    name: 'Quality factor',
    symbol: 'Q',
    definition: 'Q = ω₀/2γ',
    physicalSignificance: 'Energy stored per cycle relative to energy dissipated.',
  },
  {
    name: 'Damping ratio',
    symbol: 'ζ',
    definition: 'ζ = b/(2√(km))',
    physicalSignificance: 'Classifies under/critical/over-damped response.',
    regimes: {
      underdamped: { min: 0, max: 1 },
      critical: { min: 1, max: 1 },
      overdamped: { min: 1, max: 1e6 },
    },
  },
  {
    name: 'Efficiency',
    symbol: 'η',
    definition: 'η = W_out/Q_in',
    physicalSignificance: 'Fraction of input energy converted to useful work.',
    typicalRange: { min: 0, max: 1 },
  },
];

export function findDimensionlessGroup(symbol: string): DimensionlessGroup | undefined {
  return DIMENSIONLESS_GROUPS.find((g) => g.symbol === symbol);
}

// ─── Buckingham Pi theorem ──────────────────────────────────────────────────

/**
 * Buckingham Pi theorem: for n variables described by k independent base
 * dimensions, there are n − k independent dimensionless groups. This is a
 * structural helper — it reports the group count; the engine does not guess
 * the physical content of the groups.
 */
export function buckinghamPi(variableCount: number, baseDimensionRank: number): {
  groupCount: number;
  warning?: string;
} {
  const groupCount = Math.max(0, variableCount - baseDimensionRank);
  return {
    groupCount,
    warning:
      variableCount <= baseDimensionRank
        ? 'No independent dimensionless groups; check whether the variables really are independent.'
        : undefined,
  };
}

// ─── Significant figures ────────────────────────────────────────────────────

export function roundToSigFigs(value: number, sigFigs: number): number {
  if (value === 0) return 0;
  const magnitude = Math.floor(Math.log10(Math.abs(value)));
  const factor = Math.pow(10, sigFigs - 1 - magnitude);
  return Math.round(value * factor) / factor;
}

export function significantFiguresOf(value: number): number {
  if (!isFinite(value)) return 1;
  if (value === 0) return 1;
  const abs = Math.abs(value);
  const decimals = Math.max(0, -Math.floor(Math.log10(abs)));
  return Number(value.toFixed(decimals)) === 0
    ? Math.max(1, -Math.floor(Math.log10(abs)) + 1)
    : Math.max(1, Math.floor(Math.log10(abs)) + 1 - Math.floor(Math.log10(abs)) + Math.floor(Math.log10(abs)) - Math.floor(Math.log10(abs)));
}
