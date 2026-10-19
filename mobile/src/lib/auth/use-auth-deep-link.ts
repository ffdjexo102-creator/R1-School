/**
 * useAuthDeepLink — consumes an incoming auth deep link exactly once.
 *
 * A password-recovery email points at the app's scheme (`<scheme>://auth-callback`).
 * When the OS opens that URL, this hook pulls the PKCE `code` out of it,
 * exchanges it for a session and sends the user straight to the change-password
 * screen. The Google flow does NOT reach here: `WebBrowser.openAuthSessionAsync`
 * captures its redirect inside the in-app browser, so there is no double
 * exchange.
 */

import { useEffect } from 'react';
import * as Linking from 'expo-linking';

import { getSupabaseClient } from '@/lib/supabase/client';
import { parseAuthCode } from '@/lib/auth/AuthProvider';
import { navigateReplace } from '@/lib/routing/navigation';
import { UPDATE_PASSWORD_ROUTE } from '@/lib/routing/routes';

export function useAuthDeepLink(): void {
  useEffect(() => {
    const supabase = getSupabaseClient();
    let handledCode: string | null = null;

    const handle = async (url: string | null): Promise<void> => {
      const code = parseAuthCode(url);
      if (!code || code === handledCode) return;
      handledCode = code;
      try {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error) navigateReplace(UPDATE_PASSWORD_ROUTE);
      } catch {
        /* an expired or already-used code is not fatal to the app */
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