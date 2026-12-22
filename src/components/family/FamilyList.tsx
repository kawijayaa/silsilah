'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { ageRanges, familySections, familyTies, type FamilyListOrder } from '@/lib/family-list';
import { memberAge } from '@/lib/dates';
import { namedRelationshipLabel } from '@/lib/i18n';
import { searchPeople } from '@/lib/kinship';
import type { GraphPerson, GraphResult } from '@/lib/types';
import { usePreferences } from '../Preferences';
import { Avatar } from '../shared';

const orders: { id: FamilyListOrder; label: string }[] = [
  { id: 'closeness', label: 'Menurut kedekatan' },
  { id: 'name', label: 'Nama A–Z' },
  { id: 'age', label: 'Usia sebaya' },
];

/** Everyone in one flat list under short headings: nothing to unfold, nothing to pan. */
export default function FamilyList({
  graph,
  reference,
  self,
  focus,
  centerRequest,
  selected,
  onSelect,
}: {
  graph: GraphResult;
  reference: string;
  self?: string;
  focus: string;
  /** Changes whenever someone asks to be taken to the focused person. */
  centerRequest: number;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const { t, kin } = usePreferences();
  const [order, setOrder] = useState<FamilyListOrder>('closeness');
  const [years, setYears] = useState(5);
  const [query, setQuery] = useState('');
  const [request, setRequest] = useState(centerRequest);
  if (request !== centerRequest) {
    // The person asked for must be visible, whatever was typed before.
    setRequest(centerRequest);
    setQuery('');
    if (order === 'age') setOrder('closeness');
  }
  const jumped = useRef<string | null>(null);
  const container = useRef<HTMLElement>(null);
  const sections = useMemo(
    () => familySections(graph, reference, order, years),
    [graph, reference, order, years],
  );
  // The list by age leaves people out, but typing a name always looks through everyone.
  const searched = useMemo(
    () => (order === 'age' ? graph.people : sections.flatMap((section) => section.people)),
    [graph, sections, order],
  );
  const ties = useMemo(() => familyTies(graph), [graph]);
  const [current, setCurrent] = useState('');

  const own = graph.people.find((person) => person.id === reference);
  const relationOf = (person: GraphPerson) => {
    if (person.id === reference) return t(person.id === self ? 'Anda' : 'Titik awal');
    const label = namedRelationshipLabel(person.generation);
    return label && person.generation !== 'Belum ditemukan hubungan' ? kin(label, person) : '';
  };
  const typed = query.trim().toLocaleLowerCase('id-ID');
  // "sepupu" finds every cousin, as well as anyone with that in their name.
  const matches = typed
    ? [
        ...new Set([
          ...(searchPeople(graph.people, query) as GraphPerson[]),
          ...searched.filter((person) =>
            relationOf(person).toLocaleLowerCase('id-ID').includes(typed),
          ),
        ]),
      ]
    : null;
  const shown = matches
    ? matches.length
      ? [{ id: 'hasil', title: t(`${matches.length} anggota ditemukan`), people: matches }]
      : []
    : sections.map((section) => ({ ...section, title: t(section.title) }));

  /** The section under the top edge, so the menu always says where the reader is. */
  const locate = () => {
    const box = container.current;
    if (!box) return;
    // The last sections cannot always reach the top; keep the one that was picked.
    if (jumped.current) {
      setCurrent(jumped.current);
      jumped.current = null;
      return;
    }
    const top = box.getBoundingClientRect().top + 72;
    const passed = [...box.querySelectorAll<HTMLElement>('[data-section]')].filter(
      (section) => section.getBoundingClientRect().top <= top,
    );
    setCurrent(passed.at(-1)?.dataset.section || sections[0]?.id || '');
  };
  useEffect(locate, [sections]);
  useEffect(() => {
    // The reference person heads the list, so only someone else needs to be found.
    if (focus && focus !== reference)
      container.current
        ?.querySelector(`[data-person="${CSS.escape(focus)}"]`)
        ?.scrollIntoView({ block: 'center' });
    else container.current?.scrollTo(0, 0);
  }, [focus, reference, centerRequest]);
  const goTo = (id: string) => {
    const section = container.current?.querySelector<HTMLElement>(
      `[data-section="${CSS.escape(id)}"]`,
    );
    const box = container.current;
    const before = box?.scrollTop;
    section?.scrollIntoView({ block: 'start' });
    if (box?.scrollTop !== before) jumped.current = id;
    section?.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
    setCurrent(id);
  };

  const row = (person: GraphPerson) => {
    const tie = ties.get(person.id);
    const years = [
      (person.dobApprox ? '±' : '') + person.dob.slice(0, 4),
      person.deceased && person.dod?.slice(0, 4),
    ]
      .filter(Boolean)
      .join(' – ');
    const late = person.deceased ? t(person.gender === 'female' ? ' · Almh.' : ' · Alm.') : '';
    const life = years ? years + late : late.replace(' · ', '');
    return (
      <li key={person.id}>
        <Button
          variant="bare"
          data-person={person.id}
          className={`family-list-row ${person.id === reference ? 'reference' : ''} ${person.id === selected ? 'selected' : ''}`}
          onClick={() => onSelect(person.id)}
        >
          <Avatar person={person} size="small" />
          <span className="family-list-name">
            <strong>{person.name}</strong>
            {person.nickname && person.nickname !== person.name && <small>{person.nickname}</small>}
          </span>
          <span className="family-list-relation">
            {relationOf(person) ||
              // Section headings already say this in the order by closeness.
              ((order !== 'closeness' || matches) && <em>{t('Kerabat lain')}</em>)}
          </span>
          <span className="family-list-tie">
            {tie &&
              t(`${tie.kind === 'child' ? 'Anak dari' : 'Pasangan dari'} ${tie.names.join(' & ')}`)}
          </span>
          <span className="family-list-life">{life}</span>
        </Button>
      </li>
    );
  };

  return (
    <section
      ref={container}
      className="family-list"
      aria-label={t('Daftar keluarga')}
      onScroll={locate}
    >
      <div className="family-list-tools">
        <div className="segmented" role="group" aria-label={t('Urutan daftar')}>
          {orders.map(({ id, label }) => (
            <Button
              key={id}
              variant="bare"
              aria-pressed={order === id}
              className={order === id ? 'active' : ''}
              onClick={() => {
                setOrder(id);
                container.current?.scrollTo(0, 0);
              }}
            >
              {t(label)}
            </Button>
          ))}
        </div>
        {order === 'age' && !typed && (
          <NativeSelect
            aria-label={t('Selisih usia')}
            value={years}
            onChange={(event) => setYears(Number(event.target.value))}
          >
            {ageRanges.map((value) => (
              <option key={value} value={value}>
                {t(`± ${value} tahun`)}
              </option>
            ))}
          </NativeSelect>
        )}
        <Input
          type="search"
          value={query}
          aria-label={t('Saring daftar')}
          placeholder={t('Saring: nama atau “sepupu”')}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="family-list-body">
        {!matches && sections.length > 1 && (
          <nav className="family-list-index" aria-label={t('Lompat ke bagian')}>
            <NativeSelect
              aria-label={t('Lompat ke bagian')}
              value={current}
              onChange={(event) => goTo(event.target.value)}
            >
              {shown.map((section) => (
                <option key={section.id} value={section.id}>
                  {`${section.title} (${section.people.length})`}
                </option>
              ))}
            </NativeSelect>
            <ul className={order === 'name' ? 'letters' : ''}>
              {shown.map((section) => (
                <li key={section.id}>
                  <Button
                    variant="bare"
                    aria-current={current === section.id ? 'true' : undefined}
                    onClick={() => goTo(section.id)}
                  >
                    <span>{section.title}</span>
                    {order !== 'name' && <small>{section.people.length}</small>}
                  </Button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="family-list-sections">
          {matches && !matches.length && (
            <p role="status" className="family-list-empty">
              {t('Tidak ada yang cocok. Coba nama lain atau hubungan seperti “paman”.')}
            </p>
          )}
          {!matches && !sections.length && (
            <p role="status" className="family-list-empty">
              {t(
                own && !own.deceased && memberAge(own.dob)
                  ? 'Belum ada kerabat lain dengan usia sedekat ini.'
                  : 'Usia sebaya mengikuti orang pada “Dilihat dari”. Pilih seseorang yang masih hidup dan tanggal lahirnya tercatat.',
              )}
            </p>
          )}
          {shown.map((section) => (
            <section key={section.id} data-section={section.id}>
              <h3 tabIndex={-1} role={matches ? 'status' : undefined}>
                {section.title}
                {!matches && <small>{t(`${section.people.length} orang`)}</small>}
              </h3>
              <ul>{section.people.map(row)}</ul>
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}
