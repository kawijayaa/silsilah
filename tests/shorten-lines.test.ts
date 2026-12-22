import { expect, test } from 'vitest';
import { demoFamily } from '../src/lib/demo-family';
import { repeatPartners } from '../src/lib/repeat-partners';
import { drawnTree, lineLengths, LONG_LINE } from '../src/lib/shorten-lines';
import { summary, type GraphResult } from '../src/lib/types';

type Drawn = Pick<GraphResult, 'people' | 'parents' | 'partners'>;
const family = demoFamily();
const graph = {
  people: family.people
    .filter((person) => !person.archived)
    .map((person) => ({ ...summary(person), generation: '', level: null, levels: [] })),
  parents: family.parents,
  partners: family.partners,
} as Drawn;
const excess = (drawn: Drawn, reference: string) =>
  [...lineLengths(drawn, reference).values()].reduce(
    (sum, length) => sum + Math.max(0, length - LONG_LINE),
    0,
  );
const references = ['adi', 'budi', 'siti', family.people[200].id];

test.each(references)('long lines get shorter and nothing is lost, seen from %s', (reference) => {
  const before = repeatPartners(graph, reference);
  const { graph: drawn, copies } = drawnTree(graph, reference);
  const person = (id: string) => copies.get(id) || id;
  expect(
    drawn.parents.map((e) => ({ ...e, parent: person(e.parent), child: person(e.child) })),
  ).toEqual(graph.parents);
  expect(drawn.partners.map((e) => ({ ...e, a: person(e.a), b: person(e.b) }))).toEqual(
    graph.partners,
  );
  expect(drawn.people.length).toBe(graph.people.length + copies.size);
  const added = [...copies].filter(([copy]) => !before.copies.has(copy));
  expect(added.length).toBeGreaterThan(0);
  for (const [copy, id] of added) {
    expect(id).not.toBe(reference);
    expect(drawn.people.find((p) => p.id === copy)!.repeatOf).toBe(id);
    // Everyone has two cards at most, so each card can point at the other.
    expect([...copies.values()].filter((other) => other === id)).toHaveLength(1);
  }
  expect(excess(drawn, reference)).toBeLessThan(excess(before.graph, reference) * 0.6);
});

test('the same cards appear whatever order the records are in', () => {
  const reversed = {
    people: [...graph.people].reverse(),
    parents: [...graph.parents].reverse(),
    partners: [...graph.partners].reverse(),
  };
  for (const reference of references)
    expect([...drawnTree(reversed, reference).copies].sort()).toEqual(
      [...drawnTree(graph, reference).copies].sort(),
    );
});

test('a tree without long lines is left alone', () => {
  const near = new Set(['adi', ...family.partners.filter((e) => e.a === 'adi').map((e) => e.b)]);
  const small = {
    people: graph.people.filter((person) => near.has(person.id)),
    parents: [],
    partners: graph.partners.filter((e) => near.has(e.a) && near.has(e.b)),
  };
  expect(drawnTree(small, 'adi').graph).toBe(small);
});
