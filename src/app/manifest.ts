import type { MetadataRoute } from 'next';

interface FileHandlerIcon {
  src: string;
  sizes: string;
  type: string;
}

interface FileHandlerEntry {
  action: string;
  name?: string;
  accept: Record<string, string[]>;
  icons?: FileHandlerIcon[];
  launch_type?: 'single-client' | 'multiple-clients';
}

type R1PlayerManifest = MetadataRoute.Manifest & {
  file_handlers?: FileHandlerEntry[];
  launch_handler?: {
    client_mode: string | string[];
  };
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
    background_color: '#0a0d0c',
    theme_color: '#059669',
    launch_handler: {
      client_mode: 'focus-existing',
    },
    icons: [
      {
        src: '/icons/r1-app-icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/r1-app-icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],
    file_handlers: [
      {
        action: '/play',
        name: 'R1 Presentation Package',
        launch_type: 'single-client',
        accept: {
          'application/vnd.r1.presentation+zip': ['.r1pt'],
          'application/octet-stream': ['.r1pt'],
        },
        icons: [
          {
            src: '/icons/r1pt-file-icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/r1pt-file-icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
    ],
  };
}
