import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { requireWelcomeCompleted } from '@/lib/r1/guard-server';
import { rateLimit } from '@/lib/rate-limit';
import {
  publishRequestSchema,
  buildDeployBundle,
  type PublishRequest,
} from '@/lib/studio/publish/schema';
import {
  deployToFirebaseHosting,
  deriveSiteId,
  isHostingConfigured,
} from '@/lib/studio/publish/firebase-hosting';
import { recordDeployment } from '@/lib/studio/deployments';

/**
 * R1 Studio — publish endpoint.
 *
 * Publishing is ALWAYS explicit and NEVER trusts client metadata:
 *   - the site id is derived server-side from (project name, owner id)
 *   - URLs come from the provider response, not the request
 *   - the bundle is zod-validated + budget-checked before any network call
 *   - deployment metadata is recorded for the authenticated owner only
 *
 * Project source arrives in THIS request only because the user pressed
 * "Publish" — nothing here stores source code at rest.
 */

const RATE_LIMIT_PER_WINDOW = 5;
const RATE_LIMIT_WINDOW_MS = 60_000;

function firebaseProjectId(): string | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as { project_id?: string };
      if (parsed.project_id) return parsed.project_id;
    } catch {
      /* fall through to public config */
    }
  }
  const pub = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  return pub && pub.trim() ? pub.trim() : null;
}

export async function POST(req: NextRequest) {
  let parsed: PublishRequest | null = null;
  let authUserId = '';

  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    // R1 Studio Admin-only Beta
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;
    authUserId = auth.user.id;

    const limited = await rateLimit({
      request: req,
      namespace: 'studio-publish',
      limit: RATE_LIMIT_PER_WINDOW,
      windowMs: RATE_LIMIT_WINDOW_MS,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const welcome = await requireWelcomeCompleted(auth.user.id);
    if (!welcome.ok) return welcome.response;

    // ── Validate ──────────────────────────────────────────────────────────
    const body = await req.json().catch(() => null);
    const schemaResult = publishRequestSchema.safeParse(body);
    if (!schemaResult.success) {
      return NextResponse.json(
        { error: schemaResult.error.issues[0]?.message ?? 'Invalid publish payload.', stage: 'validate' },
        { status: 400 }
      );
    }
    parsed = schemaResult.data;

    const bundleCheck = buildDeployBundle(parsed);
    if (!bundleCheck.ok || !bundleCheck.bundle) {
      return NextResponse.json(
        { error: bundleCheck.error ?? 'Invalid project bundle.', stage: bundleCheck.stage ?? 'validate' },
        { status: 400 }
      );
    }

    // ── Provider configuration ────────────────────────────────────────────
    if (!isHostingConfigured()) {
      return NextResponse.json(
        {
          error:
            'Publishing is not configured on this R1 deployment yet. An administrator must set FIREBASE_SERVICE_ACCOUNT or FIREBASE_HOSTING_ACCESS_TOKEN.',
          stage: 'credentials',
        },
        { status: 501 }
      );
    }
    const fbProject = firebaseProjectId();
    if (!fbProject) {
      return NextResponse.json(
        { error: 'Firebase project id is missing from server configuration.', stage: 'credentials' },
        { status: 501 }
      );
    }

    // ── Deploy ────────────────────────────────────────────────────────────
    // Owner-scoped, stable site id — never client-supplied.
    const siteId = deriveSiteId(parsed.name, `${auth.user.id}:${parsed.projectId}`);

    try {
      const result = await deployToFirebaseHosting({
        firebaseProjectId: fbProject,
        siteId,
        files: bundleCheck.bundle.files,
      });

      await recordDeployment({
        userId: auth.user.id,
        projectId: parsed.projectId,
        projectName: parsed.name,
        site: result.siteId,
        url: result.liveUrl,
        status: 'success',
        fileCount: result.fileCount,
        totalBytes: bundleCheck.bundle.totalBytes,
        error: null,
      });

      return NextResponse.json({
        ok: true,
        url: result.liveUrl,
        site: result.siteId,
        fileCount: result.fileCount,
        totalBytes: bundleCheck.bundle.totalBytes,
      });
    } catch (deployErr) {
      const message =
        deployErr instanceof Error ? deployErr.message : 'Deployment failed for an unknown reason.';
      const stage =
        typeof deployErr === 'object' && deployErr !== null && 'stage' in deployErr
          ? String((deployErr as { stage: unknown }).stage)
          : 'deploy';

      await recordDeployment({
        userId: auth.user.id,
        projectId: parsed.projectId,
        projectName: parsed.name,
        site: siteId,
        url: null,
        status: 'failed',
        fileCount: bundleCheck.bundle.files.length,
        totalBytes: bundleCheck.bundle.totalBytes,
        error: message,
      });

      return NextResponse.json({ error: message, stage }, { status: 502 });
    }
  } catch (err) {
    console.error('[studio-publish] exception:', err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: 'Internal server error during publishing.', stage: 'internal' },
      { status: 500 }
    );
  }
}
