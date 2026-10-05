import { describe, expect, it } from 'vitest';
import { performance } from 'node:perf_hooks';
import { Kinship, generationLabel, searchPeople, visiblePeople } from '../src/lib/kinship';
import { seedFamily } from '../src/lib/seed';
import { summary } from '../src/lib/types';

describe('directional Indonesian kinship', () => {
  const f = seedFamily(0),
    k = new Kinship(f);
  it('names direct relatives, reverses levels, and ignores ages', () => {
    expect(k.relate('siti', 'rahmat')).toMatchObject({ label: 'Ayah', level: 1 });
    expect(k.relate('rahmat', 'siti')).toMatchObject({ label: 'Anak', level: -1 });
    expect(k.relate('siti', 'budi')).toMatchObject({ label: 'Paman', level: 1 });
    expect(k.relate('budi', 'siti')).toMatchObject({ label: 'Keponakan', level: -1 });
    expect(k.relate('siti', 'rizky')).toMatchObject({ label: 'Saudara kandung', level: 0 });
    expect(k.relate('siti', 'rani')).toMatchObject({ label: 'Sepupu pertama', level: 0 });
    expect(k.relate('siti', 'hasan')).toMatchObject({ label: 'Leluhur 5 generasi', level: 5 });
    expect(k.relate('hasan', 'siti').level).toBe(-5);
    expect(generationLabel(k.relate('siti', 'hasan'))).toBe('5 generasi di atas');
  });
  it('does not invent a generation for a spouse', () => {
    expect(k.relate('siti', 'adi')).toMatchObject({ label: 'Pasangan', level: null, levels: [] });
    expect(k.relate('siti', 'siti')).toMatchObject({ label: 'Orang acuan', level: 0 });
    expect(k.relate('siti', 'missing').path).toEqual([]);
  });
  it('preserves different valid levels through repeated ancestry', () => {
    const g = seedFamily(0);
    // Siti is descended from Ahmad via Rahmat and, in this synthetic fixture,
    // directly as well. Two disjoint valid ancestor routes have different lengths.
    g.parents.push({ id: 'alternative', parent: 'ahmad', child: 'siti', type: 'biological' });
    const r = new Kinship(g).relate('siti', 'ahmad');
    expect(r.levels).toEqual([2, 1]);
    expect(generationLabel(r)).toContain('Beberapa tingkat');
  });
  it('labels adoption and unknown parenthood; guardian links do not establish lineage', () => {
    const g = seedFamily(0);
    g.parents = g.parents.filter((e) => e.child !== 'siti');
    g.parents.push({ id: 'a', parent: 'rahmat', child: 'siti', type: 'adoptive' });
    expect(new Kinship(g).relate('siti', 'rahmat').label).toContain('adopsi');
    g.parents[g.parents.length - 1].type = 'unspecified';
    expect(new Kinship(g).relate('siti', 'rahmat').incomplete).toBe(true);
    g.parents[g.parents.length - 1].type = 'guardian';
    expect(new Kinship(g).relate('siti', 'rahmat')).toMatchObject({ label: 'Wali', level: null });
  });
  it('does not call incomplete parent records full siblings', () => {
    const g = seedFamily(0);
    g.parents = g.parents.filter((e) => !(e.parent === 'sri' && e.child === 'rizky'));
    expect(new Kinship(g).relate('siti', 'rizky').label).toContain('belum lengkap');
  });
  it('survives 50 generations without a hardcoded generation ceiling', () => {
    const g = seedFamily(0);
    const prototype = g.people[0];
    for (let i = 0; i <= 50; i++) {
      g.people.push({ ...prototype, id: `deep-${i}`, name: `Leluhur ${i}`, archived: false });
      if (i)
        g.parents.push({
          id: `deep-link-${i}`,
          parent: `deep-${i}`,
          child: `deep-${i - 1}`,
          type: 'biological',
        });
    }
    expect(new Kinship(g).relate('deep-0', 'deep-50').level).toBe(50);
  });
  it('excludes archived people and their incident links', () => {
    const g = seedFamily(0);
    g.people.find((p) => p.id === 'rahmat')!.archived = true;
    expect(new Kinship(g).relate('siti', 'rahmat').path).toEqual([]);
    expect(new Kinship(g).relate('siti', 'hasan').path).toEqual([]);
  });
});

describe('whole-family discovery and bounded graph', () => {
  it('ranks exact nicknames first and supports unordered name tokens', () => {
    const people = seedFamily().people.map(summary);
    expect(searchPeople(people, '  KIKI ')[0].id).toBe('rizky');
    expect(searchPeople(people, 'Nurh Siti')[0].id).toBe('siti');
    expect(searchPeople(people, 'Wiratama').length).toBeGreaterThan(5);
    expect(searchPeople(people, 'nothing-found')).toEqual([]);
  });
  it('supports 5,000 people without loading them all into the canvas', () => {
    const f = seedFamily(5000),
      start = performance.now();
    const results = searchPeople(f.people.map(summary), 'Arif');
    expect(results.length).toBeGreaterThan(1);
    const graph = visiblePeople(f, 'hasan', 'descendants', 6, [], 120);
    expect(graph.ids.size).toBeLessThanOrEqual(120);
    expect(graph.truncated).toBe(true);
    const target = 'contoh-4999',
      r = new Kinship(f).relate('hasan', target);
    expect(r.level).toBeLessThan(0);
    expect(r.path.at(-1)).toBe(target);
    expect(performance.now() - start).toBeLessThan(1000);
  });
  it('retains every requested witness node and does not change relationship results on collapse', () => {
    const f = seedFamily(),
      k = new Kinship(f),
      r = k.relate('siti', 'hasan');
    const graph = visiblePeople(f, 'siti', 'nearby', 1, r.path);
    expect(r.path.every((id) => graph.ids.has(id))).toBe(true);
    expect(k.relate('siti', 'hasan')).toEqual(r);
  });
});
