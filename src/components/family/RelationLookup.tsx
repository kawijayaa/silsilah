'use client';
import { useEffect, useRef, useState } from 'react';
import { Network, X } from 'lucide-react';
import { viewAddress } from '@/lib/addresses';
import { Button } from '@/components/ui/button';
import { namedRelationshipLabel } from '@/lib/i18n';
import { explainPath } from '@/lib/relation-explain';
import { relationPhrase, relationSentences, reverseSentence } from '@/lib/relation-words';
import type { Summary } from '@/lib/types';
import { usePreferences } from '../Preferences';
import { LinkActions } from '../ShareLink';
import { api, Avatar, Loading, PersonPicker } from '../shared';
import { recentPeople, rememberPerson } from './recent-people';
import RelationDrawing from './RelationDrawing';
import type { RelationResult } from './types';

/** Everything opens this address: refresh, Back, and relatives it is shared with. */
export const relationUrl = (reference: string, other: string) =>
  `/?${viewAddress({ relations: true, reference, compared: other })}`;

/** One question, "who do you want to know about?", answered as soon as someone is picked. */
export default function RelationLookup({
  reference,
  other,
  self,
  username,
  revision,
  onOther,
  onReference,
  onProfile,
  onPath,
  onClose,
}: {
  reference: Summary | null;
  other: string;
  /** The member this account belongs to, addressed as "you". */
  self?: Summary;
  username: string;
  revision: number;
  onOther: (id: string) => void;
  onReference: (person: Summary) => void;
  onProfile: (id: string) => void;
  onPath: (result: RelationResult) => void;
  onClose: () => void;
}) {
  const { t } = usePreferences();
  const [result, setResult] = useState<RelationResult | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [changing, setChanging] = useState(false);
  const [recent, setRecent] = useState<Summary[]>([]);
  // Someone who just picked a person is taken to the answer; a page that opened with one is not.
  const picked = useRef(false);
  const answer = useRef<HTMLElement>(null);
  const from = reference?.id;

  useEffect(() => {
    setError('');
    if (!from || !other) return setResult(null);
    // While the family data refreshes, the answer on screen is still the right pair.
    setResult((current) => (current?.a.id === from && current.b.id === other ? current : null));
    const controller = new AbortController();
    api<RelationResult>(
      `/api/keluarga?jenis=hubungan&dari=${encodeURIComponent(from)}&dengan=${encodeURIComponent(other)}`,
      { signal: controller.signal },
    )
      .then((found) => {
        if (controller.signal.aborted) return;
        setResult(found);
        rememberPerson(username, other);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error).message);
      });
    return () => controller.abort();
  }, [from, other, revision, retry]);
  useEffect(() => {
    if (!result || !picked.current) return;
    picked.current = false;
    // Moving the focus also closes the phone's keyboard, which would cover the answer.
    answer.current?.focus({ preventScroll: true });
    answer.current?.scrollIntoView({
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [result]);
  useEffect(() => {
    if (other) return;
    const ids = recentPeople(username).filter((id) => id !== from);
    if (!ids.length) return setRecent([]);
    const controller = new AbortController();
    api<{ people: Summary[] }>(
      `/api/keluarga?jenis=anggota&${ids.map((id) => `id=${encodeURIComponent(id)}`).join('&')}`,
      { signal: controller.signal, silent: true },
    )
      .then(({ people }) => {
        if (!controller.signal.aborted) setRecent(people.slice(0, 5));
      })
      .catch(() => {}); // Only a shortcut; searching still works.
    return () => controller.abort();
  }, [from, other]);

  const pick = (person: Summary) => {
    picked.current = true;
    onOther(person.id);
  };
  const changeReference = (person: Summary) => {
    setChanging(false);
    onReference(person);
  };
  return (
    <aside className="workspace-panel" aria-label={t('Cari hubungan')}>
      <header className="tool-panel-heading">
        <p>
          {t('Dilihat dari')}{' '}
          <strong>
            {reference?.name || '—'}
            {reference && reference.id === self?.id && ` (${t('Anda')})`}
          </strong>
        </p>
        <Button
          size="text"
          variant="link"
          aria-expanded={changing}
          aria-label={t(changing ? 'Batal mengganti' : 'Ganti dilihat dari siapa')}
          onClick={() => setChanging(!changing)}
        >
          {t(changing ? 'Batal' : 'Ganti')}
        </Button>
        <Button size="icon" variant="ghost" aria-label={t('Tutup panel')} onClick={onClose}>
          <X size={22} />
        </Button>
      </header>
      <section className="relationship-tool">
        {changing && (
          <div className="relation-from-change">
            {self && reference?.id !== self.id && (
              <Button variant="outline" onClick={() => changeReference(self)}>
                {t('Lihat dari saya')}
              </Button>
            )}
            <PersonPicker autoFocus placeholder="Lihat dari siapa?" onSelect={changeReference} />
          </div>
        )}
        <div className="relation-question">
          <h2>{t('Siapa yang ingin Anda ketahui?')}</h2>
          <PersonPicker placeholder="Cari anggota keluarga…" onSelect={pick} />
        </div>
        {!other && recent.length > 0 && (
          <div className="relation-recent">
            <h3>{t('Baru dilihat')}</h3>
            <ul>
              {recent.map((person) => (
                <li key={person.id}>
                  <Button variant="bare" className="search-result" onClick={() => pick(person)}>
                    <Avatar person={person} size="small" />
                    <span>
                      <strong>{person.name}</strong>
                      {person.nickname && <small>{person.nickname}</small>}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {error ? (
          <div className="error" role="alert">
            {error}
            <Button size="text" variant="link" onClick={() => setRetry((value) => value + 1)}>
              {t('Coba lagi')}
            </Button>
          </div>
        ) : other && !result ? (
          <Loading text={t('Menelusuri hubungan…')} />
        ) : null}
        {result && !error && (
          <article
            ref={answer}
            tabIndex={-1}
            className="relation-result"
            aria-labelledby="relation-answer"
          >
            <Answer
              key={`${result.a.id}/${result.b.id}`}
              result={result}
              self={self?.id}
              onProfile={onProfile}
              onPath={onPath}
            />
          </article>
        )}
      </section>
    </aside>
  );
}

function Answer({
  result,
  self,
  onProfile,
  onPath,
}: {
  result: RelationResult;
  self?: string;
  onProfile: (id: string) => void;
  onPath: (result: RelationResult) => void;
}) {
  const { t, kin, locale } = usePreferences();
  const { a, b } = result;
  if (a.id === b.id)
    return <h2 id="relation-answer">{t('Ini orang yang sama. Pilih orang lain.')}</h2>;
  if (!result.path.length)
    return (
      <>
        <h2 id="relation-answer">{t('Belum ditemukan hubungan')}</h2>
        <p>
          <strong>{b.name}</strong> · <strong>{a.name}</strong>
        </p>
        <p className="muted">
          {t('Hubungan mungkin belum dicatat. Pengelola dapat melengkapinya.')}
        </p>
      </>
    );
  const named = namedRelationshipLabel(result.label);
  const sentence = relationSentences(result.hops, a, self, locale).join(' ');
  const reverse = reverseSentence(result, a, b, self, locale);
  // Siblings have the same parents by definition.
  const shared = result.path.length > 3 ? result.meet : [];
  const link = window.location.origin + relationUrl(a.id, b.id);
  return (
    <>
      <div className="relation-person">
        <Avatar person={b} />
        <strong>{b.name}</strong>
      </div>
      {named ? (
        <>
          <h2 id="relation-answer">{kin(named, { ...result, gender: b.gender })}</h2>
          <p>
            {sentence} {reverse}
          </p>
        </>
      ) : result.hops.length > 2 ? (
        // Several sentences are too much for a heading.
        <>
          <h2 id="relation-answer">{t('Kerabat jauh')}</h2>
          <p>{sentence}</p>
        </>
      ) : (
        <h2 id="relation-answer" className="relation-sentence">
          {sentence}
        </h2>
      )}
      {shared.length > 0 && (
        <p>
          {t('Leluhur bersama')}:{' '}
          {shared.map((person, i) => (
            <span key={person.to}>
              {i > 0 && ` ${t('dan')} `}
              <strong>{person.name}</strong> ({relationPhrase(person, locale)})
            </span>
          ))}
        </p>
      )}
      {result.incomplete && (
        <small className="muted">{t('Data belum lengkap; mungkin ada jalur hubungan lain.')}</small>
      )}
      <RelationDrawing result={result} self={self} onProfile={onProfile} />
      {result.path.length > 2 && (
        <details className="path-explanation">
          <summary>{t('Lihat penjelasan')}</summary>
          <ol>
            {explainPath(result.people, result.steps, locale).map((line, i) => (
              <li key={i}>
                <strong>{line.subject}</strong> {line.link} <strong>{line.object}</strong>.
              </li>
            ))}
          </ol>
        </details>
      )}
      <Button variant="outline" onClick={() => onPath(result)}>
        <Network size={18} />
        {t('Lihat jalur di silsilah')}
      </Button>
      <section className="relation-share">
        <h3>{t('Bagikan')}</h3>
        <LinkActions
          link={link}
          message={`${t(`Hubungan ${b.name} dan ${a.name} di silsilah keluarga:`)}\n${link}`}
        />
        <small className="muted">{t('Hanya anggota keluarga yang bisa membukanya.')}</small>
      </section>
    </>
  );
}
