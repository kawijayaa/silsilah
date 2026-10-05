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

it('sorts unpartnered rows by birth date, including unknown and partial dates', () => {
  const data = graph(720);
  data.partners = [];
  const positions = layoutFullTree(data);
  const dates = new Map(data.people.map((person) => [person.id, birthDateKey(person.dob)]));
  const rows = new Map<number, string[]>();
  for (const [id, point] of [...positions].sort((a, b) => a[1].x - b[1].x)) {
    const row = rows.get(point.y) || [];
    row.push(dates.get(id)!);
    rows.set(point.y, row);
  }
  for (const row of rows.values()) expect(row).toEqual([...row].sort());
});
