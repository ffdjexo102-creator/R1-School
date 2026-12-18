import '@/styles/layers.css';
import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import '@/styles/globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { AppShell } from '@/components/layout/AppShell';
import { AstryxLinkProvider } from '@/components/astryx/AstryxLinkAdapter';
import { CookieJanitor } from '@/components/r1/CookieJanitor';
import { I18nProvider } from '@/lib/i18n/provider';
import { COOKIE_KEY, LOCALE_META, resolveLocale } from '@/lib/i18n/config';
import {
  APP_THEME_IDS,
  DEFAULT_APP_THEME_ID,
  THEME_ID_STORAGE_KEY,
  THEME_MODE_STORAGE_KEY,
} from '@/lib/theme/themes';
import { fontVariables } from './fonts';
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_OG_IMAGE_PATH,
  SITE_TITLE,
  SITE_URL,
} from '@/lib/site-config';

export const metadata: Metadata = {
  // Absolute origin every relative URL in metadata resolves against — sitemap,
  // robots.txt and page canonicals are all derived from the same value, so
  // this cannot drift. See src/lib/site-config.ts.
  metadataBase: new URL(SITE_URL),
  // Plain string: every page either shows this default as-is or carries its
  // own complete title — no `%s`-suffixed template is imposed on children.
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    // Site-level defaults only — intentionally no `url`/`title`/`description`
    // here: a root-level og.url would be inherited by every deep page, and
    // each indexable page restates the full social set itself.
    type: 'website',
    siteName: SITE_NAME,
    images: [{ url: SITE_OG_IMAGE_PATH }],
  },
  twitter: {
    card: 'summary',
  },
  verification: {
    google: '2VTEedzrAfM24UAYrQVdUfTeOm3UgHkt8iAEFnyNUYM',
  },
  icons: {
    icon: '/logo.png',
    apple: '/logo.png',
  },
  manifest: '/manifest.webmanifest',
};

/**
 * Site-wide structured data: one WebSite and one Organization entity with
 * stable @ids, built only from facts this page can verify (name, origin,
 * logo). No ratings, addresses or awards are asserted because none are
 * establishable — schema.org entities stay limited to what is supportable.
 */
function siteJsonLd(): string {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        name: SITE_NAME,
        url: `${SITE_URL}/`,
      },
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: `${SITE_URL}/`,
        logo: { '@type': 'ImageObject', url: `${SITE_URL}${SITE_OG_IMAGE_PATH}` },
        description: SITE_DESCRIPTION,
      },
    ],
  };
  // Raw JSON inside <script> must never terminate the script context early.
  return JSON.stringify(jsonLd).replace(/</g, '\\u003c');
}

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

function themeBootstrapScript(): string {
  const allowed = JSON.stringify(APP_THEME_IDS);
  return `(function(){try{var root=document.documentElement;var mode=localStorage.getItem(${JSON.stringify(THEME_MODE_STORAGE_KEY)});var id=localStorage.getItem(${JSON.stringify(THEME_ID_STORAGE_KEY)});var ids=${allowed};var resolvedId=ids.indexOf(id)!==-1?id:${JSON.stringify(DEFAULT_APP_THEME_ID)};var prefersDark=typeof window.matchMedia==='function'&&window.matchMedia('(prefers-color-scheme: dark)').matches;var isDark=mode==='dark'||(mode!=='light'&&prefersDark);var scheme=isDark?'dark':'light';root.dataset.r1Palette=resolvedId;root.dataset.astryxTheme='r1-'+resolvedId;root.dataset.theme=scheme;root.classList.toggle('dark',isDark);root.style.colorScheme=scheme;}catch(e){}})();`;
}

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
      data-r1-palette={DEFAULT_APP_THEME_ID}
      data-astryx-theme={`r1-${DEFAULT_APP_THEME_ID}`}
      className={fontVariables}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript() }} />
      </head>
      <body className="bg-background font-sans text-foreground min-h-screen antialiased transition-colors duration-200">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: siteJsonLd() }}
        />
        <CookieJanitor />
        <ThemeProvider>
          <I18nProvider initialLocale={locale}>
            <AstryxLinkProvider>
              <AuthProvider>
                <AppShell>
                  {children}
                </AppShell>
              </AuthProvider>
            </AstryxLinkProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}