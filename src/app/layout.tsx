import type { Metadata, Viewport } from 'next';
import '@/styles/globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { AppShell } from '@/components/layout/AppShell';

export const metadata: Metadata = {
  title: 'R1 University - Next-Generation Educational Platform',
  description: 'Enterprise educational platform for students, teachers, and administrators powered by Supabase, Firebase, and Nvidia NIM AI.',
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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-h-screen antialiased transition-colors duration-200">
        <ThemeProvider>
          <AuthProvider>
            <AppShell>
              {children}
            </AppShell>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
