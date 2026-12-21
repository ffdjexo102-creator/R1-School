import type { Metadata } from 'next';
import { OfflineR1ptPlayer } from '@/features/presentations/OfflineR1ptPlayer';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildPlayerAppJsonLd } from '@/lib/seo/schema';
import { openGraphFor, twitterFor } from '@/lib/site-config';

const PLAY_TITLE = 'R1 Presentation Player — Play .r1pt Presentations Online';
const PLAY_DESCRIPTION =
  'Open and play self-contained .r1pt presentations from R1 University (R1 Univercity) in any browser — offline capable, SHA-256 verified, zero install required.';

export const metadata: Metadata = {
  title: PLAY_TITLE,
  description: PLAY_DESCRIPTION,
  alternates: { canonical: '/play' },
  openGraph: openGraphFor(PLAY_TITLE, PLAY_DESCRIPTION, '/play'),
  twitter: twitterFor(PLAY_TITLE, PLAY_DESCRIPTION),
  icons: {
    icon: '/r1pt-file-icon.png',
    apple: '/icons/r1pt-file-icon-192.png',
  },
};

export default function UniversalR1ptPlayPage() {
  return (
    <>
      <JsonLd
        data={buildPlayerAppJsonLd({
          path: '/play',
          name: 'R1 Presentation Player',
          description: PLAY_DESCRIPTION,
        })}
      />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Presentation Player', path: '/play' },
        ])}
      />
      <OfflineR1ptPlayer mode="universal" />
    </>
  );
}
