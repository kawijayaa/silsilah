'use client';
import { useEffect, useState } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Fingerprint, X } from 'lucide-react';
import { api } from './shared';
import { usePreferences } from './Preferences';
import { passkeyCancelled, passkeysSupported, signInWithPasskey } from './passkey-client';
let pending: ((confirmed: boolean) => void) | null = null;
const listeners = new Set<() => void>();
/** Ask the user to prove it is them again (passkey or password). Resolves false if cancelled. */
export function confirmIdentity(): Promise<boolean> {
  pending?.(false);
  return new Promise((resolve) => {
    pending = resolve;
    listeners.forEach((listener) => listener());
  });
}
/** Runs a request, confirming identity once if the server asks for a fresh check. */
export async function withFreshIdentity<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if ((error as { code?: string }).code !== 'reauth' || !(await confirmIdentity())) throw error;
    return request();
  }
}
export default function ReauthDialog() {
  const { t } = usePreferences();
  const [open, setOpen] = useState(false),
    [methods, setMethods] = useState<{ passkeys: number; password: boolean } | null>(null),
    [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    const listener = () => {
      setOpen(true);
      setPassword('');
      setError('');
      setMethods(null);
      api<{ passkeys: number; password: boolean }>('/api/passkeys')
        .then(setMethods)
        .catch((e) => setError((e as Error).message));
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  function finish(confirmed: boolean) {
    const resolve = pending;
    pending = null;
    setOpen(false);
    resolve?.(confirmed);
  }
  async function attempt(run: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await run();
      finish(true);
    } catch (e) {
      if (!passkeyCancelled(e)) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!open) return null;
  const canPasskey = !!methods?.passkeys && passkeysSupported();
  return (
    <AlertDialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) finish(false);
      }}
    >
      <AlertDialogContent className="modal shadcn-dialog confirmation-modal">
        <header className="modal-heading">
          <AlertDialogTitle>{t('Pastikan ini Anda')}</AlertDialogTitle>
          <Button
            variant="ghost"
            className="icon-button"
            aria-label={t('Tutup konfirmasi')}
            disabled={busy}
            onClick={() => finish(false)}
          >
            <X size={22} />
          </Button>
        </header>
        <AlertDialogDescription>
          {t('Untuk keamanan, konfirmasi identitas sebelum mengirim perubahan.')}
        </AlertDialogDescription>
        {canPasskey && (
          <Button
            variant="default"
            className="button primary full invite-button"
            disabled={busy}
            aria-busy={busy}
            onClick={() => attempt(() => signInWithPasskey(true))}
          >
            <Fingerprint size={22} />
            {t('Gunakan sidik jari atau wajah')}
          </Button>
        )}
        {methods?.password && (
          <form
            className="reauth-form"
            onSubmit={(event) => {
              event.preventDefault();
              void attempt(() =>
                api('/api/auth/reauth', { method: 'POST', body: JSON.stringify({ password }) }),
              );
            }}
          >
            <Input
              type="password"
              autoComplete="current-password"
              aria-label={t('Kata sandi')}
              placeholder={t('Masukkan kata sandi')}
              required
              value={password}
              disabled={busy}
              onChange={(event) => setPassword(event.target.value)}
            />
            <Button
              variant={canPasskey ? 'outline' : 'default'}
              type="submit"
              className={`button ${canPasskey ? 'secondary' : 'primary'}`}
              disabled={busy || !password}
            >
              {t('Konfirmasi kata sandi')}
            </Button>
          </form>
        )}
        {methods && !canPasskey && !methods.password && (
          <p className="muted">
            {t(
              'Perangkat ini belum memiliki sidik jari. Minta pengelola membuat undangan baru, lalu aktifkan sidik jari saat membukanya.',
            )}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
