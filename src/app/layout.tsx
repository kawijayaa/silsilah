import type { Metadata } from 'next';
import './globals.css';
import { cookies } from 'next/headers';
import { PreferencesProvider, type Theme } from '@/components/Preferences';
export const metadata: Metadata = {
  title: 'Silsilah · Cerita keluarga kita',
  description: 'Ruang pribadi untuk mengenal dan merawat cerita keluarga.',
  robots: { index: false, follow: false },
};
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const prefs = await cookies();
  const locale = prefs.get('silsilah_locale')?.value === 'en' ? 'en' : 'id';
  const savedTheme = prefs.get('silsilah_theme')?.value;
  const theme: Theme = savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : 'system';
  return (
    <html lang={locale} data-theme={theme}>
      <body>
        <PreferencesProvider initialLocale={locale} initialTheme={theme}>
          {children}
        </PreferencesProvider>
      </body>
    </html>
  );
}
