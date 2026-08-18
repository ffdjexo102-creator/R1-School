import { NextResponse } from 'next/server';
import { probeTutorMetadataSupport } from '@/lib/supabase/tutor-capabilities';

export const runtime = 'nodejs';

/** GET /api/ai-tutor/capabilities — { metadataSupported: boolean }. */
export async function GET() {
  const metadataSupported = await probeTutorMetadataSupport();
  return NextResponse.json({ metadataSupported });
}
