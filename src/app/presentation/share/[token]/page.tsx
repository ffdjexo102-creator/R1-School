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
import { findSharedPresentation, sharedRole, type SharedRow } from '@/lib/presentations/share-server';
import { migratePresentation } from '@/lib/presentations/schema';
import { getTrustedCloudOrigin, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';
import { publicDocument } from '@/lib/presentations/sharing';
import { ShareLinkError } from '@/features/presentations/ShareLinkError';

export const runtime = 'nodejs';
// The payload depends on the token AND on the live state of the share row, so
// it must never be cached or prerendered.
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ token: string }>;
}

async function resolveSharedDeck(token: string): Promise<SharedRow | null> {
  if (isDesktopCloudProxyActive()) {
    const cloudOrigin = getTrustedCloudOrigin();
    if (cloudOrigin) {
      try {
        const res = await fetch(`${cloudOrigin}/api/shared/${encodeURIComponent(token)}`, {
          headers: { origin: cloudOrigin },
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const data = await res.json();
          const p = data?.presentation;
          if (p && typeof p.id === 'string' && p.document) {
            const document = migratePresentation(p.document);
            return {
              id: p.id,
              title: String(p.title ?? 'Shared presentation'),
              document,
              theme: document.theme,
              version: Number(p.version ?? 1),
              updated_at: String(p.updated_at ?? ''),
              role: data?.role === 'comment' || data?.role === 'edit' ? data.role : 'view',
            };
          }
        } else if (res.status === 404) {
          return null;
        }
      } catch {
        // Fall through cleanly if unreachable
      }
    }
  }
  return findSharedPresentation(token);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params;
  const row = await resolveSharedDeck(token);
  if (!row) return { title: 'Presentation unavailable - R1 University' };
  return {
    title: `${row.title} - R1 University`,
    description: 'A presentation shared with you through R1 University.',
    robots: { index: false, follow: false },
  };
}

export default async function PublicPresentationPage({ params }: PageProps) {
  const { token } = await params;
  const row = await resolveSharedDeck(token);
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
