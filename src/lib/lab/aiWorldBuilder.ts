// ─── AI World Builder: pure helpers shared by the API route and the UI ────────
// Everything here is side-effect free so it can be unit tested without a server.
// The pipeline is: user prompt → LLM → extractDefinitionJson → schema validation
// (in the route) → analyzeDefinitionCapabilities → engine load.

import type { ExperimentDefinition } from './types';
import {
  PHYSICS_CAPABILITIES,
  getCapability,
  type PhysicsCapability,
  type PhysicsCapabilityId,
} from './capabilityRegistry';
import { buildWorldEnginePlan, type WorldEnginePlan } from './enginePlan';

export type AiBuildSource = 'ai' | 'seed';

export interface AiWorldCapabilityUsage {
  id: PhysicsCapabilityId;
  name: string;
  status: PhysicsCapability['status'];
  description: string;
}

/** What the server returns to the prompt zone (never raw LLM text). */
export interface AiBuildResult {
  definition: ExperimentDefinition;
  source: AiBuildSource;
  explanation: string;
  /** Capabilities the generated definition actually relies on. */
  capabilities: AiWorldCapabilityUsage[];
  /** Plain-language caveats for partial/planned capabilities. */
  warnings: string[];
  /**
   * Engine plan: the canonical physics capability nodes the LabEngine will
   * execute for this world, the selected solver, and the conservation
   * expectations that hold. Resolved deterministically from the definition —
   * the AI never decides the physics.
   */
  enginePlan: WorldEnginePlan;
}

export const AI_BUILD_MODEL = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
export const AI_BUILD_MAX_PROMPT_CHARS = 1200;
export const AI_BUILD_TIMEOUT_MS = 45000;

// The exact JSON shape the LLM must reply with — embedded in every prompt.
// This mirrors the ExperimentDefinition schema (schema v1).
export const AI_WORLD_SCHEMA_HINT = `{
  "schemaVersion": 1,
  "id": "kebab-case-id",
  "title": "Short title",
  "subject": "Physics",
  "description": "1-2 sentences",
  "difficulty": 1|2|3,
  "objectives": ["3-4 short strings"],
  "hypothesis": "one sentence",
  "world": { "gravity": 9.81, "groundY": 0, "bounds": 6 },
  "objects": [
    {
      "id": "obj_1", "type": "ball|sphere|box|block|cylinder|ramp|platform|wall|weight|spring|pendulum|pulley",
      "name": "Name",
      "position": { "x": 0, "y": 5, "z": 0 },
      "rotation": { "x": 0, "y": 0, "z": 0 },
      "size": { "x": 0.5, "y": 0.5, "z": 0.5 },
      "radius": 0.2, "height": 0,
      "mass": 1, "velocity": { "x": 0, "y": 0, "z": 0 },
      "friction": 0.4, "restitution": 0.3, "gravityScale": 1,
      "fixed": false, "color": "#3b82f6"
    }
  ],
  "forces": [ { "id": "f1", "objectId": "obj_1", "label": "Push", "vector": { "x": 5, "y": 0, "z": 0 }, "enabled": true, "color": "#22c55e" } ],
  "measurements": [ { "id": "m1", "kind": "position|velocity|acceleration|force|momentum|energy|time|range|maxHeight", "objectId": "obj_1", "axis": "x|y|z|magnitude", "label": "Label", "unit": "m" } ],
  "timeLimit": 30,
  "uiParams": [ { "key": "k", "label": "Label", "min": 0, "max": 10, "step": 1, "unit": "N", "value": 5 } ],
  "graphs": [ { "id": "g1", "title": "Title", "xAxis": "Time (s)", "yAxis": "Value", "series": [ { "id": "s1", "label": "Label", "unit": "m", "measurementId": "m1", "color": "#3b82f6" } ] } ]
}`;

/** Human-readable list of what the engine can and cannot do (for the LLM). */
export function capabilitiesContextText(): string {
  const rank: PhysicsCapability['status'][] = ['supported', 'partial', 'planned'];
  const statusRank = (s: PhysicsCapability['status']) => rank.indexOf(s);
  const ordered = [...PHYSICS_CAPABILITIES].sort(
    (a, b) => statusRank(a.status) - statusRank(b.status),
  );
  const lines: string[] = [];
  for (const cap of ordered) {
    lines.push(`- ${cap.id}: ${cap.status} — ${cap.description}`);
    if (cap.examples) {
      lines.push(`  example parameters: ${JSON.stringify(cap.examples)}`);
    }
  }
  return lines.join('\n');
}

/** Full system prompt telling the model exactly what to emit and NOT to emit. */
export function buildAiWorldSystemPrompt(): string {
  return [
    'You are the R1 Physics Lab world generator.',
    'Reply with ONLY a single JSON object (no markdown, no comments) conforming EXACTLY to this schema:',
    AI_WORLD_SCHEMA_HINT,
    '',
    'The target is a braced, runnable physics simulation. Rules:',
    '- "id" must be kebab-case; every object/force/measurement id must be unique alphanumeric.',
    '- Numbers must be concrete SI values (no variables, no placeholders).',
    '- Ball/sphere objects need "radius" > 0; box-like objects need a "size"; cylinders need radius+height.',
    '- Never invent object types outside the allowed list.',
    '- "measurements" must reference existing object ids. Include a "time" measurement when time matters.',
    '- Keep it solvable in under "timeLimit" seconds.',
    '- Never emit executable code, formulas as text, or non-JSON content.',
    '',
    'Capabilities you may use (the lab only simulates what is listed):',
    capabilitiesContextText(),
    '',
    'You MUST stay within the supported capability set. If the request needs a planned',
    'capability, do not fake it — build the closest supported alternative instead.',
  ].join('\n');
}

/**
 * Normalise a raw LLM reply into a parsed JSON value. Tolerates markdown fences
 * and stray prose before/after the object. Returns null when no object is found.
 */
export function extractDefinitionJson(raw: string): unknown | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  let text = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  const first = text.indexOf('{');
  if (first === -1) return null;
  // try the fullest parse first, then fall back to the first balanced {...}
  try {
    return JSON.parse(text.slice(first));
  } catch {
    /* fall through to balanced extraction */
  }
  const parsed = scanBalancedObject(text);
  if (parsed === null) return null;
  try {
    return JSON.parse(parsed);
  } catch {
    return null;
  }
}

/** Extract the first balanced { ... } block of an arbitrary string. */
export function scanBalancedObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

// ─── Capability analysis: map a definition back to the physics it uses ────────

interface CapabilityRule {
  id: PhysicsCapabilityId;
  match: (def: ExperimentDefinition) => boolean;
}

export const CAPABILITY_RULES: CapabilityRule[] = [
  { id: 'gravity', match: (d) => d.world.gravity !== 0 || d.objects.some((o) => o.gravityScale !== 1) },
  { id: 'rigidBodies', match: (d) => d.objects.length > 0 },
  { id: 'collisions', match: (d) => d.objects.length >= 2 },
  { id: 'friction', match: (d) => d.objects.some((o) => o.friction > 0) },
  { id: 'restitution', match: (d) => d.objects.some((o) => o.restitution > 0) },
  { id: 'springs', match: (d) => d.objects.some((o) => o.type === 'spring' && !!o.spring) },
  { id: 'springConstraints', match: (d) => d.objects.some((o) => o.type === 'pulley') },
  { id: 'revoluteJoints', match: (d) => d.objects.some((o) => o.type === 'pendulum' || o.type === 'pulley') },
  { id: 'momentum', match: (d) => d.measurements.some((m) => m.kind === 'momentum') },
  { id: 'energy', match: (d) => d.measurements.some((m) => m.kind === 'energy') },
  { id: 'kineticEnergy', match: (d) => d.measurements.some((m) => m.kind === 'energy') },
  { id: 'potentialEnergy', match: (d) => d.measurements.some((m) => m.kind === 'energy') },
  { id: 'userForces', match: (d) => d.forces.some((f) => f.enabled) },
  { id: 'periodicMotion', match: (d) => d.objects.some((o) => o.type === 'spring' || o.type === 'pendulum') },
  { id: 'centripetalForce', match: (d) => d.objects.some((o) => o.type === 'pendulum' || o.type === 'pulley') },
  { id: 'conservationOfEnergy', match: (d) => d.world.gravity !== 0 && d.objects.length > 0 },
  { id: 'conservationOfMomentum', match: (d) => d.objects.length >= 2 },
  { id: 'impulse', match: (d) => d.objects.some((o) => o.velocity && (Math.hypot(o.velocity.x, o.velocity.y, o.velocity.z) > 0)) },
];

/**
 * Infer the capabilities a definition relies on and surface caveats for
 * anything that is only partially supported or still planned. Keeps the UI
 * truthful: measurements and features only exist if the engine really has them.
 */
export function analyzeDefinitionCapabilities(
  definition: ExperimentDefinition,
): { capabilities: AiWorldCapabilityUsage[]; warnings: string[] } {
  const used: PhysicsCapabilityId[] = [];
  for (const rule of CAPABILITY_RULES) {
    if (rule.match(definition) && !used.includes(rule.id)) used.push(rule.id);
  }
  const capabilities: AiWorldCapabilityUsage[] = used.map((id) => {
    const cap = getCapability(id);
    return { id, name: cap.name, status: cap.status, description: cap.description };
  });
  const warnings = capabilities
    .filter((c) => c.status !== 'supported')
    .map(
      (c) =>
        `"${c.name}" is only ${c.status} in the current engine — the result may be approximate.`,
    );
  return { capabilities, warnings };
}

/** Build a human summary of what was generated (title + description). */
export function summarizeDefinition(def: ExperimentDefinition, source: AiBuildSource): string {
  const lead =
    source === 'ai'
      ? `Built from your prompt (schema v1, ${def.objects.length} object${def.objects.length === 1 ? '' : 's'}).`
      : 'Offline seed fallback — generated without an AI key.';
  const body = (def.description || def.title).replace(/\.\s*$/, '');
  return `${body}. ${lead}`;
}

// ─── Response assembly — the exact object the /lab/builder UI consumes ───────
// This is the shape returned by GET /api/lab/generate: capabilities the world
// relies on, plus the engine plan (canonical physics capability nodes the
// LabEngine will execute, the selected solver, conservation expectations).
// The AI never decides the physics — buildResult resolves it deterministically.

export function buildResult(def: ExperimentDefinition, source: AiBuildSource): AiBuildResult {
  const { capabilities, warnings } = analyzeDefinitionCapabilities(def);
  return {
    definition: def,
    source,
    explanation: summarizeDefinition(def, source),
    capabilities,
    warnings,
    enginePlan: buildWorldEnginePlan(def),
  };
}
