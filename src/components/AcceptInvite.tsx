'use client';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useEffect, useRef, useState } from 'react';
import { Fingerprint } from 'lucide-react';
import Brand from './Brand';
import { api } from './shared';
import { usePreferences } from './Preferences';
import { addPasskey, passkeyError, screenLockAvailable } from './passkey-client';
type Step =
  | { kind: 'loading' }
  | { kind: 'code' }
  | { kind: 'invalid'; message: string }
  | { kind: 'ready'; name: string }
  | { kind: 'passkey'; destination: string };
/** Signs in one device with an invite link, or with a printed recovery code. */
export default function AcceptInvite({ recovery = false }: { recovery?: boolean }) {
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
    if (!value && recovery) {
      setStep({ kind: 'code' });
      return;
    }
    if (!value) {
      setStep({ kind: 'invalid', message: t('Tautan undangan tidak lengkap.') });
      return;
    }
    send<{ name: string }>('inspect', value)
      .then((result) => setStep({ kind: 'ready', name: result.name }))
      .catch((e) => {
        // A mistyped or badly scanned code can be corrected; a dead link cannot.
        if (recovery) {
          setError((e as Error).message);
          setStep({ kind: 'code' });
        } else setStep({ kind: 'invalid', message: (e as Error).message });
      });
  }, []);
  function send<T>(action: 'inspect' | 'accept', secret: string) {
    return api<T>(recovery ? '/api/pemulihan' : '/api/undangan', {
      method: 'POST',
      body: JSON.stringify({ action, [recovery ? 'code' : 'token']: secret }),
    });
  }
  async function check(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      setStep({ kind: 'ready', name: (await send<{ name: string }>('inspect', token)).name });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function accept() {
    setBusy(true);
    setError('');
    try {
      const result = await send<{ skipIdentity: boolean; household: boolean }>('accept', token);
      const destination = result.skipIdentity ? '/' : '/masuk/siapa';
      if (!result.household && (await screenLockAvailable()))
        setStep({ kind: 'passkey', destination });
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
      setError(passkeyError(e));
      setBusy(false);
    }
  }
  return (
    <main className="identify-page">
      <section className="identify-card invite-card">
        <div className="brand">
          <Brand size={28} />
        </div>
        {step.kind === 'loading' && <p role="status">{t('Memeriksa undangan…')}</p>}
        {step.kind === 'code' && (
          <form className="recovery-form" onSubmit={check}>
            <h1>{t('Masuk dengan kode pemulihan')}</h1>
            <p>{t('Ketik kode 16 karakter dari kertas yang Anda simpan.')}</p>
            <Label className="field">
              <span>{t('Kode pemulihan')}</span>
              <Input
                className="recovery-input"
                required
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={40}
                placeholder="XXXX-XXXX-XXXX-XXXX"
                value={token}
                disabled={busy}
                onChange={(event) => setToken(event.target.value.toUpperCase())}
              />
            </Label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button size="lg" className="w-full" type="submit" aria-busy={busy} disabled={busy}>
              {t('Lanjut')}
            </Button>
            <a className="identify-help" href="/masuk">
              {t('Ke halaman masuk')}
            </a>
          </form>
        )}
        {step.kind === 'invalid' && (
          <>
            <h1>{t('Undangan tidak dapat digunakan')}</h1>
            <p className="error" role="alert">
              {step.message}
            </p>
            <a className={`${buttonVariants({ variant: 'outline' })} w-full`} href="/masuk">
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
            <Button size="lg" className="w-full" aria-busy={busy} disabled={busy} onClick={accept}>
              {t(`Masuk sebagai ${step.name}`)}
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
              size="lg"
              className="w-full"
              aria-busy={busy}
              disabled={busy}
              onClick={() => enablePasskey(step.destination)}
            >
              <Fingerprint size={22} />
              {t('Ya, gunakan sidik jari')}
            </Button>
            <Button
              size="text"
              variant="link"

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
