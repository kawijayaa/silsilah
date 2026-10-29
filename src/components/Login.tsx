'use client';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePreferences, PreferenceControls } from './Preferences';
import { useEffect, useState } from 'react';
import { TreePine, ArrowRight, Eye, EyeOff, Fingerprint } from 'lucide-react';
import { api } from './shared';
import {
  deviceUsesPasskey,
  passkeyCancelled,
  passkeysSupported,
  signInWithPasskey,
} from './passkey-client';
export default function Login({ demo, configured }: { demo: boolean; configured: boolean }) {
  const { t, locale } = usePreferences();

  const [username, setUsername] = useState(''),
    [password, setPassword] = useState(''),
    [show, setShow] = useState(false),
    [remember, setRemember] = useState(false),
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
  async function passkey() {
    setBusy(true);
    setError('');
    try {
      const result = await signInWithPasskey();
      window.location.href = result.skipIdentity ? '/' : '/masuk/siapa';
    } catch (e) {
      if (!passkeyCancelled(e)) setError((e as Error).message);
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
      window.location.href = result.role === 'admin' || result.skipIdentity ? '/' : '/masuk/siapa';
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="login-page login-sidebar-layout">
      <section className="login-story">
        <a href="/masuk" className="brand">
          <span className="brand-symbol">
            <TreePine size={28} />
          </span>
          <span>
            silsilah<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="login-illustration" aria-hidden="true">
          <svg viewBox="0 0 460 280" className="illustration-lines">
            <path
              d="M170 58 H290 M230 58 V108 H105 V144 M230 108 H355 V144 M105 178 V220 H65 M105 220 H185 M355 178 V220 H305 M355 220 H425"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
          </svg>
          {['HW', 'AM', 'RW', 'SW', 'SN', 'AP', 'NA'].map((name, i) => (
            <div key={name} className={`illustration-member illustration-${i}`}>
              <span>{name}</span>
              <i />
            </div>
          ))}
        </div>
      </section>
      <section className="login-form-side">
        <div className="login-card">
          <a href="/masuk" className="brand login-mobile-brand">
            <TreePine size={28} />
            <span>silsilah.</span>
          </a>
          <h1>{t('Masuk')}</h1>
          {!configured ? (
            <div className="error">
              {t(
                'Akses belum dikonfigurasi. Pengelola perlu mengisi variabel lingkungan sesuai README.',
              )}
            </div>
          ) : (
            <>
              {passkeyFirst && (
                <div className="passkey-login">
                  <Button
                    variant="default"
                    type="button"
                    className="button primary full invite-button"
                    aria-busy={busy}
                    disabled={!ready || busy}
                    onClick={passkey}
                  >
                    <Fingerprint size={22} />
                    {t('Masuk dengan sidik jari atau wajah')}
                  </Button>
                  {!showPassword && (
                    <Button
                      variant="ghost"
                      type="button"
                      className="text-button"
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
                        variant="ghost"
                        type="button"
                        className="icon-button"
                        aria-label={show ? t('Sembunyikan kata sandi') : t('Tampilkan kata sandi')}
                        onClick={() => setShow(!show)}
                      >
                        {show ? <EyeOff size={20} /> : <Eye size={20} />}
                      </Button>
                    </div>
                  </Label>
                  <Label className="checkbox">
                    <Checkbox
                      checked={remember}
                      onCheckedChange={(value) => setRemember(value === true)}
                    />{' '}
                    {t('Ingat saya di perangkat pribadi')}
                  </Label>
                  {error && (
                    <p role="alert" className="error">
                      {error}
                    </p>
                  )}
                  <Button
                    variant="default"
                    className="button primary full"
                    aria-busy={busy}
                    disabled={!ready || busy}
                    type="submit"
                  >
                    {t(busy ? 'Sedang masuk…' : 'Masuk')}
                    <ArrowRight size={20} />
                  </Button>
                </form>
              )}
            </>
          )}
          <p className="login-help">
            {t('Lupa kata sandi? Hubungi pengelola keluarga.')}
            {configured && passkeys && !passkeyFirst && (
              <>
                {' · '}
                <button type="button" className="link-button" disabled={busy} onClick={passkey}>
                  {t('Masuk dengan sidik jari atau wajah')}
                </button>
              </>
            )}
          </p>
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
