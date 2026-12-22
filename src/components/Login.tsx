'use client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePreferences, PreferenceControls } from './Preferences';
import { useEffect, useState } from 'react';
import { Eye, EyeOff, Fingerprint } from 'lucide-react';
import { safeNextPath, signInPath } from '@/lib/next-path';
import Brand from './Brand';
import LoginIllustration from './LoginIllustration';
import { api } from './shared';
import {
  deviceUsesPasskey,
  passkeyError,
  passkeysSupported,
  signInWithPasskey,
} from './passkey-client';
export default function Login({
  demo,
  configured,
  next,
}: {
  demo: boolean;
  configured: boolean;
  next?: string;
}) {
  const { t } = usePreferences();

  const [username, setUsername] = useState(''),
    [password, setPassword] = useState(''),
    [show, setShow] = useState(false),
    [remember, setRemember] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [ready, setReady] = useState(false),
    [passkeys, setPasskeys] = useState(false),
    [passkeyFirst, setPasskeyFirst] = useState(false),
    [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    setReady(true);
    setPasskeys(passkeysSupported());
    setPasskeyFirst(passkeysSupported() && deviceUsesPasskey());
  }, []);
  const open = (identified: boolean) => {
    const destination = safeNextPath(next) || '/';
    window.location.href = identified ? destination : signInPath(destination, '/masuk/siapa');
  };
  async function passkey() {
    setBusy(true);
    setError('');
    try {
      const result = await signInWithPasskey();
      open(result.skipIdentity);
    } catch (e) {
      setError(passkeyError(e));
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api<{ role: 'admin' | 'family'; skipIdentity?: boolean }>('/api/auth', {
        method: 'POST',
        body: JSON.stringify({ username, password, remember }),
      });
      open(result.role === 'admin' || !!result.skipIdentity);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-story">
        <a href="/masuk" className="brand">
          <Brand size={28} />
        </a>
        <LoginIllustration />
      </section>
      <section className="login-form-side">
        <div className="login-card">
          <a href="/masuk" className="brand login-mobile-brand">
            <Brand size={28} />
          </a>
          <h1>{t('Masuk')}</h1>
          {!configured ? (
            <div className="error">{t('Akses belum disiapkan. Hubungi pengelola keluarga.')}</div>
          ) : (
            <>
              {passkeyFirst && (
                <div className="passkey-login">
                  <Button
                    size="lg"
                    type="button"
                    className="w-full"
                    aria-busy={busy}
                    disabled={!ready || busy}
                    onClick={passkey}
                  >
                    <Fingerprint size={22} />
                    {t('Masuk dengan sidik jari atau wajah')}
                  </Button>
                  {!showPassword && (
                    <Button
                      size="text"
                      variant="link"
                      type="button"

                      onClick={() => setShowPassword(true)}
                    >
                      {t('Masuk dengan kata sandi')}
                    </Button>
                  )}
                </div>
              )}
              {passkeyFirst && !showPassword ? (
                error && (
                  <p role="alert" className="error">
                    {error}
                  </p>
                )
              ) : (
                <form method="post" action="/api/auth" onSubmit={submit}>
                  <Label className="field">
                    <span>
                      {t('Nama pengguna')} <span className="required-mark" aria-hidden="true" />
                    </span>
                    <Input
                      name="username"
                      disabled={!ready || busy}
                      autoComplete="username"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={t('Nama pengguna')}
                    />
                  </Label>
                  <Label className="field">
                    <span>
                      {t('Kata sandi')} <span className="required-mark" aria-hidden="true" />
                    </span>
                    <div className="password-wrap">
                      <Input
                        name="password"
                        disabled={!ready || busy}
                        type={show ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t('Masukkan kata sandi')}
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        type="button"

                        aria-label={show ? t('Sembunyikan kata sandi') : t('Tampilkan kata sandi')}
                        onClick={() => setShow(!show)}
                      >
                        {show ? <EyeOff size={20} /> : <Eye size={20} />}
                      </Button>
                    </div>
                  </Label>
                  <Label className="checkbox">
                    <Checkbox
                      name="remember"
                      checked={remember}
                      disabled={!ready || busy}
                      onCheckedChange={(value) => setRemember(value === true)}
                    />
                    {t('Tetap masuk di perangkat ini')}
                  </Label>
                  {error && (
                    <p role="alert" className="error">
                      {error}
                    </p>
                  )}
                  <Button
                    className="w-full"
                    aria-busy={busy}
                    disabled={!ready || busy}
                    type="submit"
                  >
                    {t(busy ? 'Sedang masuk…' : 'Masuk')}
                  </Button>
                </form>
              )}
            </>
          )}
          {configured && passkeys && !passkeyFirst && (
            <p className="login-help">
              <button type="button" className="link-button" disabled={busy} onClick={passkey}>
                {t('Masuk dengan sidik jari atau wajah')}
              </button>
            </p>
          )}
          <details className="login-trouble">
            <summary>{t('Tidak bisa masuk?')}</summary>
            <ul>
              <li>
                <strong>{t('Minta bantuan keluarga')}</strong>
                {t(
                  'Telepon kerabat yang ditunjuk membantu Anda. Mereka dapat mengirim tautan masuk dari menu Akun saya.',
                )}
              </li>
              <li>
                <strong>{t('Punya kode di kertas?')}</strong>
                <a href="/masuk/pemulihan">{t('Masuk dengan kode pemulihan')}</a>
              </li>
              <li>
                <strong>{t('Tidak punya keduanya?')}</strong>
                {t('Hubungi pengelola keluarga untuk undangan baru.')}
              </li>
            </ul>
          </details>
          {demo && (
            <aside className="demo-note">
              <strong>{t('Data contoh')}</strong>
              <span>
                {t('Keluarga:')} <b>keluarga / keluarga123</b>
              </span>
              <span>
                {t('Pengelola:')} <b>admin / admin12345</b>
              </span>
            </aside>
          )}
        </div>
        <footer className="login-footer">
          <PreferenceControls />
          <small>
            made by{' '}
            <a href="https://muhammadoka.dev" target="_blank" rel="noopener noreferrer">
              muhammadoka.dev
            </a>
          </small>
        </footer>
      </section>
    </main>
  );
}
