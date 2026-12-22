import { describe, expect, it } from 'vitest';
import { compareBirthDates, Kinship } from '../src/lib/kinship';
import { kinshipTerm } from '../src/lib/kinship-terms';
import type { Family, Person } from '../src/lib/types';

const person = (id: string, gender: Person['gender'], dob = '', birthOrder?: number): Person => ({
  id,
  name: id,
  nickname: '',
  gender,
  dob,
  birthOrder,
  residence: '',
  education: [],
  occupation: '',
  expertise: [],
  interests: [],
  photo: '',
  biography: '',
  deceased: false,
  version: 1,
  archived: false,
});
/** Grandparents → aunt, mother, uncle → me and a sister; the aunt and uncle each have a child. */
function family(change: (people: Record<string, Person>, f: Family) => void = () => {}) {
  const people = [
    person('kakek', 'male', '1930'),
    person('nenek', 'female', '1935'),
    person('tante', 'female', '1955'),
    person('ibu', 'female', '1960'),
    person('om', 'male', '1965'),
    person('ayah', 'male', '1958'),
    person('saya', 'male', '1990'),
    person('kakak', 'female', '1985'),
    person('sepupuTante', 'male', '1999'),
    person('sepupuOm', 'female', '1980'),
    person('suamiTante', 'male', '1970'),
    person('istri', 'female', '1991'),
    person('adikIstri', 'male', '1980'),
    person('mertua', 'female', '1950'),
  ];
  const f = {
    revision: 0,
    people,
    parents: (
      [
        ['kakek', 'tante'],
        ['nenek', 'tante'],
        ['kakek', 'ibu'],
        ['nenek', 'ibu'],
        ['kakek', 'om'],
        ['nenek', 'om'],
        ['ibu', 'saya'],
        ['ayah', 'saya'],
        ['ibu', 'kakak'],
        ['ayah', 'kakak'],
        ['tante', 'sepupuTante'],
        ['om', 'sepupuOm'],
        ['mertua', 'istri'],
        ['mertua', 'adikIstri'],
      ] as const
    ).map(([parent, child]) => ({
      id: `${parent}-${child}`,
      parent,
      child,
      type: 'biological' as const,
    })),
    partners: [
      { id: 'p1', a: 'tante', b: 'suamiTante', former: false },
      { id: 'p2', a: 'saya', b: 'istri', former: false },
    ],
    audit: [],
    viewerEpoch: 0,
    revokedSessions: [],
  } as Family;
  change(Object.fromEntries(people.map((p) => [p.id, p])), f);
  return f;
}
const label = (f: Family, a: string, b: string, locale?: 'en') => {
  const r = new Kinship(f).relate(a, b);
  const gender = f.people.find((p) => p.id === b)!.gender;
  return kinshipTerm(r.label, { ...r, gender }, locale);
};

describe('older and younger relatives', () => {
  it('only decides from dates that cannot overlap', () => {
    expect(compareBirthDates('1960', '1961-05')).toBe('older');
    expect(compareBirthDates('1961-05-02', '1961-05-01')).toBe('younger');
    for (const [a, b] of [
      ['1960', '1960-05'],
      ['1960', '1960'],
      ['', '1960'],
      ['', ''],
    ])
      expect(compareBirthDates(a, b)).toBeUndefined();
  });
  it('keeps the neutral label from the server and words it for the reader', () => {
    const f = family();
    expect(new Kinship(f).relate('saya', 'kakak')).toMatchObject({
      label: 'Saudara kandung',
      seniority: 'older',
    });
    expect(label(f, 'saya', 'kakak')).toBe('Kakak kandung');
    expect(label(f, 'kakak', 'saya')).toBe('Adik kandung');
    expect(label(f, 'saya', 'tante')).toBe('Bibi (kakak ibu)');
    expect(label(f, 'saya', 'om')).toBe('Paman (adik ibu)');
    expect(label(f, 'saya', 'adikIstri')).toBe('Kakak ipar');
    expect(label(f, 'saya', 'kakak', 'en')).toBe('Older full sibling');
    expect(label(f, 'saya', 'om', 'en')).toBe('Uncle (mother’s younger sibling)');
  });
  it('uses birth order when dates do not settle it, and never guesses', () => {
    const undated = (a?: number, b?: number) =>
      family((p) => {
        Object.assign(p.kakak, { dob: '', birthOrder: a });
        Object.assign(p.saya, { dob: '1990', birthOrder: b });
      });
    expect(label(undated(1, 2), 'saya', 'kakak')).toBe('Kakak kandung');
    expect(label(undated(3, 2), 'saya', 'kakak')).toBe('Adik kandung');
    for (const f of [undated(), undated(1), undated(2, 2)])
      expect(label(f, 'saya', 'kakak')).toBe('Saudara kandung');
    // Dates win over a contradicting number.
    const both = family((p) => {
      p.kakak.birthOrder = 2;
      p.saya.birthOrder = 1;
    });
    expect(label(both, 'saya', 'kakak')).toBe('Kakak kandung');
    // Half-siblings can each be a first child.
    const half = family((p, f) => {
      Object.assign(p.kakak, { dob: '', birthOrder: 1 });
      p.saya.birthOrder = 2;
      f.parents = f.parents.filter((e) => e.id !== 'ayah-kakak');
    });
    expect(new Kinship(half).relate('saya', 'kakak').seniority).toBeUndefined();
  });
});
it('keeps the adoption note', () => {
  expect(
    kinshipTerm('Paman (melalui adopsi)', { gender: 'male', seniority: 'older', via: 'female' }),
  ).toBe('Paman (kakak ibu) (melalui adopsi)');
});
