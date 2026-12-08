/**
 * useR1ptIntentLink — routes incoming Android `VIEW` intents for `.r1pt` files
 * (`content://` / `file://` URIs or `r1university://offline-presentation?uri=...`)
 * directly into the offline player (`/offline-presentation?uri=...`).
 */

import { useEffect } from 'react';
import * as Linking from 'expo-linking';
import { navigatePush } from '@/lib/routing/navigation';
import { offlinePresentationRoute } from './routes';

function hasR1ptExtension(uri: string): boolean {
  const withoutQueryOrHash = uri.split(/[?#]/)[0] ?? '';
  return /\.r1pt$/i.test(withoutQueryOrHash);
}

/**
 * Extract and validate a local `.r1pt` URI from an incoming Android intent URL.
 * Rejects remote `http(s)://`, `javascript:`, `data:`, auth callbacks, and
 * arbitrary non-`.r1pt` local `file://` paths.
 */
export function extractR1ptIntentUri(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();

  // Never hijack OAuth / password-recovery deep links
  if (lower.includes('auth-callback') || lower.includes('access_token=') || lower.includes('?code=')) {
    return null;
  }

  if (lower.startsWith('content://') && trimmed.length > 'content://'.length) {
    return trimmed;
  }

  if (lower.startsWith('file://') && hasR1ptExtension(trimmed)) {
    return trimmed;
  }

  if (lower.startsWith('r1university://') || lower.startsWith('r1://')) {
    try {
      const parsed = new URL(trimmed);
      const targetHost = (parsed.hostname || '').toLowerCase();
      const targetPath = (parsed.pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();
      const isOfflineRoute =
        targetHost === 'offline-presentation' || targetPath === 'offline-presentation';
      if (!isOfflineRoute) return null;
      const inner = parsed.searchParams.get('uri');
      if (!inner) return null;
      const innerLower = inner.trim().toLowerCase();
      if (innerLower.startsWith('content://') || (innerLower.startsWith('file://') && hasR1ptExtension(inner))) {
        return inner.trim();
      }
      return null;
    } catch {
      return null;
    }
  }

  return null;
}

export function useR1ptIntentLink(): void {
  useEffect(() => {
    let handledUri: string | null = null;

    const handleUrl = (url: string | null | undefined) => {
      const targetUri = extractR1ptIntentUri(url);
      if (!targetUri || targetUri === handledUri) return;
      handledUri = targetUri;
      navigatePush(offlinePresentationRoute(targetUri));
    };

    Linking.getInitialURL()
      .then((url) => handleUrl(url))
      .catch(() => undefined);

    const sub = Linking.addEventListener('url', (event) => {
      handleUrl(event?.url);
    });

    return () => {
      sub.remove();
    };
  }, []);
}
