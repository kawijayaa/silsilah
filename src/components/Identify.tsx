'use client';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { safeNextPath } from '@/lib/next-path';
import Brand from './Brand';
import { api, Avatar, PersonPicker } from './shared';
import { usePreferences } from './Preferences';
import type { Summary } from '@/lib/types';
export default function Identify({
  initialPerson,
  next,
}: {
  initialPerson?: Summary;
  next?: string;
}) {
  const { t } = usePreferences();
  const [person, setPerson] = useState<Summary | null>(initialPerson || null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function continueToTree() {
    if (!person) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/sesi', { method: 'PATCH', body: JSON.stringify({ personId: person.id }) });
      window.location.href = safeNextPath(next) || '/';
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="identify-page">
      <section className="identify-card">
        <div className="brand">
          <Brand size={28} />
        </div>
        <h1>{t('Siapa Anda dalam keluarga?')}</h1>
        <p>{t('Pilih profil Anda supaya silsilah dibuka dari sisi Anda.')}</p>
        <PersonPicker scope="identity" onSelect={setPerson} />
        {person && (
          <div className="chosen-person">
            <Avatar person={person} />
            <span>
              <strong>{person.name}</strong>
              <small>
                {[person.nickname, person.dob.slice(0, 4), person.residence]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
          </div>
        )}
        <p className="identify-help">
          {t('Profil belum ada? Hubungi pengelola keluarga untuk menambahkannya.')}
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button
          className="w-full"
          aria-busy={busy}
          disabled={!person || busy}
          onClick={continueToTree}
        >
          {t(busy ? 'Menyimpan…' : 'Buka silsilah keluarga')}
        </Button>
        <Button
          variant="ghost"
          size="text"
          onClick={async () => {
            try {
              await api('/api/sesi', { method: 'DELETE' });
              window.location.href = '/masuk';
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <LogOut size={18} />
          {t('Keluar dari perangkat ini')}
        </Button>
      </section>
    </main>
  );
}
