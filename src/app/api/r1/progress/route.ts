import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { apiError } from '@/lib/api-error';
import { isDimension } from '@/lib/r1/dimensions';
import { fetchDomainById, fetchDomainBySlug, r1TablesAvailable } from '@/lib/r1/engine';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { computePolicy } from '@/lib/r1/learning-policy/policy-engine';
import { rateLimit } from '@/lib/rate-limit';
import type { R1Dimension, R1ProfileClassification } from '@/lib/r1/types';

export const runtime = 'nodejs';

const ALLOWED_SOURCES = new Set(['lesson', 'exercise', 'quiz', 'practice']);

// Meta keys the RPC accepts (its whitelist); unexpected keys are dropped so
// a noisy client payload never fails the whole request.
const ALLOWED_META_KEYS = new Set(['fatigue', 'confidence_rating', 'correct', 'hint_requested', 'independent']);

const INSUFFICIENT_CLASSIFICATION: R1ProfileClassification = {
  status: 'insufficient_evidence',
  profile: null,
  name: null,
  match_score: 0,
  confidence: 0,
  measured_dimensions: 0,
  candidates: [],
  ambiguity: false,
};

/**
 * POST /api/r1/progress — continuous adaptation. Each lesson/session reports
 * dimension observations; the engine inserts progress events, updates the
 * learner profile with an exponential moving average, rebuilds the learning
 * strategy from the updated profile, and refreshes the review schedule.
 *
 * All persistence happens inside the SECURITY DEFINER `r1_record_progress_event`
 * RPC, which enforces the source/dimension/meta whitelists and bounds and
 * recomputes every academic value (mastery EMA, learning state, review
 * schedule) from the observed signals — client claims cannot move placement
 * directly (learner placements only change through graded assessments).
 *
 * Body shapes (both accepted):
 *   { domain: "mathematics", source: "quiz",
 *     observations: [{ dimension: "knowledge", value: 80 }, ...] }
 *   { domain_id: "<uuid>", dimension_code: "focus", value: 65, source: "lesson" }
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    if (!(await r1TablesAvailable())) {
      return NextResponse.json(
        { error: 'R1 engine not configured yet. Run migration 20260814000001.' },
        { status: 503 }
      );
    }
    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const limited = await rateLimit({
      request: req,
      namespace: 'r1-progress',
      limit: 60,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    // Continuous adaptation is a normal-application feature: it requires a
    // completed Welcome (there is nothing to adapt until the placement exists).
    const welcome = await resolveWelcomeCompleted(user.id, supabase);
    if (welcome === false) {
      return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const source = String(body.source || 'lesson');
    if (!ALLOWED_SOURCES.has(source)) {
      return NextResponse.json(
        { error: `Unknown progress source '${source}'` },
        { status: 400 }
      );
    }
    const meta: Record<string, unknown> =
      body.meta && typeof body.meta === 'object' && !Array.isArray(body.meta)
        ? Object.fromEntries(
            Object.entries(body.meta as Record<string, unknown>).filter(([k]) =>
              ALLOWED_META_KEYS.has(k)
            )
          )
        : {};
    const skillCode = String(body.skill_code || '').slice(0, 60);

    const rawObservations = Array.isArray(body.observations)
      ? body.observations
      : body.dimension_code
        ? [{ dimension: body.dimension_code, value: body.value }]
        : [];

    if (rawObservations.length === 0) {
      return NextResponse.json({ error: 'Missing observations' }, { status: 400 });
    }
    if (rawObservations.length > 8) {
      return NextResponse.json({ error: 'Too many observations (max 8)' }, { status: 400 });
    }

    type Observation = { dimension: R1Dimension; value: number };
    const observations: Observation[] = rawObservations
      .map((o: unknown): Observation | null => {
        const ob = (o ?? {}) as { dimension?: unknown; value?: unknown };
        const dim = String(ob.dimension ?? '');
        const num = Number(ob.value);
        if (!isDimension(dim) || !Number.isFinite(num)) return null;
        return { dimension: dim, value: Math.min(100, Math.max(0, Math.round(num))) };
      })
      .filter((o: Observation | null): o is Observation => o !== null);

    if (observations.length === 0) {
      return NextResponse.json({ error: 'No valid observations' }, { status: 400 });
    }

    const domain =
      String(body.domain || '').length > 0
        ? await fetchDomainBySlug(String(body.domain))
        : await fetchDomainById(String(body.domain_id || ''));
    if (!domain) return NextResponse.json({ error: 'Domain not found' }, { status: 404 });

    // The spacing preference comes from the deterministic policy (guarded
    // read of the placement's diagnostics; neutral 0.5 when absent). It is
    // only a preference — the RPC clamps it to [0,1].
    let spacingStrength = 0.5;
    try {
      const { data: placementRow } = await supabase
        .from('r1_learner_placements')
        .select('stage_number, level_number, mastery_pct, diagnostics')
        .eq('user_id', user.id)
        .eq('domain_id', domain.id)
        .maybeSingle();
      const classification = (
        (placementRow as { diagnostics?: { classification?: unknown } } | null)?.diagnostics
          ?.classification ?? null
      );
      const policy = computePolicy({
        domainSlug: domain.slug,
        domainCategory: domain.config?.category,
        profile: (classification as Parameters<typeof computePolicy>[0]['profile']) ?? INSUFFICIENT_CLASSIFICATION,
        stage_number: Number((placementRow as { stage_number?: unknown } | null)?.stage_number) || 1,
        level_number: Number((placementRow as { level_number?: unknown } | null)?.level_number) || 1,
        mastery_pct: Number((placementRow as { mastery_pct?: unknown } | null)?.mastery_pct) || 0,
      });
      spacingStrength = policy.params.spacing_strength;
    } catch {
      // Placement diagnostics unavailable — neutral spacing.
    }

    // Single RPC: validates whitelists/bounds, inserts the progress events
    // (with meta + skill_code), merges the profile (EMA 0.3), updates the
    // learning state and the review schedule — returns the merged dimensions.
    const { data: merged, error: eventError } = await supabase.rpc('r1_record_progress_event', {
      p_domain_id: domain.id,
      p_source: source,
      p_skill_code: skillCode || null,
      p_spacing_strength: spacingStrength,
      p_observations: observations,
      p_meta: meta,
    });
    if (eventError) {
      if (eventError.code === 'PGRST202' || eventError.code === 'PGRST205') {
        return NextResponse.json(
          { error: 'Progression engine not applied yet (migration pending).' },
          { status: 503 }
        );
      }
      if (eventError.code === '22023') {
        return NextResponse.json({ error: 'Invalid progress observation' }, { status: 400 });
      }
      return apiError(eventError, 'Failed to record progress');
    }

    return NextResponse.json({
      ok: true,
      dimensions: (merged as Record<string, number> | null) ?? {},
    });
  } catch (err) {
    return apiError(err, 'Failed to record progress');
  }
}
