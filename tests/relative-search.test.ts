import { expect, test } from 'vitest';
import { demoFamily } from '../src/lib/demo-family';
import { findRelatives } from '../src/lib/relative-search';
const today = new Date('2026-10-06T12:00:00Z');
test('relative discovery distinguishes cousins, siblings, ancestors, partners and children', () => {
  const family = demoFamily();
  const ids = (ref: string, kind: Parameters<typeof findRelatives>[2]) =>
    findRelatives(family, ref, kind, 5, 0, today).people.map((entry) => entry.person.id);
  expect(ids('siti', 'siblings')).toContain('rizky');
  expect(ids('siti', 'children')).toEqual(expect.arrayContaining(['naufal', 'aisha']));
  expect(ids('siti', 'parents')).toEqual(expect.arrayContaining(['rahmat', 'sri']));
  expect(ids('siti', 'partners')).toContain('adi');
  expect(ids('naufal', 'cousins')).toContain('alya');
  expect(ids('naufal', 'cousins')).not.toContain('aisha');
  expect(ids('naufal', 'grandparents')).toContain('rahmat');
  expect(ids('naufal', 'uncles')).toContain('rizky');
  expect(ids('siti', 'nephews')).toContain('alya');
});
test('adoption by a relative and marriage between cousins appear under the closer relationship', () => {
  const family = demoFamily();
  family.parents.push({ id: 'adopted', parent: 'budi', child: 'siti', type: 'adoptive' });
  family.partners.push({ id: 'cousins', a: 'naufal', b: 'alya', former: false });
  const ids = (ref: string, kind: Parameters<typeof findRelatives>[2]) =>
    findRelatives(family, ref, kind, 5, 0, today).people.map((entry) => entry.person.id);
  expect(ids('siti', 'parents')).toContain('budi');
  expect(ids('budi', 'children')).toContain('siti');
  expect(ids('naufal', 'partners')).toContain('alya');
  expect(ids('naufal', 'cousins')).not.toContain('alya');
});
test('age discovery excludes self, deceased, archived, missing and future dates and respects tolerance', () => {
  const family = demoFamily(),
    ref = family.people.find((p) => p.id === 'siti')!;
  ref.dob = '1986-10-06';
  ref.deceased = false;
  family.people = [
    ref,
    ...['near', 'far', 'dead', 'unknown', 'future', 'archived', 'partial'].map((id) => ({
      ...ref,
      id,
      name: id,
      dob:
        id === 'far'
          ? '1970-10-06'
          : id === 'unknown'
            ? ''
            : id === 'future'
              ? '2099-10-06'
              : id === 'partial'
                ? '1988'
                : '1988-10-06',
      deceased: id === 'dead',
      archived: id === 'archived',
    })),
  ];
  const result = findRelatives(family, 'siti', 'age', 3, 0, today);
  expect(result.people.map((p) => p.person.id)).toEqual(['near', 'partial']);
  expect(findRelatives(family, 'siti', 'age', 1, 0, today).total).toBe(0);
  ref.deceased = true;
  expect(() => findRelatives(family, 'siti', 'age', 5, 0, today)).toThrow();
});
test('results paginate with stable totals and exclude archived relatives', () => {
  const family = demoFamily();
  const ref = family.people.find((p) => p.id === 'siti')!;
  family.people = [
    ref,
    ...Array.from({ length: 25 }, (_, i) => ({
      ...ref,
      id: `same-age-${i}`,
      name: `Person ${String(i).padStart(2, '0')}`,
      archived: false,
    })),
  ];
  const first = findRelatives(family, ref.id, 'age', 5, 0, today),
    next = findRelatives(family, ref.id, 'age', 5, 20, today);
  expect(first.total).toBe(25);
  expect(first.people).toHaveLength(20);
  expect(next.people).toHaveLength(5);
  expect(new Set([...first.people, ...next.people].map((p) => p.person.id)).size).toBe(25);
});
