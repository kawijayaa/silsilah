import { expect, test } from 'vitest';
import { demoFamily } from '../src/lib/demo-family';
import { repeatPartners } from '../src/lib/repeat-partners';
import { seedFamily } from '../src/lib/seed';
import { summary, type GraphResult, type LinkType } from '../src/lib/types';

type Drawn = Pick<GraphResult, 'people' | 'parents' | 'partners'>;
const template = summary(seedFamily(0).people[0]);
function build(
  links: [string, string, LinkType?][],
  couples: [string, string][],
  men: string[] = [],
): Drawn {
  const ids = [...new Set([...links.map(([a, b]) => [a, b]), ...couples].flat())];
  return {
    people: ids.map((id) => ({
      ...template,
      id,
      name: id,
      gender: men.includes(id) ? 'male' : 'female',
      generation: '',
      level: null,
      levels: [],
    })) as Drawn['people'],
    parents: links.map(([parent, child, type = 'biological']) => ({
      id: `${parent}>${child}`,
      parent,
      child,
      type,
    })),
    partners: couples.map(([a, b]) => ({ id: `${a}=${b}`, a, b, former: false })),
  };
}
const cousins = () =>
  build(
    [
      ['root', 'a'],
      ['root', 'b'],
      ['a', 'c1'],
      ['b', 'c2'],
      ['c1', 'child'],
      ['c2', 'child'],
    ],
    [['c1', 'c2']],
    ['c1'],
  );
/** Every relationship survives with its own id and joins the same two people. */
function expectNothingLost(graph: Drawn, reference?: string) {
  const { graph: drawn, copies } = repeatPartners(graph, reference);
  const person = (id: string) => copies.get(id) || id;
  expect(
    drawn.parents.map((e) => ({ ...e, parent: person(e.parent), child: person(e.child) })),
  ).toEqual(graph.parents);
  expect(drawn.partners.map((e) => ({ ...e, a: person(e.a), b: person(e.b) }))).toEqual(
    graph.partners,
  );
  expect(new Set(drawn.people.map((p) => p.id)).size).toBe(drawn.people.length);
  expect(drawn.people.length).toBe(graph.people.length + copies.size);
  for (const p of drawn.people) {
    // Never repeated silently, and never a card that no line reaches.
    expect(p.repeatOf).toBe(copies.get(p.id));
    if (p.repeatOf)
      expect(
        drawn.parents.some((e) => e.parent === p.id) ||
          drawn.partners.some((e) => e.a === p.id || e.b === p.id),
      ).toBe(true);
  }
  return { drawn, copies };
}

test('cousins who marry get one marked second card, with their children beside the couple', () => {
  const { drawn, copies } = expectNothingLost(cousins(), 'c1');
  expect([...copies]).toEqual([['c2~2', 'c2']]);
  expect(drawn.partners[0]).toMatchObject({ a: 'c1', b: 'c2~2' });
  expect(drawn.parents.find((e) => e.id === 'c2>child')!.parent).toBe('c2~2');
  // Their own place, under their own parents, stays.
  expect(drawn.parents.find((e) => e.id === 'b>c2')!.child).toBe('c2');
});

test('the reference person keeps their own card', () => {
  expect([...repeatPartners(cousins(), 'c2').copies.values()]).toEqual(['c1']);
});

test('couples whose lines close no loop are drawn once', () => {
  const graph = build(
    [
      ['p1', 'a'],
      ['p2', 'b'],
      ['a', 'child'],
      ['b', 'child'],
      ['a', 'ward', 'guardian'],
    ],
    [['a', 'b']],
  );
  const result = repeatPartners(graph, 'a');
  expect(result.copies.size).toBe(0);
  expect(result.graph).toBe(graph);
});

test('two siblings marrying two siblings repeats only one of the couples', () => {
  const graph = build(
    [
      ['p', 'a1'],
      ['p', 'a2'],
      ['q', 'b1'],
      ['q', 'b2'],
    ],
    [
      ['a1', 'b1'],
      ['a2', 'b2'],
    ],
  );
  expect(expectNothingLost(graph, 'a1').copies.size).toBe(1);
});

test('the demo family loses nothing and does not depend on record order', () => {
  const f = demoFamily();
  const graph = {
    people: f.people
      .filter((p) => !p.archived)
      .map((p) => ({ ...summary(p), generation: '', level: null, levels: [] })),
    parents: f.parents,
    partners: f.partners,
  } as Drawn;
  const reversed = {
    people: [...graph.people].reverse(),
    parents: [...graph.parents].reverse(),
    partners: [...graph.partners].reverse(),
  };
  for (const reference of [undefined, 'adi', 'siti', graph.people[200].id]) {
    const { copies } = expectNothingLost(graph, reference);
    expect(copies.size).toBeGreaterThan(0);
    expect([...repeatPartners(reversed, reference).copies].sort()).toEqual([...copies].sort());
  }
});
