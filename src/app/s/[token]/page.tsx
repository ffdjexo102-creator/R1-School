// Legacy short link: /s/<token>
//
// The canonical public route is /presentation/share/<token>. This short form
// stays alive so links that were published before the canonical route existed
// keep working: a valid secret is redirected to the canonical URL, an invalid
// one renders the same "no longer available" page the canonical route shows.
//
// The redirect is a real redirect (not a silent rewrite): the canonical URL is
// the one that gets shared, indexed-by-link and remembered by the browser.

import { redirect } from 'next/navigation';
import { findHostedPresentationByToken } from '@/lib/presentations/hosted-decks';
import { findSharedPresentation } from '@/lib/presentations/share-server';
import { publicSharePath } from '@/lib/presentations/sharing';
import { ShareLinkError } from '@/features/presentations/ShareLinkError';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function LegacySharePage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  if (findHostedPresentationByToken(token)) redirect(publicSharePath(token));
  const row = await findSharedPresentation(token);
  if (!row) return <ShareLinkError />;
  redirect(publicSharePath(token));
}
