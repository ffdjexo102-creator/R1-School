import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { I18nManager } from 'react-native';

import { isRTL, translate, type Locale, type MessageKey, type TranslateParams } from './index';

export interface LocaleContextValue {
  locale: Locale;
  rtl: boolean;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, params?: TranslateParams) => string;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'en',
  rtl: false,
  setLocale: () => undefined,
  t: (key) => key,
});

export interface LocaleProviderProps {
  initialLocale?: Locale;
  children: React.ReactNode;
}

export function LocaleProvider({ initialLocale = 'en', children }: LocaleProviderProps) {
  const [locale, setLocale] = useState<Locale>(initialLocale);

  const t = useCallback(
    (key: MessageKey, params?: TranslateParams) => translate(locale, key, params),
    [locale]
  );

  const value = useMemo<LocaleContextValue>(
    () => ({ locale, rtl: isRTL(locale), setLocale, t }),
    [locale, t]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

export function useT(): (key: MessageKey, params?: TranslateParams) => string {
  return useContext(LocaleContext).t;
}

/**
 * Direction for a container: flexbox picks `row-reverse` for RTL so inline
 * order (icons, labels, chevrons) mirrors automatically without per-screen
 * hardcoding.
 */
export function useWritingDirection(): 'row' | 'row-reverse' {
  const { rtl } = useLocale();
  return rtl ? 'row-reverse' : 'row';
}

/** Reflect RTL in `I18nManager` for native text alignment defaults. */
export function applyI18nDirection(locale: Locale): void {
  const shouldBeRtl = isRTL(locale);
  if (I18nManager.isRTL !== shouldBeRtl) {
    I18nManager.allowRTL(shouldBeRtl);
    // React Native only applies a direction change on reload; this flag lets
    // the shell know a restart is pending while layout already mirrors via
    // `useWritingDirection`.
    I18nManager.forceRTL(shouldBeRtl);
  }
}