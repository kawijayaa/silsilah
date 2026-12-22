import { expect, test } from 'vitest';
import { birthSequence } from '../src/lib/birth-order';
import { layoutFullTree } from '../src/lib/graph-layout';
import { seedFamily } from '../src/lib/seed';
import type { GraphResult } from '../src/lib/types';

type Sibling = [id: string, dob: string, birthOrder?: number];
const template = seedFamily(0).people[0];
const family = (siblings: Sibling[]) =>
  ({
    people: [['parent', '1940'] as Sibling, ...siblings].map(([id, dob, birthOrder]) => ({
      ...template,
      id,
      dob,
      birthOrder,
    })),
    parents: siblings.map(([child]) => ({
      id: `parent-${child}`,
      parent: 'parent',
      child,
      type: 'biological' as const,
    })),
    partners: [],
  }) as unknown as Pick<GraphResult, 'people' | 'parents' | 'partners'>;
const sorted = (siblings: Sibling[]) =>
  siblings.map(([id]) => id).sort(birthSequence(family(siblings)));

test.each<[string, Sibling[], string[]]>([
  [
    'dates decide, even against the numbers',
    [
      ['b', '1980', 1],
      ['a', '1970', 2],
    ],
    ['a', 'b'],
  ],
  [
    'numbers order siblings without any dates',
    [
      ['a', '', 3],
      ['b', '', 1],
      ['c', '', 2],
    ],
    ['b', 'c', 'a'],
  ],
  [
    'a number places an undated sibling between dated ones',
    [
      ['a', '1960', 1],
      ['x', '', 2],
      ['c', '1980', 3],
    ],
    ['a', 'x', 'c'],
  ],
  [
    'a number places an undated eldest first',
    [
      ['b', '1970', 2],
      ['x', '', 1],
    ],
    ['x', 'b'],
  ],
  [
    'without numbers on the dated siblings, count along the row',
    [
      ['a', '1960'],
      ['c', '1980'],
      ['x', '', 2],
    ],
    ['a', 'x', 'c'],
  ],
  [
    'twins with one date follow their numbers',
    [
      ['a', '1970', 2],
      ['b', '1970', 1],
    ],
    ['b', 'a'],
  ],
  [
    'no date and no number stays last',
    [
      ['x', ''],
      ['b', '1990'],
    ],
    ['b', 'x'],
  ],
])('%s', (_, siblings, expected) => {
  expect(sorted(siblings)).toEqual(expected);
  expect(sorted([...siblings].reverse())).toEqual(expected);
});

test('the order is total and never forms a loop for any mix of dates and numbers', () => {
  let seed = 7;
  const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
  for (let round = 0; round < 200; round++) {
    const siblings = Array.from({ length: 7 }, (_, index): Sibling => [
      `s${index}`,
      random(2) ? String(1960 + random(5)) : '',
      random(2) ? 1 + random(7) : undefined,
    ]);
    const compare = birthSequence(family(siblings));
    const ids = siblings.map(([id]) => id);
    for (const a of ids)
      for (const b of ids) {
        expect(Math.sign(compare(a, b))).toBe(-Math.sign(compare(b, a)) + 0);
        if (a !== b) expect(compare(a, b)).not.toBe(0);
        for (const c of ids)
          if (compare(a, b) < 0 && compare(b, c) < 0) expect(compare(a, c)).toBeLessThan(0);
      }
  }
});

test('the graph places siblings by their number when dates are missing', () => {
  const graph = family([
    ['third', '', 3],
    ['first', '', 1],
    ['second', '', 2],
  ]);
  const positions = layoutFullTree(graph, graph.parents, 'second');
  const x = (id: string) => positions.get(id)!.x;
  expect(x('first')).toBeLessThan(x('second'));
  expect(x('second')).toBeLessThan(x('third'));
});
