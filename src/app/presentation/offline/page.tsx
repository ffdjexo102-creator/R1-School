import type { Metadata } from 'next';
import { OfflineR1ptPlayer } from '@/features/presentations/OfflineR1ptPlayer';

export const metadata: Metadata = {
  title: 'Offline Presentation Player — R1 Presentation Studio 4.0',
  description:
    'Open and play self-contained .r1pt presentation packages offline with SHA-256 integrity, Ed25519 signature checks, and sandboxed scenes.',
};

export default function OfflinePresentationPage() {
  return <OfflineR1ptPlayer />;
}
