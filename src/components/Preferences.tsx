'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { translate, type Locale } from '@/lib/i18n';
export type Theme = 'system' | 'light' | 'dark';
const Context = createContext({
  locale: 'id' as Locale,
  theme: 'system' as Theme,
  dark: false,
  setLocale: (_: Locale) => {},
  setTheme: (_: Theme) => {},
});
export function PreferencesProvider({
  children,
  initialLocale,
  initialTheme,
}: {
  children: React.ReactNode;
  initialLocale: Locale;
  initialTheme: Theme;
}) {
  const [locale, setLocale] = useState(initialLocale);
  const [theme, setTheme] = useState(initialTheme);
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title =
      locale === 'id' ? 'Silsilah · Cerita keluarga kita' : 'Silsilah · Our family story';
    document.cookie = `silsilah_locale=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [locale]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.cookie = `silsilah_theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [theme]);
  return (
    <Context.Provider value={{ locale, theme, dark, setLocale, setTheme }}>
      {children}
    </Context.Provider>
  );
}
export function usePreferences() {
  const context = useContext(Context);
  const t = useCallback((text: string) => translate(text, context.locale), [context.locale]);
  return { ...context, t };
}
export function PreferenceControls() {
  const { locale, theme, setLocale, setTheme, t } = usePreferences();
  return (
    <div className="preference-controls">
      <label>
        <span>{t('Bahasa')}</span>
        <select
          aria-label={t('Bahasa')}
          value={locale}
          onChange={(e) => setLocale(e.target.value as Locale)}
        >
          <option value="id">Bahasa Indonesia</option>
          <option value="en">English</option>
        </select>
      </label>
      <label>
        <span>{t('Tampilan')}</span>
        <select
          aria-label={t('Tampilan')}
          value={theme}
          onChange={(e) => setTheme(e.target.value as Theme)}
        >
          <option value="system">{t('Sesuai perangkat')}</option>
          <option value="light">{t('Terang')}</option>
          <option value="dark">{t('Gelap')}</option>
        </select>
      </label>
    </div>
  );
}
