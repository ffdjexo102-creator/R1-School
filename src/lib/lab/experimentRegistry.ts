// ─── Experiment Registry — the single catalogue of R1_LAB experiments ────────
// Experiments are registered as declarative builders. The UI lists them, the
// context loads them by id, and validation gates every entry point. Adding an
// experiment = registerExperiment({...}) — no new pages, no new physics.

import type { ExperimentDefinition } from './types';
import { parseAndValidateExperiment } from './experimentSchema';

export interface LabExperimentEntry {
  id: string;
  title: string;
  difficulty: number;
  description: string;
  /** Builder for the declarative definition (kept lazy, built on demand). */
  build: () => ExperimentDefinition;
}

const registry = new Map<string, LabExperimentEntry>();

export function registerExperiment(entry: LabExperimentEntry): void {
  if (registry.has(entry.id)) {
    throw new Error(`Experiment "${entry.id}" is already registered.`);
  }
  // register-time sanity gate: the built definition must pass validation
  const built = entry.build();
  const check = parseAndValidateExperiment(built);
  if (!check.ok) {
    throw new Error(`Experiment "${entry.id}" failed validation: ${check.error}`);
  }
  registry.set(entry.id, entry);
}

export function getExperiment(id: string): ExperimentDefinition | null {
  const entry = registry.get(id);
  return entry ? entry.build() : null;
}

export function listExperiments(): LabExperimentEntry[] {
  return Array.from(registry.values()).sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
}