import { DIMENSION_LABELS, type R1Dimension } from './dimensions';
import { dimensionExtremes, overallStrength } from './profile';
import type { R1StrategyItem } from './types';

/**
 * Rules engine: buckets each dimension (low < 45, mid 45-69, strong ≥ 70) and
 * maps the resulting pattern to concrete strategy items. Pure function —
 * deterministic, no LLM involved.
 */
export function buildStrategy(
  profile: Partial<Record<R1Dimension, number>>
): R1StrategyItem[] {
  const items: R1StrategyItem[] = [];
  const { strongest, weakest } = dimensionExtremes(profile);
  const strength = overallStrength(profile);

  const low: R1Dimension[] = [];
  const mid: R1Dimension[] = [];
  const strong: R1Dimension[] = [];
  for (const [dim, v] of Object.entries(profile) as [R1Dimension, number][]) {
    if (v < 45) low.push(dim);
    else if (v < 70) mid.push(dim);
    else strong.push(dim);
  }

  if (strength >= 70) {
    items.push({
      code: 'fast-track',
      label: 'Fast Track',
      description:
        'Your R1 strength is high — the engine accelerates you: skip familiar material and move to challenge tasks sooner.',
      dimensions: strong,
    });
  } else if (strength < 45) {
    items.push({
      code: 'foundation-first',
      label: 'Foundation First',
      description:
        'Start from the essentials of your placement stage and build confidence before tackling harder items.',
      dimensions: low,
    });
  }

  if (low.includes('confidence')) {
    items.push({
      code: 'confidence-builder',
      label: 'Confidence Builder',
      description:
        'Reinforce what you already know first — short wins build calibrated confidence before new content.',
      dimensions: ['confidence'],
    });
  }
  if (low.includes('accuracy') || low.includes('focus')) {
    items.push({
      code: 'precision-practice',
      label: 'Precision Practice',
      description:
        'Slow down on practice items: check your work and aim for first-try correctness over speed.',
      dimensions: ['accuracy', 'focus'],
    });
  }
  if (low.includes('persistence')) {
    items.push({
      code: 'grit-builder',
      label: 'Grit Builder',
      description:
        'Tackle hard items in short bursts and revisit them — finishing what you start is the goal.',
      dimensions: ['persistence'],
    });
  }
  if (low.includes('reasoning') || low.includes('adaptability')) {
    items.push({
      code: 'reasoning-drills',
      label: 'Reasoning Drills',
      description:
        'Work through multi-step problems with visible working — learn to recover after a wrong attempt.',
      dimensions: ['reasoning', 'adaptability'],
    });
  }
  if (low.includes('memory')) {
    items.push({
      code: 'recall-cycles',
      label: 'Recall Cycles',
      description:
        'Use spaced recall of key facts and formulas instead of re-reading them.',
      dimensions: ['memory'],
    });
  }
  if (low.includes('knowledge')) {
    items.push({
      code: 'knowledge-building',
      label: 'Knowledge Building',
      description:
        'Fill the gaps in the fundamentals of your placement stage before advancing.',
      dimensions: ['knowledge'],
    });
  }
  if (strong.includes('learning_speed') && strength >= 55) {
    items.push({
      code: 'pace-acceleration',
      label: 'Pace Acceleration',
      description:
        'You learn fast — the path adds stretch items to keep you challenged.',
      dimensions: ['learning_speed'],
    });
  }
  if (strong.includes('curiosity')) {
    items.push({
      code: 'exploration-quests',
      label: 'Exploration Quests',
      description:
        'Your curiosity is a strength — chase the "why" questions in each skill.',
      dimensions: ['curiosity'],
    });
  }
  if (strongest && profile[strongest] != null && profile[strongest]! >= 70) {
    items.push({
      code: 'strength-leverage',
      label: `Leverage ${DIMENSION_LABELS[strongest]}`,
      description:
        `Your strongest dimension is ${DIMENSION_LABELS[strongest]}. The path leans on it — use it to power through your weakest skill.`,
      dimensions: [strongest],
    });
  }
  if (weakest && profile[weakest] != null && profile[weakest]! < 45) {
    items.push({
      code: 'weakness-care',
      label: `Care for ${DIMENSION_LABELS[weakest]}`,
      description:
        `Your lowest dimension is ${DIMENSION_LABELS[weakest]}. Each session starts with one small practice for it.`,
      dimensions: [weakest],
    });
  }

  if (items.length === 0) {
    items.push({
      code: 'steady-path',
      label: 'Steady Path',
      description:
        'Balanced profile — follow the recommended sequence at your own pace.',
      dimensions: [],
    });
  }

  return items;
}