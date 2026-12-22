'use client';
import { useEffect, useState } from 'react';
import { CaseSensitive } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, Loading } from './shared';
import { usePreferences } from './Preferences';

type Preview = {
  revision: number;
  people: { id: string; before: string[]; after: string[] }[];
};
const label = ([name, ...nicknames]: string[]) =>
  nicknames.length ? `${name} (${nicknames.join(', ')})` : name;

/** Shows names recorded in capitals next to their ordinary spelling, then changes them all. */
export default function NameTidier({
  revision,
  writable,
  onRefresh,
  notify,
}: {
  revision?: number;
  writable: boolean;
  onRefresh: () => void;
  notify: (text: string) => void;
}) {
  const { t } = usePreferences();
  const [preview, setPreview] = useState<Preview | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api<Preview>('/api/nama', { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setPreview(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error).message);
      });
    return () => controller.abort();
  }, [revision, retry]);
  async function apply() {
    setBusy(true);
    setError('');
    try {
      const { changed } = await api<{ changed: number }>('/api/nama', {
        method: 'POST',
        body: JSON.stringify({ revision: preview!.revision }),
      });
      setPreview({ ...preview!, people: [] });
      onRefresh();
      notify(t(`Nama ${changed} anggota dirapikan.`));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  const people = preview?.people;
  return (
    <section className="panel name-tidier">
      <header className="panel-header">
        <h3>
          <CaseSensitive size={18} aria-hidden="true" />
          {t('Rapikan nama')}
        </h3>
      </header>
      {error && (
        <div className="error" role="alert">
          {error}
          <Button variant="outline" onClick={() => setRetry((value) => value + 1)}>
            {t('Muat ulang daftar')}
          </Button>
        </div>
      )}
      {!people ? (
        !error && <Loading text={t('Memeriksa nama…')} />
      ) : !people.length ? (
        <p className="muted">{t('Tidak ada nama yang seluruhnya huruf besar.')}</p>
      ) : (
        <>
          <p className="muted">
            {t(
              'Nama dan panggilan ini seluruhnya huruf besar. Periksa penulisan barunya, lalu ubah sekaligus. Unduh salinan data lebih dulu.',
            )}
          </p>
          <div
            className="table-wrap name-tidier-list"
            tabIndex={0}
            role="region"
            aria-label={t('Daftar nama yang akan diubah')}
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t('Sekarang')}</th>
                  <th scope="col">{t('Menjadi')}</th>
                </tr>
              </thead>
              <tbody>
                {people.map((person) => (
                  <tr key={person.id}>
                    <td data-label={t('Sekarang')}>{label(person.before)}</td>
                    <td data-label={t('Menjadi')}>
                      <strong>{label(person.after)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button disabled={!writable || busy} aria-busy={busy} onClick={apply}>
            {t(`Rapikan nama ${people.length} anggota`)}
          </Button>
          <small className="muted">
            {t('Nama yang kurang tepat dapat diperbaiki lewat profilnya.')}
          </small>
        </>
      )}
    </section>
  );
}
