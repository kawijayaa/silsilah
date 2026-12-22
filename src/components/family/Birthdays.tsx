'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { upcomingBirthdays, type Birthday } from '@/lib/birthdays';
import { formatDisplayDate } from '@/lib/dates';
import { namedRelationshipLabel } from '@/lib/i18n';
import { searchPeople } from '@/lib/kinship';
import type { GraphPerson, Summary } from '@/lib/types';
import { usePreferences } from '../Preferences';
import { api, Avatar, Loading } from '../shared';

type Relative = Summary & Pick<GraphPerson, 'seniority' | 'via'> & { relation: string };
type Result = { today: string; people: Relative[]; unknown: number };

/** Everyone's next birthday, starting today: the first row is the next one to remember. */
export default function Birthdays({
  revision,
  selected,
  onSelect,
}: {
  revision: number;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const { t, kin, locale } = usePreferences();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const container = useRef<HTMLElement>(null);

  useEffect(() => {
    let stale = false;
    api<Result>('/api/keluarga?jenis=ulang-tahun')
      .then((next) => {
        if (stale) return;
        setResult(next);
        setError('');
      })
      .catch((e) => {
        if (!stale) setError((e as Error).message);
      });
    return () => {
      stale = true;
    };
  }, [revision, attempt]);

  const birthdays = useMemo(
    () => (result ? upcomingBirthdays(result.people, result.today) : []),
    [result],
  );
  const relationOf = (person: Relative) => {
    if (person.relation === 'Anda') return t('Anda');
    const label = namedRelationshipLabel(person.relation);
    return label ? kin(label, person) : '';
  };
  const typed = query.trim().toLocaleLowerCase('id-ID');
  const named = typed ? new Set(searchPeople(result?.people || [], query).map((p) => p.id)) : null;
  const shown = named
    ? birthdays.filter(
        ({ person }) =>
          named.has(person.id) || relationOf(person).toLocaleLowerCase('id-ID').includes(typed),
      )
    : birthdays;

  const sections = new Map<string, Birthday<Relative>[]>();
  for (const birthday of shown) {
    const id = birthday.days === 0 ? 'hari-ini' : birthday.date.slice(0, 7);
    sections.set(id, [...(sections.get(id) || []), birthday]);
  }
  const titleOf = (id: string) =>
    id === 'hari-ini' ? t('Hari ini') : formatDisplayDate(id, locale);
  const goTo = (id: string) => {
    const section = container.current?.querySelector(`[data-section="${CSS.escape(id)}"]`);
    section?.scrollIntoView({ block: 'start' });
    section?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  };
  const weekday = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'id-ID', {
    weekday: 'short',
    timeZone: 'UTC',
  });
  const soon = (days: number) =>
    days === 1 ? t('Besok') : days > 1 && days <= 7 ? t(`${days} hari lagi`) : '';

  if (error)
    return (
      <div className="page-error" role="alert">
        {error}
        <Button size="text" variant="link" onClick={() => setAttempt((value) => value + 1)}>
          {t('Coba lagi')}
        </Button>
      </div>
    );
  if (!result) return <Loading text="Memuat ulang tahun…" />;
  return (
    <section ref={container} className="birthdays" aria-label={t('Ulang tahun')}>
      {birthdays.length > 0 && (
        <div className="birthday-tools">
          <Input
            type="search"
            value={query}
            aria-label={t('Saring daftar')}
            placeholder={t('Saring: nama atau “sepupu”')}
            onChange={(event) => setQuery(event.target.value)}
          />
          {sections.size > 1 && (
            <NativeSelect
              aria-label={t('Lompat ke bulan')}
              value=""
              onChange={(event) => goTo(event.target.value)}
            >
              <option value="" disabled>
                {t('Lompat ke bulan…')}
              </option>
              {[...sections.keys()].map((id) => (
                <option key={id} value={id}>
                  {titleOf(id)}
                </option>
              ))}
            </NativeSelect>
          )}
        </div>
      )}
      {!shown.length && (
        <p role="status" className="birthday-note">
          {t(
            typed
              ? 'Tidak ada yang cocok. Coba nama lain atau hubungan seperti “paman”.'
              : 'Belum ada ulang tahun yang bisa ditampilkan.',
          )}
        </p>
      )}
      {[...sections].map(([id, people]) => (
        <section key={id} data-section={id} className={id === 'hari-ini' ? 'today' : ''}>
          <h2 tabIndex={-1}>{titleOf(id)}</h2>
          <ul>
            {people.map(({ person, date, age, days }) => (
              <li key={person.id}>
                <Button
                  variant="bare"
                  className={`birthday-row ${person.id === selected ? 'selected' : ''}`}
                  onClick={() => onSelect(person.id)}
                >
                  <time dateTime={date} className="birthday-date">
                    <strong>{Number(date.slice(8))}</strong>
                    <small>{weekday.format(new Date(`${date}T00:00:00Z`))}</small>
                  </time>
                  <Avatar person={person} size="small" />
                  <span className="birthday-person">
                    <strong>{person.name}</strong>
                    <span>{relationOf(person)}</span>
                  </span>
                  <span className="birthday-age">
                    <span>{t(age ? `Berusia ${age} tahun` : 'Lahir hari ini')}</span>
                    {soon(days) && <strong>{soon(days)}</strong>}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!typed && result.unknown > 0 && (
        <p className="birthday-note">
          {t(
            `${result.unknown} anggota tidak tercantum karena tanggal lahir lengkapnya belum tercatat.`,
          )}
        </p>
      )}
    </section>
  );
}
