import type { Metadata } from 'next';
import { OfflineR1ptPlayer } from '@/features/presentations/OfflineR1ptPlayer';

export const metadata: Metadata = {
  title: 'R1 Presentation Player — Play .r1pt Presentations in Your Browser',
  description:
    'Open and play self-contained .r1pt presentations directly in any desktop or mobile browser — offline capable, SHA-256 verified, and sandboxed without installing the EXE or APK.',
  icons: {
    icon: '/r1pt-file-icon.png',
    apple: '/icons/r1pt-file-icon-192.png',
  },
};

export default function UniversalR1ptPlayPage() {
  return <OfflineR1ptPlayer mode="universal" />;
}
