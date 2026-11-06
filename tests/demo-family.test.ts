import { expect, test, vi } from 'vitest';
import { demoFamily } from '../src/lib/demo-family';
import { layoutFullTree, CARD_HEIGHT, CARD_WIDTH, ROW_GAP } from '../src/lib/graph-layout';
import { parentRoutes } from '../src/lib/parent-routes';
import { summary } from '../src/lib/types';
import { prepareImport } from '../src/lib/import-family';
import { seedFamily } from '../src/lib/seed';

test('synthetic demo has deterministic, valid, realistic extended-family records', () => {
  const family = demoFamily();
  expect(demoFamily()).toEqual(family);
  expect(family.people.length).toBeGreaterThan(300);
  expect(family.partners.length).toBeGreaterThan(90);
  expect(family.branches).toHaveLength(9);
  expect(family.people.some((p) => p.photo.startsWith('data:image/webp'))).toBe(true);
  expect(family.people.filter((p) => p.deceased && p.dod).length).toBeGreaterThan(40);
  expect(family.parents.some((e) => e.type === 'adoptive')).toBe(true);
  expect(family.parents.some((e) => e.type === 'guardian')).toBe(true);
  expect(family.partners.some((e) => e.former)).toBe(true);
  for (const id of new Set(family.partners.flatMap((pair) => [pair.a, pair.b]))) {
    if (id.startsWith('demo-ancestor-')) continue;
    const parents = family.parents.filter((edge) => edge.child === id && edge.type !== 'guardian');
    expect(parents, `Parents of spouse ${id}`).toHaveLength(2);
    for (const edge of parents)
      expect(
        family.parents.filter((ancestor) => ancestor.child === edge.parent),
        `Grandparents of spouse ${id}`,
      ).toHaveLength(2);
  }
  expect(prepareImport(family, seedFamily(0), 'replace').people.length).toBe(family.people.length);
  for (const person of family.people.filter((p) => p.id.startsWith('demo-'))) {
    expect(person.biography).toContain('fiktif');
    if (person.email) expect(person.email).toMatch(/@example\.invalid$/);
  }
});
test('synthetic demo exercises both partners’ ancestors, long edges and compact collision-free layout', () => {
  const family = demoFamily();
  const graph = {
    ...family,
    people: family.people.map((person) => ({
      ...summary(person),
      generation: '',
      level: null,
      levels: [],
    })),
  };
  const positions = layoutFullTree(graph),
    routes = parentRoutes(graph, positions);
  expect(positions.size).toBe(family.people.length);
  for (const pair of graph.partners) {
    const a = positions.get(pair.a)!,
      b = positions.get(pair.b)!;
    expect(a.y).toBe(b.y);
    expect(Math.abs(a.x - b.x)).toBeCloseTo(CARD_WIDTH + 24);
  }

  const rows = new Map<number, number[]>();
  for (const point of positions.values()) {
    const row = rows.get(point.y) || [];
    row.push(point.x);
    rows.set(point.y, row);
  }
  for (const row of rows.values()) {
    row.sort((a, b) => a - b);
    for (let i = 1; i < row.length; i++) {
      expect(row[i] - row[i - 1]).toBeGreaterThanOrEqual(CARD_WIDTH - 0.001);
    }
    // A dense generation should not reserve tens of thousands of empty pixels.
    if (row.length > 100) expect(row.at(-1)! - row[0] + CARD_WIDTH).toBeLessThan(45000);
  }
  const horizontalTravel = graph.parents.reduce(
    (total, edge) => total + Math.abs(positions.get(edge.parent)!.x - positions.get(edge.child)!.x),
    0,
  );
  // Ancestry wider than its children's row spreads sideways instead of stacking.
  expect(horizontalTravel).toBeLessThan(4500000);
  // Each generation keeps one row, so parent lines rarely pass a row of cards.
  const rowOf = new Map(
    [...new Set([...positions.values()].map((point) => point.y))]
      .sort((a, b) => a - b)
      .map((y, index) => [y, index]),
  );
  const skipped = graph.parents.filter(
    (edge) =>
      edge.type !== 'guardian' &&
      rowOf.get(positions.get(edge.child)!.y)! - rowOf.get(positions.get(edge.parent)!.y)! > 1,
  ).length;
  expect(skipped / graph.parents.length).toBeLessThan(0.05);
  const units = new Map(family.people.map((person) => [person.id, person.id]));
  const root = (id: string): string => (units.get(id) === id ? id : root(units.get(id)!));
  for (const pair of family.partners) units.set(root(pair.b), root(pair.a));
  const members = new Map<string, string[]>();
  for (const person of family.people) {
    const id = root(person.id),
      ids = members.get(id) || [];
    ids.push(person.id);
    members.set(id, ids);
  }
  const centre = (id: string) => positions.get(id)!.x + CARD_WIDTH / 2;
  const midpoint = (ids: string[]) =>
    (Math.min(...ids.map(centre)) + Math.max(...ids.map(centre))) / 2;
  for (const [id, ids] of members) {
    const children = [
      ...new Set(
        family.parents
          .filter((edge) => root(edge.parent) === id && edge.type !== 'guardian')
          .map((edge) => edge.child),
      ),
    ];
    if (children.length)
      expect(
        Math.max(...ids.map((member) => positions.get(member)!.y)),
        `Ancestor row ${id}`,
      ).toBeLessThan(Math.min(...children.map((child) => positions.get(child)!.y)));
  }
  expect(midpoint(['adi', 'siti'])).toBeCloseTo(midpoint(['naufal', 'aisha']));
  expect(Math.max(...[...positions.values()].map((point) => point.y))).toBeLessThan(20000);
  let longEdges = 0;
  for (const edge of graph.parents.filter((e) => e.type !== 'guardian')) {
    const source = positions.get(edge.parent)!,
      target = positions.get(edge.child)!;
    expect(target.y).toBeGreaterThan(source.y);
    if (target.y - (source.y + CARD_HEIGHT) > ROW_GAP) longEdges++;
    const route = routes.get(edge.id)!;
    const previousRow = Math.max(...[...rows.keys()].filter((y) => y < target.y));
    expect(route.centerY).toBeGreaterThan(previousRow + CARD_HEIGHT);
    expect(route.centerY).toBeLessThan(target.y);
    const column = route.detourX ?? source.x + CARD_WIDTH / 2;
    for (const point of positions.values())
      if (point.y > source.y && point.y < target.y)
        expect(column <= point.x || column >= point.x + CARD_WIDTH).toBe(true);
  }
  for (const y of rows.keys()) {
    const buses = [
      ...new Set(
        [...routes.values()]
          .filter((route) => {
            const previousRow = Math.max(...[...rows.keys()].filter((row) => row < y));
            return route.centerY > previousRow + CARD_HEIGHT && route.centerY < y;
          })
          .map((route) => route.centerY),
      ),
    ].sort((a, b) => a - b);
    for (let i = 1; i < buses.length; i++)
      expect(buses[i] - buses[i - 1]).toBeGreaterThanOrEqual(20);
  }
  const orderedRows = [...rows.keys()].sort((a, b) => a - b);
  expect(orderedRows.some((y, i) => i > 0 && y - orderedRows[i - 1] - CARD_HEIGHT > ROW_GAP)).toBe(
    true,
  );
  for (let i = 1; i < orderedRows.length; i++) {
    const bottom = orderedRows[i - 1] + CARD_HEIGHT,
      top = orderedRows[i];
    const bends = [
      ...new Set(
        [...routes.values()]
          .flatMap((route) => [route.centerY, route.departureY])
          .filter((y): y is number => y !== undefined && y > bottom && y < top),
      ),
    ].sort((a, b) => a - b);
    expect(top - bottom).toBeGreaterThanOrEqual(ROW_GAP);
    for (let lane = 1; lane < bends.length; lane++)
      expect(bends[lane] - bends[lane - 1]).toBeGreaterThanOrEqual(20);
  }
  expect(longEdges).toBeGreaterThan(0);
  expect(family.parents.filter((e) => e.child === 'adi')).toHaveLength(2);
  expect(family.parents.filter((e) => e.child === 'siti')).toHaveLength(2);
});

test('production does not seed synthetic records even with the demo flag set', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const directory = await mkdtemp(join(tmpdir(), 'silsilah-demo-isolation-'));
  try {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SILSILAH_SYNTHETIC_DEMO', 'true');
    vi.stubEnv('SILSILAH_DATA_DIR', directory);
    vi.stubEnv('SUPABASE_URL', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    const { readFamily } = await import('../src/lib/store');
    const family = await readFamily();
    expect(family.people).toEqual([]);
    expect(family.parents).toEqual([]);
    expect(family.partners).toEqual([]);
  } finally {
    vi.unstubAllEnvs();
    await rm(directory, { recursive: true, force: true });
  }
});
