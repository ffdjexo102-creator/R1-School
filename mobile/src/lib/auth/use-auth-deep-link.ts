/**
 * useAuthDeepLink — consumes incoming auth deep links once.
 *
 * Password-recovery emails open `r1university://auth-callback?flow=recovery`
 * and land on `/update-password`. Fallback OAuth callbacks delivered by an
 * external browser (when `openAuthSessionAsync` is not holding the redirect)
 * exchange the PKCE code or implicit tokens and navigate home (`/dashboard`).
 * While `WebBrowser.openAuthSessionAsync` is active, this hook ignores events
 * so there is never a double PKCE exchange race.
 */

import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';

import {
  isOAuthInFlight,
  isRecoveryAuthUrl,
  parseAuthCode,
  parseAuthTokens,
} from '@/lib/auth/oauth';
import { getSupabaseClient } from '@/lib/supabase/client';
import { navigateReplace } from '@/lib/routing/navigation';
import { ROUTES, UPDATE_PASSWORD_ROUTE } from '@/lib/routing/routes';

/** True when this document was opened by another window (the OAuth popup). */
function isWebPopup(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && window.opener != null;
}

export function useAuthDeepLink(): void {
  useEffect(() => {
    // The web OAuth popup boots the whole app too. If it exchanged the code
    // here, the window that opened it could never consume it — so only the
    // real window acts on an incoming link.
    if (isWebPopup()) return;

    const supabase = getSupabaseClient();
    let handledKey: string | null = null;

    const handle = async (url: string | null): Promise<void> => {
      if (!url || isOAuthInFlight()) return;
      const destination = isRecoveryAuthUrl(url) ? UPDATE_PASSWORD_ROUTE : ROUTES.home;

      const code = parseAuthCode(url);
      if (code) {
        if (code === handledKey) return;
        handledKey = code;
        try {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (!error) navigateReplace(destination);
        } catch {
          /* an expired or already-used code is not fatal to the app */
        }
        return;
      }

      const tokens = parseAuthTokens(url);
      if (tokens) {
        if (tokens.accessToken === handledKey) return;
        handledKey = tokens.accessToken;
        try {
          const { error } = await supabase.auth.setSession({
            access_token: tokens.accessToken,
            refresh_token: tokens.refreshToken,
          });
          if (!error) navigateReplace(destination);
        } catch {
          /* ignore stale implicit tokens */
        }
      }
    };

    Linking.getInitialURL()
      .then((url) => void handle(url))
      .catch(() => undefined);
    const sub = Linking.addEventListener('url', (event) => {
      void handle(event.url);
    });
    return () => sub.remove();
  }, []);
}
