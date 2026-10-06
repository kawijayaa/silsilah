import { expect, it } from 'vitest';
import { birthDateKey, layoutFullTree } from '../src/lib/graph-layout';
import { seedFamily } from '../src/lib/seed';
import { summary } from '../src/lib/types';
import { Kinship } from '../src/lib/kinship';
function graph(extra: number) {
  const family = seedFamily(extra);
  return {
    ...family,
    people: family.people.map((p) => ({ ...summary(p), level: null, levels: [], generation: '' })),
  };
}
it('lays out thousands of members without overlap, with parents above children and stable results', () => {
  const data = graph(4978),
    start = performance.now(),
    positions = layoutFullTree(data),
    ms = performance.now() - start;
  expect(positions.size).toBe(5000);
  expect(ms).toBeLessThan(500);
  expect(new Set([...positions.values()].map((p) => `${p.x},${p.y}`)).size).toBe(positions.size);
  for (const e of data.parents.filter((e) => e.type !== 'guardian'))
    expect(positions.get(e.parent)!.y).toBeLessThan(positions.get(e.child)!.y);
  const rows = new Map<number, number[]>();
  for (const point of positions.values())
    rows.set(point.y, [...(rows.get(point.y) || []), point.x]);
  for (const xs of rows.values()) {
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(320);
  }
  expect(layoutFullTree(data)).toEqual(positions);
});
it('keeps disconnected members in the full layout and handles partnerships and guardian links', () => {
  const data = graph(0);
  data.people.push({ ...data.people[0], id: 'unconnected', name: 'Separate person' });
  data.parents.push({ id: 'guard', parent: 'siti', child: 'unconnected', type: 'guardian' });
  expect(layoutFullTree(data).size).toBe(data.people.length);
});
it('calculates full-tree generation labels for 5,000 people within a reasonable server budget', () => {
  const f = seedFamily(4978),
    kinship = new Kinship(f),
    start = performance.now();
  for (const p of f.people) kinship.relate('siti', p.id);
  expect(performance.now() - start).toBeLessThan(2000);
});
it('groups recorded partners alongside their own branch without putting parents on the child row', () => {
  const data = graph(0),
    positions = layoutFullTree(data);
  expect(positions.get('siti')!.y).toBe(positions.get('adi')!.y);
  expect(Math.abs(positions.get('siti')!.x - positions.get('adi')!.x)).toBeLessThan(400);
  expect(positions.get('naufal')!.y).toBeGreaterThan(positions.get('siti')!.y);
});
it('keeps couples adjacent and orders them by the older partner despite intervening birthdays', () => {
  const data = graph(0);
  data.people = data.people.filter((p) => ['siti', 'adi'].includes(p.id));
  data.parents = [];
  data.partners = data.partners.filter((p) =>
    [p.a, p.b].every((id) => ['siti', 'adi'].includes(id)),
  );
  data.people.push({ ...data.people[0], id: 'between', dob: '1986-01-01' });
  const positions = layoutFullTree(data);
  const ordered = [...positions].sort((a, b) => a[1].x - b[1].x).map(([id]) => id);
  expect(ordered).toEqual(['adi', 'siti', 'between']);
  expect(positions.get('adi')!.x).toBeLessThan(positions.get('siti')!.x);
  expect(positions.get('adi')!.y).toBe(positions.get('siti')!.y);
});

it('orders partial birth dates consistently with full dates and puts unknown dates last', () => {
  const dates = ['1985-06-15', '', '1985', '1985-03'];
  expect(dates.sort((a, b) => birthDateKey(a).localeCompare(birthDateKey(b)))).toEqual([
    '1985',
    '1985-03',
    '1985-06-15',
    '',
  ]);
});

it('centres children around their parents even when descendant branches differ in width', () => {
  const data = graph(0);
  const make = (id: string, dob: string) => ({ ...data.people[0], id, dob });
  data.people = [
    make('mother', '1950'),
    make('father', '1948'),
    make('older', '1970'),
    make('younger', '1980'),
    ...['a', 'b', 'c', 'd'].map((id) => make(id, '2000')),
  ];
  data.partners = [{ id: 'couple', a: 'mother', b: 'father', former: false }];
  data.parents = ['older', 'younger']
    .flatMap((child) =>
      ['mother', 'father'].map((parent) => ({
        id: parent + child,
        parent,
        child,
        type: 'biological' as const,
      })),
    )
    .concat(
      ['a', 'b', 'c', 'd'].map((child) => ({
        id: child,
        parent: 'older',
        child,
        type: 'biological' as const,
      })),
    );
  const positions = layoutFullTree(data);
  const centre = (id: string) => positions.get(id)!.x + 160;
  expect((centre('older') + centre('younger')) / 2).toBe((centre('mother') + centre('father')) / 2);
  expect(centre('older')).toBeLessThan(centre('younger'));
  expect((centre('a') + centre('d')) / 2).toBe(centre('older'));
});

it('centres the actual child under both parents without centring on their spouse', () => {
  for (const spouseDob of ['1960', '1990']) {
    const data = graph(0),
      prototype = data.people[0];
    data.people = [
      { ...prototype, id: 'father', dob: '1940' },
      { ...prototype, id: 'mother', dob: '1942' },
      { ...prototype, id: 'child', dob: '1970' },
      { ...prototype, id: 'spouse', dob: spouseDob },
      { ...prototype, id: 'grandchild', dob: '2000' },
    ];
    data.partners = [
      { id: 'parents', a: 'father', b: 'mother', former: false },
      { id: 'descendants', a: 'child', b: 'spouse', former: false },
    ];
    data.parents = [
      { id: 'a', parent: 'father', child: 'child', type: 'biological' },
      { id: 'b', parent: 'mother', child: 'child', type: 'biological' },
      { id: 'c', parent: 'child', child: 'grandchild', type: 'biological' },
      { id: 'd', parent: 'spouse', child: 'grandchild', type: 'biological' },
    ];
    const positions = layoutFullTree(data),
      centre = (id: string) => positions.get(id)!.x + 160;
    expect(centre('child')).toBe((centre('father') + centre('mother')) / 2);
    expect(Math.abs(centre('child') - centre('spouse'))).toBe(344);
    expect(centre('grandchild')).toBe((centre('child') + centre('spouse')) / 2);
    expect(layoutFullTree({ ...data, parents: [...data.parents].reverse() })).toEqual(positions);
  }
});

it('balances both partners’ parent groups over the couple instead of stranding one ancestry branch', () => {
  const data = graph(0),
    prototype = data.people[0];
  data.people = ['a-father', 'a-mother', 'b-father', 'b-mother', 'a', 'b', 'child'].map(
    (id, i) => ({ ...prototype, id, dob: String(1940 + i * 5) }),
  );
  data.partners = [
    { id: 'pa', a: 'a-father', b: 'a-mother', former: false },
    { id: 'pb', a: 'b-father', b: 'b-mother', former: false },
    { id: 'ab', a: 'a', b: 'b', former: false },
  ];
  data.parents = [
    ...['a-father', 'a-mother'].map((parent) => ({
      id: parent,
      parent,
      child: 'a',
      type: 'biological' as const,
    })),
    ...['b-father', 'b-mother'].map((parent) => ({
      id: parent,
      parent,
      child: 'b',
      type: 'biological' as const,
    })),
    ...['a', 'b'].map((parent) => ({
      id: parent,
      parent,
      child: 'child',
      type: 'biological' as const,
    })),
  ];
  const positions = layoutFullTree(data),
    centre = (id: string) => positions.get(id)!.x + 160;
  const aParents = (centre('a-father') + centre('a-mother')) / 2;
  const bParents = (centre('b-father') + centre('b-mother')) / 2;
  expect(Math.abs(aParents - centre('a'))).toBeLessThanOrEqual(172);
  expect(Math.abs(bParents - centre('b'))).toBeLessThanOrEqual(172);
  expect(centre('b') - centre('a')).toBe(344);
  expect(positions.get('b-father')!.x - positions.get('a-mother')!.x).toBeGreaterThanOrEqual(344);
});
