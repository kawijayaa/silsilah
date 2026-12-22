import { expect, it } from 'vitest';
import {
  birthDateKey,
  layoutFullTree,
  CARD_WIDTH,
  CARD_HEIGHT,
  ROW_GAP,
} from '../src/lib/graph-layout';
import { seedFamily } from '../src/lib/seed';
import { summary, type GraphPerson } from '../src/lib/types';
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
    for (let i = 1; i < xs.length; i++)
      expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(CARD_WIDTH);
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
    expect(Math.abs(centre('child') - centre('spouse'))).toBe(CARD_WIDTH + 24);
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
  expect(centre('b') - centre('a')).toBe(CARD_WIDTH + 24);
  expect(positions.get('b-father')!.x - positions.get('a-mother')!.x).toBeGreaterThanOrEqual(
    CARD_WIDTH + 24,
  );
});

it('places a partner’s shallow ancestry directly above them rather than spanning empty generations', () => {
  const data = graph(0);
  const ids = ['ancestor', 'grandparent', 'parent', 'partner-a', 'partner-b', 'other-parent'];
  data.people = ids.map((id, i) => ({ ...data.people[0], id, dob: `${1900 + i * 20}` }));
  data.parents = [
    { id: 'one', parent: 'ancestor', child: 'grandparent', type: 'biological' },
    { id: 'two', parent: 'grandparent', child: 'parent', type: 'biological' },
    { id: 'three', parent: 'parent', child: 'partner-a', type: 'biological' },
    { id: 'four', parent: 'other-parent', child: 'partner-b', type: 'biological' },
  ];
  data.partners = [{ id: 'couple', a: 'partner-a', b: 'partner-b', former: false }];
  const positions = layoutFullTree(data);
  expect(positions.get('partner-a')!.y).toBe(positions.get('partner-b')!.y);
  for (const edge of data.parents) {
    expect(positions.get(edge.child)!.y - positions.get(edge.parent)!.y).toBe(
      CARD_HEIGHT + ROW_GAP,
    );
  }
  // The formerly top-row parent now has only the normal minimum generation gap to their child.
  expect(positions.get('other-parent')!.y).toBe(positions.get('parent')!.y);
});

it('places wards below guardians when their recorded parents are outside the view', () => {
  const data = graph(0);
  data.people = ['guardian', 'ward'].map((id, index) => ({
    ...data.people[0],
    id,
    dob: index ? '2014' : '1987',
  }));
  data.parents = [{ id: 'care', parent: 'guardian', child: 'ward', type: 'guardian' }];
  data.partners = [];
  const positions = layoutFullTree(data);
  expect(positions.get('ward')!.y - positions.get('guardian')!.y).toBe(CARD_HEIGHT + ROW_GAP);
});
it('care relationships cannot flatten valid ancestry by introducing a placement cycle', () => {
  const data = graph(0);
  const before = layoutFullTree(data);
  data.parents.push({ id: 'care-ancestor', parent: 'siti', child: 'hasan', type: 'guardian' });
  const positions = layoutFullTree(data);
  expect(positions.get('hasan')!.y).toBe(before.get('hasan')!.y);
  expect(positions.get('hasan')!.y).toBeLessThan(positions.get('siti')!.y);
});

it('keeps competing spouse ancestry on one row per generation, in order above its children', () => {
  const data = graph(0);
  const ids = ['a', 'b', 'child'];
  const ancestors = ['a-father', 'a-mother', 'b-father', 'b-mother'];
  const grandparents = ancestors.flatMap((id) => [`${id}-father`, `${id}-mother`]);
  data.people = [...ids, ...ancestors, ...grandparents].map((id, index) => ({
    ...data.people[0],
    id,
    dob: `${1900 + index}`,
  }));
  data.partners = [
    { id: 'ab', a: 'a', b: 'b', former: false },
    ...['a', 'b', ...ancestors].map((id) => ({
      id,
      a: `${id}-father`,
      b: `${id}-mother`,
      former: false,
    })),
  ];
  data.parents = [
    ...['a', 'b'].map((parent) => ({
      id: `${parent}-child`,
      parent,
      child: 'child',
      type: 'biological' as const,
    })),
    ...['a', 'b', ...ancestors].flatMap((child) =>
      ['father', 'mother'].map((suffix) => ({
        id: `${child}-${suffix}`,
        parent: `${child}-${suffix}`,
        child,
        type: 'biological' as const,
      })),
    ),
  ];
  const positions = layoutFullTree(data),
    centre = (id: string) => positions.get(id)!.x + CARD_WIDTH / 2;
  const midpoint = (child: string) => (centre(`${child}-father`) + centre(`${child}-mother`)) / 2;
  for (const child of ['a', 'b', ...ancestors])
    expect(positions.get(`${child}-father`)!.y).toBeLessThan(positions.get(child)!.y);
  // Stacking ancestry made lines pass the cards above; one row each, with
  // couples in the same left-to-right order as their children, keeps lines clear.
  expect(new Set(grandparents.map((id) => positions.get(id)!.y)).size).toBe(1);
  expect(new Set(ancestors.map((id) => positions.get(id)!.y)).size).toBe(1);
  const byCentre = [...ancestors].sort((x, y) => centre(x) - centre(y));
  expect([...byCentre].sort((x, y) => midpoint(x) - midpoint(y))).toEqual(byCentre);
  for (const a of data.people)
    for (const b of data.people) {
      if (a.id === b.id) continue;
      const ap = positions.get(a.id)!,
        bp = positions.get(b.id)!;
      if (ap.y === bp.y) expect(Math.abs(ap.x - bp.x)).toBeGreaterThanOrEqual(CARD_WIDTH);
    }
});

it('keeps married siblings in one ordered cohort despite their spouses’ separate ancestries', () => {
  const data = graph(0);
  const siblings = ['older', 'middle', 'younger'];
  const ids = [
    'father',
    'mother',
    ...siblings,
    ...siblings.flatMap((id) => [`${id}-spouse`, `${id}-inlaw-a`, `${id}-inlaw-b`, `${id}-child`]),
    'other',
    'other-parent',
    'other-child',
  ];
  data.people = ids.map((id, index) => ({ ...data.people[0], id, dob: `${1900 + index}` }));
  data.partners = [
    { id: 'parents', a: 'father', b: 'mother', former: false },
    ...siblings.flatMap((id) => [
      { id: `${id}-couple`, a: `${id}-spouse`, b: id, former: false },
      { id: `${id}-inlaws`, a: `${id}-inlaw-a`, b: `${id}-inlaw-b`, former: false },
    ]),
  ];
  // Spouse ancestry appears first, as it can after importing JSON or editing a family.
  data.parents = [
    ...siblings.flatMap((id) =>
      ['a', 'b'].map((suffix) => ({
        id: `${id}-${suffix}`,
        parent: `${id}-inlaw-${suffix}`,
        child: `${id}-spouse`,
        type: 'biological' as const,
      })),
    ),
    ...siblings.flatMap((child) =>
      ['father', 'mother'].map((parent) => ({
        id: `${parent}-${child}`,
        parent,
        child,
        type: 'biological' as const,
      })),
    ),
    ...siblings.map((parent) => ({
      id: `${parent}-child`,
      parent,
      child: `${parent}-child`,
      type: 'biological' as const,
    })),
    { id: 'other-parent', parent: 'other-parent', child: 'other', type: 'biological' as const },
    { id: 'other-child', parent: 'other', child: 'other-child', type: 'biological' as const },
  ];
  const positions = layoutFullTree(data);
  const siblingY = positions.get('older')!.y;
  for (const sibling of siblings) {
    expect(positions.get(sibling)!.y).toBe(siblingY);
    expect(positions.get(`${sibling}-spouse`)!.y).toBe(siblingY);
    expect(Math.abs(positions.get(sibling)!.x - positions.get(`${sibling}-spouse`)!.x)).toBe(
      CARD_WIDTH + 24,
    );
  }
  const orderedRow = data.people
    .filter((person) => positions.get(person.id)!.y === siblingY)
    .sort((a, b) => positions.get(a.id)!.x - positions.get(b.id)!.x)
    .map((person) => person.id);
  const familyIds = siblings.flatMap((id) => [id, `${id}-spouse`]);
  const start = orderedRow.findIndex((id) => familyIds.includes(id));
  expect(orderedRow.slice(start, start + familyIds.length)).toEqual(familyIds);
  expect(layoutFullTree({ ...data, parents: [...data.parents].reverse() })).toEqual(positions);
});

it('keeps a childless sibling beside a married sibling whose spouse has deeper ancestry', () => {
  const data = graph(0);
  const dates: Record<string, string> = {
    father: '1940',
    mother: '1942',
    older: '1965',
    younger: '1968',
    spouse: '1966',
    child: '1990',
    'spouse-parent': '1941',
    'spouse-grandparent': '1910',
    'spouse-great-grandparent': '1880',
  };
  data.people = Object.entries(dates).map(([id, dob]) => ({ ...data.people[0], id, dob }));
  data.partners = [
    { id: 'parents', a: 'father', b: 'mother', former: false },
    { id: 'couple', a: 'older', b: 'spouse', former: false },
  ];
  const links = [
    ['father', 'older'],
    ['mother', 'older'],
    ['father', 'younger'],
    ['mother', 'younger'],
    ['older', 'child'],
    ['spouse', 'child'],
    ['spouse-parent', 'spouse'],
    ['spouse-grandparent', 'spouse-parent'],
    ['spouse-great-grandparent', 'spouse-grandparent'],
  ];
  data.parents = links.map(([parent, child]) => ({
    id: `${parent}-${child}`,
    parent,
    child,
    type: 'biological' as const,
  }));
  const positions = layoutFullTree(data);
  expect(positions.get('younger')!.y).toBe(positions.get('older')!.y);
  expect(positions.get('younger')!.x - positions.get('spouse')!.x).toBe(CARD_WIDTH + 24);
  expect(positions.get('spouse')!.y).toBe(positions.get('older')!.y);
  for (const link of data.parents)
    expect(positions.get(link.parent)!.y).toBeLessThan(positions.get(link.child)!.y);
});

it('seats unpartnered co-parents together and keeps every parent line within one row', () => {
  const data = graph(0);
  const ids = [
    ['barmana', ''],
    ['hassanah', ''],
    ['raden', '1912'],
    ['mardiah', '1918'],
    ['made-father', '1880'],
    ['made-mother', '1882'],
    ['made-grandfather', '1850'],
    ['made-grandmother', '1852'],
    ['rini', '1947'],
    ['rap', ''],
    ['made', '1938'],
    ['nafiah', '1941'],
    ['abdul', '1946'],
    ['susi', '1965'],
    ['susi-brother', '1963'],
    ['brother-wife', '1964'],
    ['yudha', '1965'],
    ['iman', '1968'],
    ['grandchild', '1990'],
  ];
  data.people = ids.map(([id, dob]) => ({ ...data.people[0], id, dob }));
  const link = (parent: string, child: string) => ({
    id: `${parent}-${child}`,
    parent,
    child,
    type: 'biological' as const,
  });
  data.parents = [
    // Rini's parents have no partnership on record.
    link('barmana', 'rini'),
    link('hassanah', 'rini'),
    ...['nafiah', 'abdul'].flatMap((child) => [link('raden', child), link('mardiah', child)]),
    link('made-grandfather', 'made-father'),
    link('made-grandmother', 'made-father'),
    link('made-father', 'made'),
    link('made-mother', 'made'),
    ...['susi', 'susi-brother'].flatMap((child) => [link('rini', child), link('rap', child)]),
    ...['yudha', 'iman'].flatMap((child) => [link('made', child), link('nafiah', child)]),
    link('susi', 'grandchild'),
    link('yudha', 'grandchild'),
  ];
  data.partners = [
    ['raden', 'mardiah'],
    ['made-grandfather', 'made-grandmother'],
    ['made-father', 'made-mother'],
    ['rini', 'rap'],
    ['made', 'nafiah'],
    ['susi', 'yudha'],
    ['susi-brother', 'brother-wife'],
  ].map(([a, b]) => ({ id: `${a}+${b}`, a, b, former: false }));
  const positions = layoutFullTree(data, data.parents, 'yudha');
  const rows = [...new Set([...positions.values()].map((point) => point.y))].sort((a, b) => a - b);
  const row = (id: string) => rows.indexOf(positions.get(id)!.y);
  expect(row('barmana')).toBe(row('hassanah'));
  expect(Math.abs(positions.get('barmana')!.x - positions.get('hassanah')!.x)).toBe(
    CARD_WIDTH + 24,
  );
  for (const edge of data.parents) expect(row(edge.child) - row(edge.parent), edge.id).toBe(1);
});

/** Lineages that start at different depths and marry across them, like real families. */
function randomFamily(seed: number) {
  let state = seed;
  const random = (max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % max;
  };
  const people: { id: string; dob: string }[] = [];
  const parents: { id: string; parent: string; child: string; type: 'biological' }[] = [];
  const partners: { id: string; a: string; b: string; former: boolean }[] = [];
  const add = (gen: number) => {
    const id = `p${people.length}`;
    people.push({ id, dob: random(5) ? String(1850 + gen * 28 + random(15)) : '' });
    return id;
  };
  // Lineages start at different depths, so marriages join unequal ancestry.
  let generation: string[] = [];
  for (let g = 0; g < 5; g++) {
    for (let f = 0, n = 1 + random(3); f < n; f++) generation.push(add(g));
    const next: string[] = [];
    const pool = [...generation];
    while (pool.length) {
      const a = pool.splice(random(pool.length), 1)[0];
      const b = random(4) ? add(g) : pool.length ? pool.splice(random(pool.length), 1)[0] : add(g);
      if (random(5)) partners.push({ id: `${a}+${b}`, a, b, former: false });
      for (let k = 0, kids = random(4); k < kids; k++) {
        const child = add(g + 1);
        next.push(child);
        parents.push({ id: `${a}>${child}`, parent: a, child, type: 'biological' });
        if (random(6)) parents.push({ id: `${b}>${child}`, parent: b, child, type: 'biological' });
      }
    }
    // Some children marry a generation down.
    if (next.length > 3 && random(2)) generation = next.slice(0, next.length - 1);
    else generation = next;
    if (generation.length > 40) generation = generation.slice(0, 40);
  }
  return {
    people: people.map((p) => ({
      ...p,
      name: p.id,
      nickname: '',
      residence: '',
      gender: 'unknown',
      deceased: false,
      hasPhoto: false,
      version: 1,
      generation: '',
      level: null,
      levels: [],
    })) as GraphPerson[],
    parents,
    partners,
  };
}
it('keeps parent lines within one row across random families with uneven ancestry', () => {
  let links = 0,
    skipped = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const family = randomFamily(seed);
    const positions = layoutFullTree(family, family.parents, family.people.at(-1)!.id);
    const rows = [...new Set([...positions.values()].map((point) => point.y))].sort(
      (a, b) => a - b,
    );
    const row = (id: string) => rows.indexOf(positions.get(id)!.y);
    for (const edge of family.parents) {
      links++;
      expect(row(edge.child)).toBeGreaterThan(row(edge.parent));
      if (row(edge.child) - row(edge.parent) > 1) skipped++;
    }
  }
  // Stacked rows within a generation used to make about half of these lines pass cards.
  expect(skipped / links).toBeLessThan(0.01);
});

it('places the man left of the woman in a couple, keeping remarriage chains adjacent', () => {
  const data = graph(0);
  const person = (id: string, dob: string, gender: 'male' | 'female' | 'unknown') => ({
    ...data.people[0],
    id,
    dob,
    gender,
  });
  data.people = [
    // The wife is older, so birthday order alone would put her first.
    person('wife', '1950', 'female'),
    person('husband', '1955', 'male'),
    person('child', '1980', 'unknown'),
    // A woman with two husbands stays between them.
    person('first-husband', '1940', 'male'),
    person('remarried', '1945', 'female'),
    person('second-husband', '1950', 'male'),
    // Without recorded genders the older partner stays first.
    person('older', '1930', 'unknown'),
    person('younger', '1935', 'unknown'),
  ];
  data.parents = ['wife', 'husband'].map((parent) => ({
    id: `${parent}-child`,
    parent,
    child: 'child',
    type: 'biological' as const,
  }));
  data.partners = [
    ['wife', 'husband'],
    ['first-husband', 'remarried'],
    ['remarried', 'second-husband'],
    ['older', 'younger'],
  ].map(([a, b]) => ({ id: `${a}+${b}`, a, b, former: a === 'first-husband' }));
  const positions = layoutFullTree(data, data.parents, 'child');
  const x = (id: string) => positions.get(id)!.x;
  expect(x('husband')).toBeLessThan(x('wife'));
  expect(x('first-husband')).toBeLessThan(x('remarried'));
  expect(x('remarried')).toBeLessThan(x('second-husband'));
  expect(x('older')).toBeLessThan(x('younger'));
});
