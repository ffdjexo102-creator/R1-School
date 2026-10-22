import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import '@/styles/globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { AppShell } from '@/components/layout/AppShell';
import { CookieJanitor } from '@/components/r1/CookieJanitor';
import { I18nProvider } from '@/lib/i18n/provider';
import { COOKIE_KEY, LOCALE_META, resolveLocale } from '@/lib/i18n/config';
import { fontVariables } from './fonts';

export const metadata: Metadata = {
  title: 'R1 University - Next-Generation Educational Platform',
  description: 'Enterprise educational platform for students, teachers, and administrators powered by Supabase, Firebase, and Gemini AI.',
  verification: {
    google: 'Wsr6AMiVeMBgRdFRVYZFBbdQItvOvyh5Md1qKOMzV2U',
  },
  icons: {
    icon: '/logo.png',
    apple: '/logo.png',
  },
};

/**
 * viewport-fit=cover is required for env(safe-area-inset-*) to work on
 * notched mobile devices; interactive-widget keeps the page resize-aware
 * when the mobile keyboard opens (desktop is unaffected).
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Read the locale on the server so the very first paint already has the
  // right `lang` and `dir`. Without this the page renders left-to-right and
  // then flips, which is visible as a jump when switching to Arabic.
  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(COOKIE_KEY)?.value);
  const meta = LOCALE_META[locale];

  return (
    <html
      lang={meta.htmlLang}
      dir={meta.dir}
      data-locale={locale}
      className={fontVariables}
      suppressHydrationWarning
    >
      <body className="bg-slate-50 font-sans dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-h-screen antialiased transition-colors duration-200">
        <CookieJanitor />
        <ThemeProvider>
          <I18nProvider initialLocale={locale}>
            <AuthProvider>
              <AppShell>
                {children}
              </AppShell>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}