import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { listMyDeployments } from '@/lib/studio/deployments';

/**
 * R1 Studio — deployment history for the authenticated owner.
 * Admin-only Beta: only admins may read deployment history.
 * Rows are additionally protected by RLS; the user id comes from the
 * session, never from query parameters.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const projectId = req.nextUrl.searchParams.get('projectId') ?? '';
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(projectId)) {
    return NextResponse.json({ error: 'Invalid project id.' }, { status: 400 });
  }

  const deployments = await listMyDeployments(auth.user.id, projectId);
  return NextResponse.json({ deployments });
}
