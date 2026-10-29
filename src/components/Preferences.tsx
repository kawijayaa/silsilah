'use client';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import LoadingActivity from './activity';
import ConfirmationDialog from './Confirmation';
import ReauthDialog from './Reauth';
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
  initialLanguageChosen = true,
}: {
  children: React.ReactNode;
  initialLocale: Locale;
  initialTheme: Theme;
  initialLanguageChosen?: boolean;
}) {
  const [locale, setLocale] = useState(initialLocale);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [languageChosen, setLanguageChosen] = useState(initialLanguageChosen);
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
    if (languageChosen)
      document.cookie = `silsilah_locale=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [locale, languageChosen]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', dark);
    document.cookie = `silsilah_theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [theme, dark]);
  return (
    <Context.Provider value={{ locale, theme, dark, setLocale, setTheme }}>
      {mounted && !languageChosen && (
        <Dialog open>
          <DialogContent
            showCloseButton={false}
            aria-describedby={undefined}
            className="modal shadcn-dialog language-dialog"
            onEscapeKeyDown={(event) => event.preventDefault()}
            onInteractOutside={(event) => event.preventDefault()}
          >
            <DialogTitle>Pilih bahasa / Choose language</DialogTitle>
            <div className="language-options">
              <Button
                variant="default"
                className="button primary"
                lang="id"
                onClick={() => {
                  setLocale('id');
                  setLanguageChosen(true);
                }}
              >
                Bahasa Indonesia
              </Button>
              <Button
                variant="outline"
                className="button secondary"
                lang="en"
                onClick={() => {
                  setLocale('en');
                  setLanguageChosen(true);
                }}
              >
                English
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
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
  return { ...context, t };
}
export function PreferenceControls() {
  const { locale, theme, setLocale, setTheme, t } = usePreferences();
  return (
    <div className="preference-controls">
      <Label>
        <span>{t('Bahasa')}</span>
        <NativeSelect
          aria-label={t('Bahasa')}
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
