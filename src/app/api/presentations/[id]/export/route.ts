import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { parsePresentation } from '@/lib/presentations/schema';
import { exportStandaloneHtml } from '@/lib/presentations/export-html';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('presentations')
    .select('title,document')
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!data) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  let doc;
  try {
    doc = parsePresentation(data.document);
  } catch {
    return NextResponse.json({ error: 'Stored document is invalid.' }, { status: 500 });
  }
  // The link secret never leaves the account in an exported file.
  if (doc.sharing && typeof doc.sharing === 'object' && 'token' in doc.sharing) {
    const { token: _dropped, ...rest } = doc.sharing as Record<string, unknown>;
    void _dropped;
    doc.sharing = rest as typeof doc.sharing;
  }
  const html = exportStandaloneHtml(doc, { title: data.title });
  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="${String(data.title || 'presentation').slice(0, 80)}.html"`,
    },
  });
}
