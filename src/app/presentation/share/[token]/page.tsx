// R1 Presentation Studio: PUBLIC presentation share route ������������������
// /presentation/share/<token>
//
// The whole point of this route: a person with the link opens a deck in a
// browser. No account, no login, no dashboard, no studio - and no redirect to
// a sign-in screen.
//
// What happens on the server, in this order:
//   1. the token is validated (shape + existence),
//   2. the share row is resolved with the SERVICE client and must still be
//      'active' (a revoked or regenerated link resolves to nothing),
//   3. the document is stripped of the secret, its hash, the share row id and
//      the owner identity,
//   4. only then is the deck handed to the viewer.
//
// The viewer itself renders through the same stage and the same playback
// lifecycle as the Studio's Present Mode, so animations, transitions, build
// steps and media behave identically.

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicPresentationViewer } from '@/features/presentations/PublicPresentationViewer';
import { findSharedPresentation, sharedRole } from '@/lib/presentations/share-server';
import { publicDocument } from '@/lib/presentations/sharing';
import { ShareLinkError } from '@/features/presentations/ShareLinkError';

export const runtime = 'nodejs';
// The payload depends on the token AND on the live state of the share row, so
// it must never be cached or prerendered.
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ token: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params;
  const row = await findSharedPresentation(token);
  if (!row) return { title: 'Presentation unavailable - R1 University' };
  return {
    title: `${row.title} - R1 University`,
    description: 'A presentation shared with you through R1 University.',
    robots: { index: false, follow: false },
  };
}

export default async function PublicPresentationPage({ params }: PageProps) {
  const { token } = await params;
  const row = await findSharedPresentation(token);
  if (!row) {
    // Not found / revoked / never existed. The visitor gets a clear state,
    // never a login screen and never a stack trace.
    return <ShareLinkError />;
  }

  const role = sharedRole(row);
  const document = publicDocument(row.document);

  return (
    <PublicPresentationViewer
      doc={document}
      title={row.title}
      role={role}
      presentationId={row.id}
      token={token}
    />
  );
}
