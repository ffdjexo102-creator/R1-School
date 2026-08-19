import { DIMENSION_LABELS, R1_DIMENSIONS } from './dimensions';
import { overallStrength } from './profile';
import { getProfileDef } from './profiles/profiles';
import { STRATEGY_KEYS } from './strategy/strategy-engine';
import { R1_DOMAIN_REGISTRY } from './domains/registry';
import type { R1Diagnostics, R1Dimension, R1Domain, R1Me, R1Placement, R1StrategyItem } from './types';

/**
 * The AI Tutor's subject scope: every R1 science domain (sciences +
 * quantitative categories) plus education & teaching. The learner's placement
 * domain remains the primary track; the other subjects are taught at a level
 * matched to the learner's measured R1 strength and profile.
 */
const TUTOR_SCOPE_DOMAINS = R1_DOMAIN_REGISTRY.filter(
  (d) => d.category === 'sciences' || d.category === 'quantitative' || d.slug === 'education-and-teaching'
).map((d) => d.name);

/**
 * R1 context snippet injected into the AI tutor's system prompt. The LLM
 * receives the deterministic R1 facts verbatim — it teaches, it never decides.
 */
export function buildAiContext(
  domain: R1Domain | null,
  placement: Omit<R1Placement, 'user_id' | 'domain_id' | 'strategy' | 'path'> | null,
  profile: Partial<Record<R1Dimension, number>> | null,
  strategy: R1StrategyItem[],
  diagnostics?: R1Diagnostics | null
): string {
  const lines: string[] = ['R1 LEARNING ENGINE CONTEXT (deterministic):'];
  if (!domain || !placement || !profile) {
    lines.push('- No diagnostic completed yet — teach a general first lesson for a new learner.');
    return lines.join('\n');
  }

  lines.push(
    `- Domain: ${domain.name}. Placement: Stage ${placement.stage_number}, Level ${placement.level_number}, mastery ${placement.mastery_pct}%.`
  );
  lines.push(
    `- SCOPE: The learner's primary track is ${domain.name} — teach it at the stated Stage and Level. You may ALSO tutor any other science or education subject the learner asks about (${TUTOR_SCOPE_DOMAINS.join(
      ', '
    )}). For those other subjects, match the difficulty to the learner's R1 overall strength and profile — never refuse or ignore an academic question because it is outside the primary domain.`
  );
  lines.push(`- R1 overall strength: ${overallStrength(profile)}/100.`);
  const dims = R1_DIMENSIONS.map((d) => profile[d]).filter((v): v is number => v != null);
  if (dims.length > 0) {
    lines.push(
      `- Dimensions: ${R1_DIMENSIONS.map(
        (d) => (profile[d] != null ? `${DIMENSION_LABELS[d]} ${profile[d]}` : null)
      )
        .filter(Boolean)
        .join(', ')}.`
    );
  }
  if (diagnostics?.classification.status === 'classified' && diagnostics.classification.profile) {
    const def = getProfileDef(diagnostics.classification.profile);
    lines.push(
      `- R1 profile: ${def.name} — ${def.description} (match ${Math.round(
        diagnostics.classification.match_score * 100
      )}%).`
    );
    if (diagnostics.classification.ambiguity && diagnostics.classification.candidates.length > 1) {
      const alt = diagnostics.classification.candidates[1];
      if (alt?.name) {
        lines.push(
          `- R1 profile ambiguity: ${alt.name} is a close second (match ${Math.round(
            alt.match_score * 100
          )}%) — keep the instructional approach flexible between them.`
        );
      }
    }
  } else if (diagnostics?.classification.status === 'insufficient_evidence') {
    lines.push(
      '- R1 profile: insufficient evidence — do NOT assign the learner a learning profile.'
    );
  }
  if (diagnostics?.parameters) {
    lines.push(
      `- Strategy parameters: ${STRATEGY_KEYS.map(
        (k) => `${k}=${diagnostics.parameters.values[k].toFixed(2)}`
      ).join(', ')}.`
    );
  }
  if (strategy.length > 0) {
    lines.push(`- Strategy: ${strategy.map((s) => s.label).join('; ')}.`);
  }
  lines.push(
    '- RULE: These R1 facts are authoritative and final. Do not reassess, re-evaluate, or contradict them. Teach the primary domain within this Stage and Level; teach other science and education subjects at the difficulty level appropriate to this learner.'
  );
  return lines.join('\n');
}

/** One-line summary used by dashboard/profile cards. */
export function buildSummary(r1: R1Me | null): string {
  if (!r1 || !r1.domain || !r1.placement) return 'Complete your R1 diagnostic to unlock your placement.';
  return `${r1.domain.name} — Stage ${r1.placement.stage_number} • Level ${r1.placement.level_number} (${r1.placement.mastery_pct}% mastery)`;
}