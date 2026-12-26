import { describe, expect, it } from 'vitest';
import { performance } from 'node:perf_hooks';
import { graphDepth, Kinship, searchPeople, visiblePeople } from '../src/lib/kinship';
import { seedFamily } from '../src/lib/seed';
import { translate } from '../src/lib/i18n';
import { summary } from '../src/lib/types';

describe('directional Indonesian kinship', () => {
  const f = seedFamily(0),
    k = new Kinship(f);
  it('names direct relatives, reverses levels, and ignores ages', () => {
    expect(k.relate('siti', 'rahmat')).toMatchObject({ label: 'Ayah', level: 1 });
    expect(k.relate('rahmat', 'siti')).toMatchObject({ label: 'Putri', level: -1 });
    expect(k.relate('siti', 'budi')).toMatchObject({ label: 'Paman', level: 1 });
    expect(k.relate('budi', 'siti')).toMatchObject({ label: 'Keponakan perempuan', level: -1 });
    expect(k.relate('siti', 'rizky')).toMatchObject({ label: 'Saudara kandung', level: 0 });
    expect(k.relate('siti', 'rani')).toMatchObject({ label: 'Sepupu pertama', level: 0 });
    expect(k.relate('siti', 'hasan')).toMatchObject({ label: 'Leluhur 5 generasi', level: 5 });
    expect(k.relate('hasan', 'siti').level).toBe(-5);
  });
  it('names nieces and nephews using the relative’s gender in both languages', () => {
    for (const [id, indonesian, english] of [
      ['siti', 'Keponakan perempuan', 'Niece'],
      ['rizky', 'Keponakan laki-laki', 'Nephew'],
    ]) {
      const relation = k.relate('budi', id);
      expect(relation).toMatchObject({ label: indonesian, level: -1 });
      expect(translate(relation.label, 'en')).toBe(english);
      expect(translate(relation.label, 'id')).toBe(indonesian);
      expect(k.relate(id, 'budi').label).toBe('Paman');
    }
    const unknown = seedFamily(0);
    unknown.people.find((p) => p.id === 'rizky')!.gender = 'unknown';
    expect(new Kinship(unknown).relate('budi', 'rizky').label).toBe('Keponakan');
    expect(translate('Keponakan', 'en')).toBe('Niece / nephew');
  });
  it('names in-laws directionally while retaining the witness and unknown generation', () => {
    for (const [from, to, label, english] of [
      ['adi', 'rahmat', 'Ayah mertua', 'Father-in-law'],
      ['adi', 'sri', 'Ibu mertua', 'Mother-in-law'],
      ['rahmat', 'adi', 'Menantu laki-laki', 'Son-in-law'],
      ['rizky', 'adi', 'Ipar laki-laki', 'Brother-in-law'],
      ['adi', 'rizky', 'Ipar laki-laki', 'Brother-in-law'],
    ]) {
      const relation = k.relate(from, to);
      expect(relation).toMatchObject({ label, level: null, levels: [] });
      expect(relation.path[0]).toBe(from);
      expect(relation.path.at(-1)).toBe(to);
      expect(translate(label, 'en')).toBe(english);
    }
    const g = seedFamily(0);
    g.people.find((p) => p.id === 'adi')!.gender = 'female';
    expect(new Kinship(g).relate('rizky', 'adi').label).toBe('Ipar perempuan');
    g.people.find((p) => p.id === 'adi')!.gender = 'unknown';
    expect(new Kinship(g).relate('rizky', 'adi').label).toBe('Ipar');
    g.partners.find((p) => p.a === 'siti' || p.b === 'siti')!.former = true;
    expect(new Kinship(g).relate('adi', 'rahmat').label).toContain('mantan pasangan');
  });
  it('does not invent a generation for a spouse', () => {
    expect(k.relate('siti', 'adi')).toMatchObject({ label: 'Pasangan', level: null, levels: [] });
    expect(k.relate('siti', 'siti')).toMatchObject({ label: 'Titik awal', level: 0 });
    expect(k.relate('siti', 'missing').path).toEqual([]);
  });
  it('preserves different valid levels through repeated ancestry', () => {
    const g = seedFamily(0);
    // Siti is descended from Ahmad via Rahmat and, in this synthetic fixture,
    // directly as well. Two disjoint valid ancestor routes have different lengths.
    g.parents.push({ id: 'alternative', parent: 'ahmad', child: 'siti', type: 'biological' });
    const r = new Kinship(g).relate('siti', 'ahmad');
    expect(r.levels).toEqual([2, 1]);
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
  it('a traced path adds only its own people and hides nobody', () => {
    const f = seedFamily(0),
      path = new Kinship(f).relate('siti', 'hasan').path;
    for (const mode of ['nearby', 'ancestors', 'descendants'])
      for (const depth of [0, 1, 2, 3]) {
        const plain = visiblePeople(f, 'siti', mode, depth).ids;
        expect(visiblePeople(f, 'siti', mode, depth, path).ids).toEqual(
          new Set([...plain, ...path]),
        );
      }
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

it('reuses one fallback traversal for thousands of guardian-linked members', () => {
  const family = seedFamily(0);
  const prototype = family.people[0];
  family.people = Array.from({ length: 5000 }, (_, i) => ({
    ...prototype,
    id: `member-${i}`,
    archived: false,
  }));
  family.parents = family.people.slice(1).map((person, index) => ({
    id: `link-${index}`,
    parent: 'member-0',
    child: person.id,
    type: 'guardian' as const,
  }));
  family.partners = [];
  let traversals = 0;
  const iterator = family.parents[Symbol.iterator].bind(family.parents);
  family.parents[Symbol.iterator] = () => {
    traversals++;
    return iterator();
  };
  const kinship = new Kinship(family);
  for (const person of family.people.slice(1))
    expect(kinship.relate('member-0', person.id)).toMatchObject({
      label: 'Anak asuh',
      path: ['member-0', person.id],
    });
  expect(traversals).toBe(2); // Constructor and one reusable adjacency build.
});

it('names every lineage combination within two ancestral generations in both languages', () => {
  // For each direction, create two branches meeting at a common ancestor.
  const expected = [
    [0, 1, 'Son'],
    [0, 2, 'Grandson'],
    [1, 0, 'Father'],
    [2, 0, 'Grandfather'],
    [1, 1, 'Sibling (parent information incomplete)'],
    [2, 1, 'Uncle'],
    [1, 2, 'Nephew'],
    [2, 2, 'First cousin'],
    [3, 1, 'Great-uncle'],
    [1, 3, 'Great-nephew'],
    [3, 2, 'First cousin once removed'],
    [2, 3, 'First cousin once removed'],
    [4, 2, 'First cousin twice removed'],
    [2, 4, 'First cousin twice removed'],
  ] as const;
  for (const [up, down, english] of expected) {
    const family = seedFamily(0),
      prototype = family.people[0];
    family.people = [];
    family.parents = [];
    family.partners = [];
    const add = (id: string) =>
      family.people.push({ ...prototype, id, gender: 'male', archived: false });
    add('ancestor');
    const branch = (prefix: string, count: number) => {
      let parent = 'ancestor';
      for (let i = 0; i < count; i++) {
        const child = `${prefix}-${i}`;
        add(child);
        family.parents.push({ id: child, parent, child, type: 'biological' });
        parent = child;
      }
      return parent;
    };
    const a = branch('a', up),
      b = branch('b', down);
    const relation = new Kinship(family).relate(a, b);
    expect(relation.level).toBe(up - down);
    expect(translate(relation.label, 'en')).toBe(english);
    expect(translate(relation.label, 'id')).toBe(relation.label);
    expect(relation.label).not.toContain(' → ');
  }
});
it('names grandparent, grandchild, step and cousin affinity paths in both languages', () => {
  const cases = [
    ['orang tua', 'pasangan', 'anak'],
    ['anak', 'pasangan', 'orang tua'],
    ['orang tua', 'orang tua', 'orang tua', 'anak', 'pasangan'],
    ['pasangan', 'orang tua', 'orang tua', 'orang tua', 'anak'],
    ['orang tua', 'anak', 'anak', 'anak', 'pasangan'],
    ['pasangan', 'orang tua', 'anak', 'anak', 'anak'],
    ['pasangan', 'orang tua', 'orang tua'],
    ['anak', 'anak', 'pasangan'],
    ['orang tua', 'orang tua', 'pasangan'],
    ['orang tua', 'pasangan', 'orang tua'],
    ['pasangan', 'anak', 'anak'],
    ['anak', 'pasangan', 'anak'],
    ['orang tua', 'orang tua', 'anak', 'anak', 'pasangan'],
    ['pasangan', 'orang tua', 'orang tua', 'anak', 'anak'],
    ['pasangan', 'orang tua', 'anak', 'pasangan'],
  ];
  for (const steps of cases)
    for (const gender of ['male', 'female', 'unknown'] as const) {
      const family = seedFamily(0),
        prototype = family.people[0];
      family.people = Array.from({ length: steps.length + 1 }, (_, i) => ({
        ...prototype,
        id: `p${i}`,
        gender,
        archived: false,
      }));
      family.parents = [];
      family.partners = [];
      steps.forEach((step, i) => {
        if (step === 'pasangan')
          family.partners.push({ id: `e${i}`, a: `p${i}`, b: `p${i + 1}`, former: false });
        else
          family.parents.push({
            id: `e${i}`,
            parent: `p${step === 'anak' ? i : i + 1}`,
            child: `p${step === 'anak' ? i + 1 : i}`,
            type: 'biological',
          });
      });
      const relation = new Kinship(family).relate('p0', `p${steps.length}`);
      expect(relation.level).toBeNull();
      expect(relation.steps).toEqual(steps);
      expect(relation.label).not.toContain(' → ');
      expect(translate(relation.label, 'en')).not.toBe(relation.label);
      expect(translate(relation.label, 'id')).toBe(relation.label);
    }
});

it('puts a recorded parent or spouse before a more distant blood relation', () => {
  const adopted = seedFamily(0);
  adopted.parents.push({ id: 'adopted', parent: 'budi', child: 'siti', type: 'adoptive' });
  const k = new Kinship(adopted);
  expect(k.relate('siti', 'budi')).toMatchObject({ label: 'Ayah (melalui adopsi)', level: 1 });
  expect(k.relate('budi', 'siti')).toMatchObject({ label: 'Putri (melalui adopsi)', level: -1 });
  const married = seedFamily(0);
  expect(new Kinship(married).relate('siti', 'rani').label).toBe('Sepupu pertama');
  married.partners.push({ id: 'cousins', a: 'rani', b: 'siti', former: false });
  const wed = new Kinship(married);
  expect(wed.relate('siti', 'rani')).toMatchObject({ label: 'Pasangan', path: ['siti', 'rani'] });
  expect(wed.relate('rani', 'siti').steps).toEqual(['pasangan']);
  married.partners.at(-1)!.former = true;
  expect(new Kinship(married).relate('siti', 'rani').label).toBe('Sepupu pertama');
});
it('describes siblings by the kind of parent links, not as missing data', () => {
  const label = (change: (family: ReturnType<typeof seedFamily>) => void) => {
    const family = seedFamily(0);
    change(family);
    return new Kinship(family).relate('siti', 'rizky').label;
  };
  const retype =
    (child: string, type: 'adoptive' | 'unspecified') => (f: ReturnType<typeof seedFamily>) => {
      for (const link of f.parents) if (link.child === child) link.type = type;
    };
  expect(label(() => {})).toBe('Saudara kandung');
  expect(label(retype('rizky', 'adoptive'))).toBe('Saudara angkat');
  expect(label(retype('rizky', 'unspecified'))).toBe('Saudara (jenis hubungan belum dicatat)');
  for (const text of ['Saudara angkat', 'Saudara (jenis hubungan belum dicatat)'])
    expect(translate(text, 'en')).not.toBe(text);
});
it('graph depth 0 follows every generation, keeps the member cap, and empty families stay empty', () => {
  expect(['0', '1', '6', '9', null, '', 'x'].map(graphDepth)).toEqual([0, 1, 6, 6, 2, 2, 2]);
  const f = seedFamily(0);
  const line = f.people[0];
  for (let i = 0; i < 12; i++) {
    f.people.push({ ...line, id: `old-${i}`, archived: false });
    f.parents.push({
      id: `old-link-${i}`,
      parent: `old-${i}`,
      child: i ? `old-${i - 1}` : 'hasan',
      type: 'biological',
    });
  }
  expect(visiblePeople(f, 'siti', 'ancestors', 6).ids.has('old-11')).toBe(false);
  const all = visiblePeople(f, 'siti', 'ancestors', 0, ['old-5']);
  expect(all.ids.has('old-11')).toBe(true);
  expect(all.truncated).toBe(false);
  const large = visiblePeople(seedFamily(5000), 'hasan', 'descendants', 0);
  expect(large.ids.size).toBe(120);
  expect(large.truncated).toBe(true);
  f.people = [];
  for (const mode of ['all', 'nearby', 'ancestors'])
    expect(visiblePeople(f, '', mode, 0).ids.size).toBe(0);
  expect(new Kinship(f).relate('', '').path).toEqual([]);
});
