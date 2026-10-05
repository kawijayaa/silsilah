'use client';
import { usePreferences, PreferenceControls } from './Preferences';
import { useEffect, useState } from 'react';
import { TreePine, ArrowRight, LockKeyhole, Eye, EyeOff, ShieldCheck, Leaf } from 'lucide-react';
import { api } from './shared';
export default function Login({
  demo,
  configured,
  initialAdmin = false,
}: {
  demo: boolean;
  configured: boolean;
  initialAdmin?: boolean;
}) {
  const { t, locale } = usePreferences();

  const [admin, setAdmin] = useState(initialAdmin),
    [username, setUsername] = useState(''),
    [password, setPassword] = useState(''),
    [show, setShow] = useState(false),
    [remember, setRemember] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/auth', {
        method: 'POST',
        body: JSON.stringify({ username, password, remember, role: admin ? 'admin' : 'family' }),
      });
      window.location.href = admin ? '/' : '/masuk/siapa';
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
        <div className="story-copy">
          <h1>{t('Silsilah keluarga')}</h1>
        </div>
        <div className="login-tree" aria-hidden="true">
          <div className="tree-branch horizontal top" />
          <div className="tree-branch vertical one" />
          <div className="tree-branch horizontal bottom" />
          <div className="tree-branch vertical two" />
          {['HW', 'AM', 'RW', 'SW', 'SN', 'AP', 'NA'].map((initials, i) => (
            <div key={initials} className={`decor-person decor-${i}`}>
              <span>{initials}</span>
              <i />
            </div>
          ))}
          <div className="tree-leaf">
            <Leaf size={40} />
          </div>
        </div>
      </section>
      <section className="login-form-side">
        <div className="login-card">
          <a href="/masuk" className="brand login-mobile-brand">
            <TreePine size={28} />
            <span>silsilah.</span>
          </a>
          <PreferenceControls />
          <h1>{t(admin ? 'Masuk admin' : 'Masuk keluarga')}</h1>
          {!configured ? (
            <div className="error">
              {t(
                'Akses belum dikonfigurasi. Pengelola perlu mengisi variabel lingkungan sesuai README.',
              )}
            </div>
          ) : (
            <form method="post" action="/api/auth" onSubmit={submit}>
              <label className="field">
                <span>{admin ? t('Nama pengguna pengelola') : t('Nama pengguna keluarga')}</span>
                <input
                  name="username"
                  disabled={!ready || busy}
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={admin ? t('Nama pengguna pribadi') : t('Nama pengguna keluarga')}
                />
              </label>
              <label className="field">
                <span>{t('Kata sandi')}</span>
                <div className="password-wrap">
                  <input
                    name="password"
                    disabled={!ready || busy}
                    type={show ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('Masukkan kata sandi')}
                  />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={show ? t('Sembunyikan kata sandi') : t('Tampilkan kata sandi')}
                    onClick={() => setShow(!show)}
                  >
                    {show ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />{' '}
                {t('Ingat saya di perangkat pribadi')}
              </label>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              <button className="button primary full" disabled={!ready || busy} type="submit">
                {busy
                  ? t('Sedang masuk…')
                  : admin
                    ? t('Masuk sebagai pengelola')
                    : t('Masuk ke silsilah keluarga')}
                <ArrowRight size={20} />
              </button>
            </form>
          )}
          <p className="login-help">{t('Lupa kata sandi? Hubungi pengelola keluarga.')}</p>
          <div className="login-switch">
            <ShieldCheck size={18} />
            <button
              onClick={() => {
                setAdmin(!admin);
                setError('');
                setPassword('');
                setUsername('');
              }}
            >
              {admin ? t('Kembali ke akses keluarga') : t('Akses khusus pengelola')}{' '}
              <ArrowRight size={15} />
            </button>
          </div>
          {demo && (
            <aside className="demo-note">
              <strong>{t('Data contoh')}</strong>
              <span>
                {t('Keluarga:')}
                <b>keluarga / keluarga123</b>
              </span>
              <span>
                {t('Pengelola:')}
                <b>admin / admin12345</b>
              </span>
              <small>{t('Kata sandi keluarga dapat diganti melalui menu Kelola.')}</small>
            </aside>
          )}
        </div>
      </section>
    </main>
  );
}
