import type { MetadataRoute } from 'next';

interface FileHandlerEntry {
  action: string;
  accept: Record<string, string[]>;
}

type R1PlayerManifest = MetadataRoute.Manifest & {
  file_handlers?: FileHandlerEntry[];
};

export default function manifest(): R1PlayerManifest {
  return {
    name: 'R1 Presentation Player',
    short_name: 'R1 Player',
    description:
      'Open, verify, and present self-contained .r1pt presentation packages directly in your browser without installing native apps.',
    start_url: '/play',
    scope: '/',
    display: 'standalone',
    background_color: '#0f1412',
    theme_color: '#047857',
    icons: [
      {
        src: '/logo.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
    file_handlers: [
      {
        action: '/play',
        accept: {
          'application/vnd.r1.presentation+zip': ['.r1pt'],
          'application/zip': ['.r1pt'],
        },
      },
    ],
  };
}
