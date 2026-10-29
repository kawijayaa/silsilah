'use client';
import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState } from 'react';
import { TreePine, ArrowRight, Fingerprint } from 'lucide-react';
import { api } from './shared';
import { usePreferences } from './Preferences';
import { addPasskey, passkeyCancelled, passkeysSupported } from './passkey-client';
type Step =
  | { kind: 'loading' }
  | { kind: 'invalid'; message: string }
  | { kind: 'ready'; name: string }
  | { kind: 'passkey'; destination: string };
export default function AcceptInvite() {
  const { t } = usePreferences();
  const [token, setToken] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const read = useRef<string | null>(null);
  useEffect(() => {
    // Read once (effects can run twice in development), then keep the link out of history.
    read.current ??= window.location.hash.slice(1);
    const value = read.current;
    window.history.replaceState(null, '', window.location.pathname);
    setToken(value);
    if (!value) {
      setStep({ kind: 'invalid', message: t('Tautan undangan tidak lengkap.') });
      return;
    }
    api<{ name: string }>('/api/invites', {
      method: 'POST',
      body: JSON.stringify({ action: 'inspect', token: value }),
    })
      .then((result) => setStep({ kind: 'ready', name: result.name }))
      .catch((e) => setStep({ kind: 'invalid', message: (e as Error).message }));
  }, []);
  async function accept() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ skipIdentity: boolean }>('/api/invites', {
        method: 'POST',
        body: JSON.stringify({ action: 'accept', token }),
      });
      const destination = result.skipIdentity ? '/' : '/masuk/siapa';
      if (passkeysSupported()) setStep({ kind: 'passkey', destination });
      else window.location.href = destination;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function enablePasskey(destination: string) {
    setBusy(true);
    setError('');
    try {
      await addPasskey();
      window.location.href = destination;
    } catch (e) {
      if (!passkeyCancelled(e)) setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="identify-page">
      <section className="identify-card invite-card">
        <TreePine size={40} />
        {step.kind === 'loading' && <p role="status">{t('Memeriksa undangan…')}</p>}
        {step.kind === 'invalid' && (
          <>
            <h1>{t('Undangan tidak dapat digunakan')}</h1>
            <p className="error" role="alert">
              {step.message}
            </p>
            <a className="button secondary full" href="/masuk">
              {t('Ke halaman masuk')}
            </a>
          </>
        )}
        {step.kind === 'ready' && (
          <>
            <h1>{t('Selamat datang')}</h1>
            <p>{t('Perangkat ini akan tetap masuk sehingga Anda tidak perlu kata sandi.')}</p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button
              variant="default"
              className="button primary full invite-button"
              aria-busy={busy}
              disabled={busy}
              onClick={accept}
            >
              {t(`Masuk sebagai ${step.name}`)}
              <ArrowRight size={22} />
            </Button>
            <p className="identify-help">
              {t('Bukan Anda? Tutup halaman ini dan beri tahu pengelola keluarga.')}
            </p>
          </>
        )}
        {step.kind === 'passkey' && (
          <>
            <h1>{t('Masuk lebih mudah lain kali?')}</h1>
            <p>
              {t(
                'Gunakan sidik jari, wajah, atau kunci layar ponsel ini untuk masuk kembali. Tidak perlu mengingat kata sandi.',
              )}
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button
              variant="default"
              className="button primary full invite-button"
              aria-busy={busy}
              disabled={busy}
              onClick={() => enablePasskey(step.destination)}
            >
              <Fingerprint size={22} />
              {t('Ya, gunakan sidik jari')}
            </Button>
            <Button
              variant="ghost"
              className="text-button"
              disabled={busy}
              onClick={() => (window.location.href = step.destination)}
            >
              {t('Nanti saja')}
            </Button>
          </>
        )}
      </section>
    </main>
  );
}
