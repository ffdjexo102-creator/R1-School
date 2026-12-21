import type { Metadata } from 'next';
import { OfflineR1ptPlayer } from '@/features/presentations/OfflineR1ptPlayer';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildPlayerAppJsonLd } from '@/lib/seo/schema';
import { openGraphFor, twitterFor } from '@/lib/site-config';

const OFFLINE_TITLE = 'Offline Presentation Player — R1 Presentation Studio 4.0';
const OFFLINE_DESCRIPTION =
  'Open and play self-contained .r1pt presentation packages from R1 University (R1 Univercity) offline with SHA-256 integrity and Ed25519 signature checks.';

export const metadata: Metadata = {
  title: OFFLINE_TITLE,
  description: OFFLINE_DESCRIPTION,
  alternates: { canonical: '/presentation/offline' },
  openGraph: openGraphFor(OFFLINE_TITLE, OFFLINE_DESCRIPTION, '/presentation/offline'),
  twitter: twitterFor(OFFLINE_TITLE, OFFLINE_DESCRIPTION),
};

export default function OfflinePresentationPage() {
  return (
    <>
      <JsonLd
        data={buildPlayerAppJsonLd({
          path: '/presentation/offline',
          name: 'R1 Offline Presentation Player',
          description: OFFLINE_DESCRIPTION,
        })}
      />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Offline Player', path: '/presentation/offline' },
        ])}
      />
      <OfflineR1ptPlayer />
    </>
  );
}
