import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { R1Api } from '@/lib/api';
import type { MobileConfig } from '@/lib/config';
import { createSessionStore, type SessionStore, type SessionUser } from '@/lib/session';
import { runtimeConfig } from '@/lib/runtime-config';
import { ThemeProvider } from '@/theme/ThemeProvider';
import type { ThemeName } from '@/theme/tokens';
import { LocaleProvider } from '@/i18n/Provider';
import type { Locale } from '@/i18n';

interface ServicesValue {
  api: R1Api;
  session: SessionStore;
  config: MobileConfig;
}

const ServicesContext = createContext<ServicesValue | null>(null);

export interface AuthValue {
  user: SessionUser | null;
  restoring: boolean;
  signedIn: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export interface AppProvidersProps {
  children: React.ReactNode;
  /** Injectable for tests / QA builds; defaults to resolved runtime config. */
  config?: MobileConfig;
  forceTheme?: ThemeName;
  initialLocale?: Locale;
  /** Skip the Supabase restore call (used by component-less unit tests). */
  skipRestore?: boolean;
}

/**
 * Single composition root for the mobile app: configuration → session → API →
 * theme → locale. Screens consume these through the hooks below instead of
 * constructing clients themselves, so there is exactly one API client and one
 * Supabase auth instance in the process.
 */
export function AppProviders({
  children,
  config,
  forceTheme,
  initialLocale,
  skipRestore,
}: AppProvidersProps) {
  const resolved = config ?? runtimeConfig;
  const services = useMemo<ServicesValue>(() => {
    const session = createSessionStore(resolved);
    const api = new R1Api(resolved, session);
    return { api, session, config: resolved };
  }, [resolved]);

  const [user, setUser] = useState<SessionUser | null>(null);
  const [restoring, setRestoring] = useState(!skipRestore);

  useEffect(() => {
    let active = true;
    if (skipRestore) return () => undefined;
    void services.session.restore().then(
      (restored) => {
        if (!active) return;
        setUser(restored);
        setRestoring(false);
      },
      () => {
        if (!active) return;
        setUser(null);
        setRestoring(false);
      }
    );
    return () => {
      active = false;
    };
  }, [services, skipRestore]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const signedInUser = await services.session.signInWithPassword(email, password);
      setUser(signedInUser);
    },
    [services]
  );

  const signOut = useCallback(async () => {
    await services.session.signOut();
    setUser(null);
  }, [services]);

  const auth = useMemo<AuthValue>(
    () => ({ user, restoring, signedIn: Boolean(user), signIn, signOut }),
    [restoring, signIn, signOut, user]
  );

  return (
    <ServicesContext.Provider value={services}>
      <AuthContext.Provider value={auth}>
        <ThemeProvider forceTheme={forceTheme}>
          <LocaleProvider initialLocale={initialLocale}>{children}</LocaleProvider>
        </ThemeProvider>
      </AuthContext.Provider>
    </ServicesContext.Provider>
  );
}

export function useServices(): ServicesValue {
  const value = useContext(ServicesContext);
  if (!value) throw new Error('useServices must be used inside <AppProviders>.');
  return value;
}

export function useApi(): R1Api {
  return useServices().api;
}

export function useSessionStore(): SessionStore {
  return useServices().session;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AppProviders>.');
  return value;
}