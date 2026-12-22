'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Network } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { namedRelationshipLabel } from '@/lib/i18n';
import { explainPath, stepTerm } from '@/lib/relation-explain';
import type { Summary } from '@/lib/types';
import { usePreferences } from '../Preferences';
import { useProgress } from '../progress';
import RelationMemberPicker from '../RelationMemberPicker';
import { api, Avatar } from '../shared';
import type { RelationResult } from './types';
export default function RelationLookup({
  reference,
  onProfile,
  onPath,
}: {
  reference: Summary | null;
  onProfile: (id: string) => void;
  onPath: (r: RelationResult) => void;
}) {
  const { t, kin, locale } = usePreferences();

  const [a, setA] = useState<Summary | null>(reference),
    [b, setB] = useState<Summary | null>(null),
    [result, setResult] = useState<RelationResult | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useProgress(!result && (a?.id !== reference?.id || !!b));
  const resultElement = useRef<HTMLElement>(null);
  useEffect(() => {
    if (result)
      resultElement.current?.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
  }, [result]);
  // Changing either member invalidates a lookup that is still in flight.
  const request = useRef(0);
  // Follow the graph's reference person. Showing a found path sets the reference
  // to this same member, which must leave that result on screen.
  useEffect(() => {
    if (a?.id === reference?.id) return;
    request.current++;
    setBusy(false);
    setError('');
    setA(reference);
    setB((other) => (other?.id === reference?.id ? null : other));
    setResult(null);
  }, [reference?.id]);
  async function calculate() {
    if (!a || !b) return;
    const current = ++request.current;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const found = await api<RelationResult>(
        `/api/family?kind=relation&a=${encodeURIComponent(a.id)}&b=${encodeURIComponent(b.id)}`,
      );
      if (current === request.current) setResult(found);
    } catch (e) {
      if (current === request.current) setError((e as Error).message);
    }
    if (current === request.current) setBusy(false);
  }
  const relationName = result ? namedRelationshipLabel(result.label) : null;
  const choose = (which: 'a' | 'b', p: Summary) => {
    request.current++;
    setBusy(false);
    (which === 'a' ? setA : setB)(p);
    setResult(null);
  };
  return (
    <section className="relations-section relationship-tool">
      <div className="relation-picker-grid">
        <RelationMemberPicker
          label="Orang acuan"
          person={a}
          placeholder="Cari orang acuan…"
          onSelect={(p) => choose('a', p)}
        />
        <Button
          variant="bare"
          className="swap-button"
          aria-label={t('Tukar kedua anggota')}
          onClick={() => {
            request.current++;
            setBusy(false);
            setA(b);
            setB(a);
            setResult(null);
          }}
        >
          <ArrowLeftRight size={21} />
        </Button>
        <RelationMemberPicker
          label="Anggota yang dibandingkan"
          person={b}
          placeholder="Cari anggota yang dibandingkan…"
          onSelect={(p) => choose('b', p)}
        />
      </div>
      <Button
        className="relation-submit"
        aria-busy={busy}
        disabled={!a || !b || busy}
        onClick={calculate}
      >
        {busy ? t('Menelusuri hubungan…') : t('Temukan hubungan')}
      </Button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <article ref={resultElement} className="relation-result" aria-live="polite">
          {relationName && (
            <h2>
              {result.a.id === result.b.id
                ? t('Orang acuan')
                : kin(relationName, { ...result, gender: result.b.gender })}
            </h2>
          )}
          <p>
            <strong>{result.b.name}</strong> {t('terhadap')} <strong>{result.a.name}</strong>
          </p>
          <small>
            {t(result.basis)}
            {result.incomplete ? t(' · Data belum lengkap; jalur tambahan mungkin ada.') : ''}
          </small>
          {result.path.length > 0 && (
            <>
              <h3>{t('Jalur hubungan')}</h3>
              <div className="relation-path">
                {result.people.map((p, i) => (
                  <div className="path-item" key={`${p.id}-${i}`}>
                    <Button variant="bare" onClick={() => onProfile(p.id)}>
                      <Avatar person={p} size="small" />
                      <span>{p.name}</span>
                    </Button>
                    {i < result.people.length - 1 && (
                      <span className="path-step">
                        <ArrowRight size={15} />
                        {stepTerm(result.steps[i], result.people[i + 1].gender, locale)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {result.people.length > 2 && (
                <section className="path-explanation">
                  <h3>{t('Cara membacanya')}</h3>
                  <ol>
                    {explainPath(result.people, result.steps, locale).map((line, i) => (
                      <li key={i}>
                        <strong>{line.subject}</strong> {line.link} <strong>{line.object}</strong>.
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              <Button variant="outline" onClick={() => onPath(result)}>
                <Network size={18} />
                {t('Lihat jalur di silsilah')}
              </Button>
            </>
          )}
          {!result.path.length && (
            <p className="muted">
              {t('Hubungan mungkin belum dicatat. Pengelola dapat melengkapinya.')}
            </p>
          )}
        </article>
      )}
      {!result && <p className="muted">{t('Generasi dihitung dari hubungan, bukan usia.')}</p>}
    </section>
  );
}
