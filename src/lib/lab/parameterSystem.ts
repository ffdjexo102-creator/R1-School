// ─── Parameter System — generic experiment parameters (number/boolean/enum) ───
// Experiments declare parameters in the definition; the UI renders controls
// from the declaration and the engine applies values through applyUiParam /
// setParameter. This module centralises the small amount of logic shared by
// both sides (normalisation, clamping, type mapping).

import type { LabParamOption, LabParamType, LabParamValue, LabUiParam } from './types';

export function paramTypeOf(p: LabUiParam): LabParamType {
  return p.type ?? 'number';
}

export function isBooleanParam(p: LabUiParam): boolean {
  return paramTypeOf(p) === 'boolean';
}

export function isEnumParam(p: LabUiParam): boolean {
  return paramTypeOf(p) === 'enum';
}

/** Default value of a parameter in its natural JS type. */
export function paramDefault(p: LabUiParam): LabParamValue {
  if (isBooleanParam(p)) return p.value !== 0;
  if (isEnumParam(p)) return p.options?.[Math.round(p.value)]?.value ?? p.value;
  return p.value;
}

/** Validate + clamp a proposed value against the parameter declaration. */
export function validateParamValue(p: LabUiParam, value: LabParamValue): LabParamValue {
  switch (paramTypeOf(p)) {
    case 'boolean':
      return Boolean(value);
    case 'enum': {
      const n = typeof value === 'number' ? Math.round(value) : Number(value);
      if (p.options && n >= 0 && n < p.options.length) return n;
      // fall back to the default index
      return Math.round(clampNum(p.value, 0, (p.options?.length ?? 1) - 1));
    }
    case 'number':
    default: {
      const n = Number(value);
      if (!Number.isFinite(n)) return p.value;
      const lo = p.min ?? -Infinity;
      const hi = p.max ?? Infinity;
      return Math.min(hi, Math.max(lo, n));
    }
  }
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** The option descriptor currently selected for an enum parameter. */
export function selectedOption(p: LabUiParam): LabParamOption | null {
  if (!isEnumParam(p) || !p.options?.length) return null;
  const idx = validateParamValue(p, p.value);
  return p.options[Math.round(idx as number)] ?? p.options[0];
}

export function displayValue(p: LabUiParam, value: LabParamValue): string {
  if (isBooleanParam(p)) return value ? 'On' : 'Off';
  if (isEnumParam(p)) {
    const idx = p.options?.findIndex((o) => o.value === value) ?? -1;
    const opt = idx >= 0 ? p.options![idx] : selectedOption(p);
    return opt?.label ?? String(value);
  }
  const unit = p.unit ? ` ${p.unit}` : '';
  return `${Number(value).toFixed(4).replace(/\.?0+$/, '')}${unit}`;
}