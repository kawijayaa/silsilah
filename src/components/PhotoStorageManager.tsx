'use client';
import { useEffect, useRef, useState } from 'react';
import { Image, LoaderCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { api, Loading } from './shared';
import { usePreferences } from './Preferences';
type Status = { enabled: boolean; remaining: number };
export default function PhotoStorageManager({ onRefresh }: { onRefresh: () => void }) {
  const { t } = usePreferences();
  const [status, setStatus] = useState<Status>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const stopped = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    stopped.current = false;
    mounted.current = true;
    setError('');
    api<Status>('/api/photos/migrate')
      .then((result) => {
        if (mounted.current) setStatus(result);
      })
      .catch((error) => {
        if (mounted.current) setError(error.message);
      });
    return () => {
      stopped.current = true;
      mounted.current = false;
    };
  }, [retry]);
  async function migrate() {
    stopped.current = false;
    setBusy(true);
    setError('');
    try {
      let remaining = status?.remaining || 0;
      while (remaining && !stopped.current) {
        const result = await api<Status>('/api/photos/migrate', { method: 'POST', body: '{}' });
        // A batch that changes nothing (e.g. concurrent edits) must not spin forever.
        if (result.remaining >= remaining) stopped.current = true;
        remaining = result.remaining;
        if (mounted.current) setStatus({ enabled: true, remaining });
      }
    } catch (error) {
      if (mounted.current) setError((error as Error).message);
    } finally {
      if (mounted.current) {
        setBusy(false);
        onRefresh();
      }
    }
  }
  return (
    <Card className="management-card">
      <h2>
        <Image size={21} aria-hidden="true" />
        {t('Penyimpanan foto')}
      </h2>
      {!status && !error ? (
        <Loading text={t('Memuat data…')} />
      ) : (
        <>
          <p role="status" aria-live="polite">
            {status?.remaining
              ? `${t('Foto lama')}: ${status.remaining}`
              : status && t('Semua foto sudah menggunakan Storage.')}
          </p>
          {!!status?.remaining && (
            <div className="request-actions">
              <Button
                variant="outline"
                disabled={busy || !status.enabled}
                aria-busy={busy}
                onClick={migrate}
              >
                {busy && <LoaderCircle className="animate-spin" size={18} aria-hidden="true" />}
                {t(busy ? 'Memindahkan foto…' : 'Pindahkan foto lama')}
              </Button>
              {busy && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    stopped.current = true;
                  }}
                >
                  {t('Hentikan setelah kelompok ini')}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {t(error)}
          {!status && (
            <Button
              variant="outline"
              className="button secondary"
              onClick={() => setRetry((value) => value + 1)}
            >
              {t('Coba lagi')}
            </Button>
          )}
        </p>
      )}
    </Card>
  );
}
