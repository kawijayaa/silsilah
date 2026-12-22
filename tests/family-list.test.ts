import { expect, test } from 'vitest';
import { demoFamily } from '../src/lib/demo-family';
import { familySections, familyTies, relativeGroup } from '../src/lib/family-list';
import { Kinship } from '../src/lib/kinship';
import { summary, type GraphPerson } from '../src/lib/types';

const family = demoFamily();
const kinship = new Kinship(family);
const graphFor = (reference: string) => ({
  people: family.people.map((person) => {
    const { label, ...relation } = kinship.relate(reference, person.id);
    return { ...summary(person), ...relation, generation: label } as unknown as GraphPerson;
  }),
  parents: family.parents,
  partners: family.partners,
});

test.each([
  ['Ayah', 'inti'],
  ['Anak tiri', 'inti'],
  ['Saudara kandung', 'inti'],
  ['Saudara (jenis hubungan belum dicatat)', 'inti'],
  ['Ayah mertua', 'ipar'],
  ['Kakek mertua', 'ipar'],
  ['Ipar', 'ipar'],
  ['Kakek', 'kakek'],
  ['Saudara kakek / nenek', 'paman'],
  ['Paman', 'paman'],
  ['Cucu', 'cucu'],
  ['Istri cucu', 'cucu'],
  ['Cucu sepupu', 'sepupu'],
  ['Sepupu orang tua', 'sepupu'],
  ['Sepupu pertama', 'sepupu'],
  ['Sepupu kedua', 'sepupu-kedua'],
  ['Sepupu tingkat 3', 'sepupu-jauh'],
  ['Keponakan', 'keponakan'],
  ['Keturunan saudara (3 generasi di bawah)', 'keponakan'],
  ['Buyut', 'leluhur'],
  ['Saudara leluhur (3 generasi di atas)', 'leluhur'],
])('%s belongs under %s', (label, group) => expect(relativeGroup(label)).toBe(group));

test.each(['siti', 'rahmat', 'hasan'])('everyone is listed once, closest first, for %s', (id) => {
  const graph = graphFor(id);
  for (const order of ['closeness', 'name'] as const) {
    const listed = familySections(graph, id, order).flatMap((section) => section.people);
    expect(listed).toHaveLength(graph.people.length);
    expect(new Set(listed.map((person) => person.id)).size).toBe(graph.people.length);
  }
  const [first] = familySections(graph, id, 'closeness');
  expect(first.id).toBe('inti');
  expect(first.people[0].id).toBe(id);
});

test('names are alphabetical under their first letter', () => {
  const sections = familySections(graphFor('siti'), 'siti', 'name');
  for (const { title, people } of sections)
    expect(people.every((person) => person.name.toUpperCase().startsWith(title))).toBe(true);
  expect(sections.map((section) => section.title)).toEqual(
    sections.map((section) => section.title).sort(),
  );
});

test('a row says whose child someone is, and otherwise whose partner', () => {
  const graph = graphFor('siti');
  const ties = familyTies(graph);
  const father = graph.people.find((person) => person.id === 'rahmat')!.name;
  expect(ties.get('siti')).toMatchObject({ kind: 'child' });
  expect(ties.get('siti')!.names).toContain(father);
  for (const [id, tie] of ties)
    if (tie.kind === 'partner')
      expect(graph.parents.some((link) => link.child === id && link.type !== 'guardian')).toBe(
        false,
      );
});
test('the list by similar age groups living relatives, nearest in age first', () => {
  const today = new Date('2026-10-06T12:00:00Z');
  const make = (id: string, dob: string, deceased = false) => ({
    ...demoFamily().people.find((p) => p.id === 'siti')!,
    id,
    name: id,
    nickname: '',
    dob,
    deceased,
    generation: 'Kerabat',
    level: null,
    levels: [],
  });
  const graph = {
    people: [
      make('me', '1986-10-06'),
      make('same', '1986-10-06'),
      make('older', '1982-10-06'),
      make('oldest', '1981-10-06'),
      make('younger', '1988-10-06'),
      make('far', '1970-10-06'),
      make('late', '1986-10-06', true),
      make('unknown', ''),
    ],
    parents: [],
    partners: [],
  } as unknown as Parameters<typeof familySections>[0];
  const ids = (years: number, reference = 'me') =>
    familySections(graph, reference, 'age', years, today).map((section) => [
      section.id,
      section.people.map((person) => person.id),
    ]);
  expect(ids(5)).toEqual([
    ['seumur', ['same']],
    ['lebih-tua', ['older', 'oldest']],
    ['lebih-muda', ['younger']],
  ]);
  expect(ids(1)).toEqual([['seumur', ['same']]]);
  expect(ids(5, 'late')).toEqual([]);
  expect(ids(5, 'unknown')).toEqual([]);
});
