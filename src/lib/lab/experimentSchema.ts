// ─── Experiment schema validation (zod) ───────────────────────────────────────
// Single validation pipeline used by: the save/load system, the Experiment
// Builder, and the AI generation endpoint. AI output can NEVER bypass this.
// Resource limits live here so every entry point is bounded the same way.

import { z } from 'zod';
import { OBJECT_REGISTRY } from './objectRegistry';
import type { ExperimentDefinition, LabObjectTypeId } from './types';

const v3 = z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() });

export const objectTypeIdSchema = z.enum(OBJECT_REGISTRY.map((d) => d.id) as [LabObjectTypeId, ...LabObjectTypeId[]]);

export const labObjectSchema = z.object({
  id: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/, 'object ids must be alphanumeric'),
  type: objectTypeIdSchema,
  name: z.string().min(1).max(64),
  position: v3,
  rotation: v3,
  size: v3,
  radius: z.number().min(0).max(5),
  height: z.number().min(0).max(10),
  mass: z.number().min(0).max(2000),
  velocity: v3,
  friction: z.number().min(0).max(2),
  restitution: z.number().min(0).max(1),
  gravityScale: z.number().min(0).max(3),
  fixed: z.boolean(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  spring: z
    .object({
      restLength: z.number().min(0.05).max(5),
      stiffness: z.number().min(0.1).max(1000),
      damping: z.number().min(0).max(50),
    })
    .optional(),
  pivotHeight: z.number().min(0.1).max(20).optional(),
  locked: z.boolean().optional(),
});

export const labForceSchema = z.object({
  id: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  objectId: z.string().min(1),
  label: z.string().min(1).max(48),
  vector: v3,
  enabled: z.boolean(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

export const measurementKindSchema = z.enum([
  'position',
  'velocity',
  'acceleration',
  'force',
  'momentum',
  'energy',
  'time',
  'range',
  'maxHeight',
]);
export const measurementAxisSchema = z.enum(['x', 'y', 'z', 'magnitude']);

export const measurementConfigSchema = z.object({
  id: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  kind: measurementKindSchema,
  objectId: z.string().min(1),
  axis: measurementAxisSchema,
  label: z.string().min(1).max(48),
  unit: z.string().min(1).max(16),
});

export const uiParamSchema = z.object({
  key: z.string().min(1).max(48),
  label: z.string().min(1).max(48),
  type: z.enum(['number', 'boolean', 'enum']).optional(),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  step: z.number().positive().optional(),
  unit: z.string().max(16).optional(),
  value: z
    .union([z.number().finite(), z.boolean()])
    .transform((v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v)),
  options: z
    .array(z.object({ label: z.string().min(1).max(48), value: z.number().finite() }))
    .max(12)
    .optional(),
});

export const graphSeriesSchema = z.object({
  id: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  label: z.string().min(1).max(48),
  unit: z.string().min(1).max(16),
  measurementId: z.string().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const graphConfigSchema = z.object({
  id: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  title: z.string().min(1).max(80),
  xAxis: z.string().max(24).default('Time (s)'),
  yAxis: z.string().max(24),
  series: z.array(graphSeriesSchema).min(1).max(6),
});

export const experimentDefinitionSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/, 'experiment ids must be alphanumeric'),
  title: z.string().min(1).max(120),
  subject: z.literal('Physics'),
  description: z.string().max(600),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  objectives: z.array(z.string().min(1).max(200)).min(0).max(6),
  hypothesis: z.string().max(2000),
  world: z.object({
    gravity: z.number().min(0.5).max(25),
    groundY: z.number().min(-2).max(2),
    bounds: z.number().min(4).max(30),
  }),
  objects: z.array(labObjectSchema).min(1).max(12),
  forces: z.array(labForceSchema).max(6),
  measurements: z.array(measurementConfigSchema).max(10),
  timeLimit: z.number().min(0).max(600),
  uiParams: z.array(uiParamSchema).max(12),
  graphs: z.array(graphConfigSchema).max(6).optional(),
  runtime: z.record(z.string(), z.unknown()).optional(),
});

// ─── Resource limits (must match the schema) ─────────────────────────────────

export const LAB_RESOURCE_LIMITS = {
  maxObjects: 12,
  maxForces: 6,
  maxMeasurements: 10,
  maxForceMagnitude: 2000, // N
  minMass: 0.05,
  maxMass: 2000,
  maxGravity: 25,
  maxTimeLimitSeconds: 600,
} as const;

export function applyResourceLimits(input: ExperimentDefinition): ExperimentDefinition {
  const bounded: ExperimentDefinition = JSON.parse(JSON.stringify(input));
  bounded.objects = bounded.objects.slice(0, LAB_RESOURCE_LIMITS.maxObjects);
  bounded.forces = bounded.forces.slice(0, LAB_RESOURCE_LIMITS.maxForces);
  bounded.measurements = bounded.measurements.slice(0, LAB_RESOURCE_LIMITS.maxMeasurements);
  bounded.timeLimit = Math.min(bounded.timeLimit, LAB_RESOURCE_LIMITS.maxTimeLimitSeconds);
  for (const o of bounded.objects) {
    o.mass = clamp(o.mass, LAB_RESOURCE_LIMITS.minMass, LAB_RESOURCE_LIMITS.maxMass);
  }
  for (const f of bounded.forces) {
    const mag = Math.hypot(f.vector.x, f.vector.y, f.vector.z);
    if (mag > LAB_RESOURCE_LIMITS.maxForceMagnitude && mag > 0) {
      const s = LAB_RESOURCE_LIMITS.maxForceMagnitude / mag;
      f.vector = { x: f.vector.x * s, y: f.vector.y * s, z: f.vector.z * s };
    }
  }
  bounded.world.gravity = clamp(bounded.world.gravity, 0.5, LAB_RESOURCE_LIMITS.maxGravity);
  return bounded;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Safe parse + resource bounding for ANY untrusted input (AI, imports). */
export function parseAndValidateExperiment(input: unknown): { ok: true; data: ExperimentDefinition } | { ok: false; error: string } {
  try {
    const parsed = experimentDefinitionSchema.parse(input);
    return { ok: true, data: parsed };
  } catch (err) {
    if (err instanceof z.ZodError) {
      const first = err.errors[0];
      return { ok: false, error: first ? `${first.path.join('.')}: ${first.message}` : 'Invalid experiment definition.' };
    }
    return { ok: false, error: 'Invalid experiment definition.' };
  }
}

/** Full AI-gate: parse → validate → resource limits (order matters). */
export function sanitizeAiExperiment(input: unknown): { ok: true; data: ExperimentDefinition } | { ok: false; error: string } {
  const base = parseAndValidateExperiment(input);
  if (!base.ok) return base;
  return { ok: true, data: applyResourceLimits(base.data) };
}

/**
 * Strictly rejects payloads that look like code. The lab is fully declarative:
 * there is no schema field that can carry executable content, but defense in
 * depth never hurts — e.g. an AI that smuggles "js:" strings into text fields.
 */
export function containsCodePayload(text: string): boolean {
  if (typeof text !== 'string') return false;
  const lowered = text.toLowerCase();
  const patterns = [
    /js:/,
    /javascript:/,
    /data:text\/html/,
    /<script/i,
    /<\/script/i,
    /onerror=/i,
    /onload=/i,
    /eval\(/,
    /new\s+function/,
    /\.constructor\s*\(/,
    /\brequire\(/i,
    /\bimport\s*\(/i,
    /\bprocess\.env/i,
    /__proto__/,
    /constructor\[/,
  ];
  return patterns.some((p) => p.test(lowered));
}

/** Scan every user/AI-provided string for code payloads. */
export function hasCodePayloadAnywhere(input: unknown): boolean {
  if (input == null) return false;
  if (typeof input === 'string') return containsCodePayload(input);
  if (Array.isArray(input)) return input.some(hasCodePayloadAnywhere);
  if (typeof input === 'object') {
    return Object.values(input).some(hasCodePayloadAnywhere);
  }
  return false;
}

export function emptyDefinition(id: string, title = 'Untitled Experiment'): ExperimentDefinition {
  return {
    schemaVersion: 1,
    id,
    title,
    subject: 'Physics',
    description: '',
    difficulty: 1,
    objectives: [],
    hypothesis: '',
    world: { gravity: 9.81, groundY: 0, bounds: 9 },
    objects: [],
    forces: [],
    measurements: [],
    timeLimit: 0,
    uiParams: [],
  };
}