'use client';
import { NativeSelect } from '@/components/ui/native-select';
import { Label } from '@/components/ui/label';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import LoadingActivity from './activity';
import ConfirmationDialog from './Confirmation';
import ReauthDialog from './Reauth';
import { translate, type Locale } from '@/lib/i18n';
import { kinshipTerm, type KinshipDetail } from '@/lib/kinship-terms';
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
    document.title = 'Silsilah';
    document.cookie = `silsilah_locale=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [locale]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', dark);
    document.cookie = `silsilah_theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [theme, dark]);
  return (
    <Context.Provider value={{ locale, theme, dark, setLocale, setTheme }}>
      <LoadingActivity />
      <ConfirmationDialog />
      <ReauthDialog />
      {children}
    </Context.Provider>
  );
}
export function usePreferences() {
  const context = useContext(Context);
  const t = useCallback((text: string) => translate(text, context.locale), [context.locale]);
  /** A relationship label in the reader's language. */
  const kin = useCallback(
    (label: string, detail?: KinshipDetail) => kinshipTerm(label, detail, context.locale),
    [context.locale],
  );
  return { ...context, t, kin };
}
export function PreferenceControls() {
  const { locale, theme, setLocale, setTheme, t } = usePreferences();
  // A choice made before hydration would be lost.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <div className="preference-controls">
      <Label>
        <span>{t('Bahasa')}</span>
        <NativeSelect
          aria-label={t('Bahasa')}
          disabled={!ready}
          value={locale}
          onChange={(e) => setLocale(e.target.value as Locale)}
        >
          <option value="id">Bahasa Indonesia</option>
          <option value="en">English</option>
        </NativeSelect>
      </Label>
      <Label>
        <span>{t('Tampilan')}</span>
        <NativeSelect
          aria-label={t('Tampilan')}
          disabled={!ready}
          value={theme}
          onChange={(e) => setTheme(e.target.value as Theme)}
        >
          <option value="system">{t('Sesuai perangkat')}</option>
          <option value="light">{t('Terang')}</option>
          <option value="dark">{t('Gelap')}</option>
        </NativeSelect>
      </Label>
    </div>
  );
}
