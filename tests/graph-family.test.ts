import { expect, test } from 'vitest';
import { graphFamily } from '../src/lib/graph-family';
import { CONNECTION_LANE_GAP, CONNECTION_MARGIN } from '../src/lib/graph-lanes';
import { demoFamily } from '../src/lib/demo-family';
import { summary } from '../src/lib/types';
import { layoutFullTree, CARD_HEIGHT, ROW_GAP } from '../src/lib/graph-layout';
const fixture = () => {
  const family = demoFamily();
  return {
    ...family,
    people: family.people.map((p) => ({ ...summary(p), generation: '', level: null, levels: [] })),
  };
};
test('named family walk contains direct relatives and both parents of their children, without unrelated lines', () => {
  const graph = fixture(),
    family = graphFamily(graph, 'siti');
  const members = (label: string) =>
    family.groups.find((group) => group.label === label)?.members.map((m) => m.id);
  expect(members('Orang tua')).toEqual(expect.arrayContaining(['rahmat', 'sri']));
  expect(members('Pasangan')).toEqual(['adi']);
  expect(members('Anak')).toEqual(['naufal', 'aisha']);
  expect(members('Anak dalam perwalian')).toEqual(['demo-ward']);
  for (const edge of graph.parents.filter((e) => ['naufal', 'aisha'].includes(e.child)))
    expect(family.edgeIds.has(edge.id)).toBe(true);
  for (const edge of graph.parents.filter((e) => ['adi', 'rizky'].includes(e.child)))
    expect(family.edgeIds.has(edge.id)).toBe(false);
});
test('remarriage, adoption and guardianship stay distinguishable in the family walk', () => {
  const graph = fixture();
  const adopted = graphFamily(graph, 'demo-adopted');
  expect(adopted.groups[0].members.every((m) => m.label === 'Adopsi')).toBe(true);
  const guardian = graphFamily(graph, 'demo-ward').groups.find((g) => g.label === 'Wali');
  expect(guardian?.members).toEqual([{ id: 'siti', label: '' }]);
  const former = graph.partners.find((p) => p.former)!;
  expect(
    graphFamily(graph, former.a).groups.find((g) => g.label === 'Pasangan')?.members,
  ).toContainEqual({ id: former.b, label: 'Mantan pasangan' });
  expect(graphFamily(graph, 'missing').groups).toEqual([]);
});
test('focused routing avoids reserving empty space for hundreds of invisible lines', () => {
  const graph = fixture(),
    family = graphFamily(graph, 'siti');
  const focused = layoutFullTree(
    graph,
    graph.parents.filter((e) => family.edgeIds.has(e.id)),
  );
  const full = layoutFullTree(graph);
  expect(focused.size).toBe(graph.people.length);
  for (const [id, point] of focused) expect(point.x).toBe(full.get(id)!.x);
  const rows = [...new Set([...focused.values()].map((p) => p.y))].sort((a, b) => a - b);
  // Couples reserve a joining lane: even the busiest gap needs no more than four lanes.
  for (let i = 1; i < rows.length; i++)
    expect(rows[i] - rows[i - 1] - CARD_HEIGHT).toBeLessThanOrEqual(
      Math.max(ROW_GAP, 2 * CONNECTION_MARGIN + 4 * CONNECTION_LANE_GAP),
    );
  expect(Math.max(...[...focused.values()].map((p) => p.y))).toBeLessThan(
    Math.max(...[...full.values()].map((p) => p.y)),
  );
});
