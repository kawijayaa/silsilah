import { expect, it } from 'vitest';
import { layoutFullTree } from '../src/lib/graph-layout';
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
