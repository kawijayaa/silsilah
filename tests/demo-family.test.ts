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
    for (let i = 1; i < row.length; i++)
      expect(row[i] - row[i - 1]).toBeGreaterThanOrEqual(CARD_WIDTH - 0.001);
  }
  let longEdges = 0;
  for (const edge of graph.parents.filter((e) => e.type !== 'guardian')) {
    const source = positions.get(edge.parent)!,
      target = positions.get(edge.child)!;
    expect(target.y).toBeGreaterThan(source.y);
    if (target.y - (source.y + CARD_HEIGHT) > ROW_GAP) longEdges++;
    const route = routes.get(edge.id)!;
    expect(route.centerY).toBeGreaterThan(target.y - ROW_GAP);
    expect(route.centerY).toBeLessThan(target.y);
    const column = route.detourX ?? source.x + CARD_WIDTH / 2;
    for (const point of positions.values())
      if (point.y > source.y && point.y < target.y)
        expect(column <= point.x || column >= point.x + CARD_WIDTH).toBe(true);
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
