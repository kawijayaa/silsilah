'use client';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, LoaderCircle } from 'lucide-react';
import { relativeKinds, type RelativeKind, type RelativeResults } from '@/lib/relative-search';
import type { Summary } from '@/lib/types';
import { Button } from './ui/button';
import { Label } from './ui/label';
import { NativeSelect } from './ui/native-select';
import { Skeleton } from './ui/skeleton';
import { api, Avatar } from './shared';
import RelationMemberPicker from './RelationMemberPicker';
import { usePreferences } from './Preferences';

export default function RelativeFinder({
  reference,
  onProfile,
  onTree,
}: {
  reference: Summary;
  onProfile: (id: string) => void;
  onTree: (person: Summary) => void;
}) {
  const { t } = usePreferences();
  const [person, setPerson] = useState(reference),
    [kind, setKind] = useState<RelativeKind>('cousins'),
    [years, setYears] = useState(5),
    [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<RelativeResults | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState('');
  useEffect(() => {
    setPerson(reference);
    setOffset(0);
  }, [reference.id]);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError('');
    setResult(null);
    api<RelativeResults>(
      `/api/family?kind=relatives&ref=${encodeURIComponent(person.id)}&filter=${kind}&years=${years}&offset=${offset}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [person.id, kind, years, offset, retry]);
  return (
    <section className="relative-finder relationship-tool">
      <RelationMemberPicker
        label="Orang acuan"
        person={person}
        placeholder="Cari acuan kerabat…"
        onSelect={(value) => {
          setPerson(value);
          setOffset(0);
        }}
      />
      <div className="relation-filter-fields">
        <Label htmlFor="relative-kind">{t('Cari kerabat')}</Label>
        <NativeSelect
          id="relative-kind"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as RelativeKind);
            setOffset(0);
          }}
        >
          {Object.entries(relativeKinds).map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </NativeSelect>
        {kind === 'cousins' && (
          <p className="muted">{t('Termasuk sepupu jauh dalam generasi yang sama.')}</p>
        )}
        {kind === 'age' && (
          <>
            <Label htmlFor="relative-years">{t('Selisih usia maksimal')}</Label>
            <NativeSelect
              id="relative-years"
              value={years}
              onChange={(e) => {
                setYears(Number(e.target.value));
                setOffset(0);
              }}
            >
              {[1, 3, 5, 10, 15, 20, 30].map((value) => (
                <option key={value} value={value}>
                  {t(`${value} tahun`)}
                </option>
              ))}
            </NativeSelect>
            <p className="muted">
              {t('Anggota hidup saja. Tanggal lahir parsial menghasilkan perkiraan usia.')}
            </p>
          </>
        )}
      </div>
      {busy && (
        <div role="status" aria-label={t('Mencari kerabat…')}>
          <p>
            <LoaderCircle className="animate-spin" size={18} /> {t('Mencari kerabat…')}
          </p>
          {[0, 1, 2].map((id) => (
            <Skeleton key={id} className="h-16 w-full mb-3" />
          ))}
        </div>
      )}
      {error && (
        <div>
          <p className="error" role="alert">
            {error}
          </p>
          <Button
            variant="outline"
            className="button secondary"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('Coba lagi')}
          </Button>
        </div>
      )}
      {result && (
        <>
          <p role="status">{t(`${result.total} anggota ditemukan`)}</p>
          {!result.total && <p>{t('Tidak ada anggota yang cocok.')}</p>}
          <ul className="relative-results">
            {result.people.map(({ person: match, relation, age }) => (
              <li key={match.id}>
                <Button
                  variant="ghost"
                  className="relative-result-profile"
                  onClick={() => onProfile(match.id)}
                  aria-label={t(`Buka profil ${match.name}`)}
                >
                  <Avatar person={match} />
                  <span>
                    <strong>{match.name}</strong>
                    <small>
                      {t(relation)}
                      {age
                        ? ` · ${t(`${age.min === age.max ? age.min : `${age.min}–${age.max}`} tahun`)}`
                        : ''}
                    </small>
                  </span>
                </Button>
                <Button
                  variant="outline"
                  className="button secondary"
                  onClick={() => onTree(match)}
                >
                  {t('Lihat di silsilah')}
                  <ArrowRight size={16} />
                </Button>
              </li>
            ))}
          </ul>
          {result.total > 20 && (
            <div className="relative-pagination">
              <Button
                variant="outline"
                className="button secondary"
                disabled={!offset}
                onClick={() => setOffset((value) => Math.max(0, value - 20))}
              >
                <ArrowLeft size={16} />
                {t('Sebelumnya')}
              </Button>
              <span>
                {offset + 1}–{Math.min(offset + 20, result.total)} / {result.total}
              </span>
              <Button
                variant="outline"
                className="button secondary"
                disabled={offset + 20 >= result.total}
                onClick={() => setOffset((value) => value + 20)}
              >
                {t('Berikutnya')}
                <ArrowRight size={16} />
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
