import { expect, test } from 'vitest';
import { layoutFullTree, CARD_WIDTH, CARD_HEIGHT, ROW_GAP } from '../src/lib/graph-layout';
import { referenceLayoutPriority } from '../src/lib/graph-priority';
import { seedFamily } from '../src/lib/seed';
import { summary } from '../src/lib/types';
import { demoFamily } from '../src/lib/demo-family';
import type { GraphResult, LinkType } from '../src/lib/types';

type LayoutGraph = Pick<GraphResult, 'people' | 'parents' | 'partners'>;

function smallGraph(
  dates: Record<string, string>,
  links: [string, string, LinkType?][] = [],
  couples: [string, string, boolean?][] = [],
): LayoutGraph {
  const template = fixture().people[0];
  return {
    people: Object.entries(dates).map(([id, dob]) => ({ ...template, id, dob })),
    parents: links.map(([parent, child, type = 'biological'], index) => ({
      id: `parent-${index}`,
      parent,
      child,
      type,
    })),
    partners: couples.map(([a, b, former = false], index) => ({
      id: `couple-${index}`,
      a,
      b,
      former,
    })),
  };
}

function expectReadable(graph: LayoutGraph, reference?: string) {
  const positions = layoutFullTree(graph, graph.parents, reference);
  expect(positions.size).toBe(graph.people.length);
  if (reference && positions.has(reference)) expect(positions.get(reference)!.x).toBe(0);
  for (const point of positions.values()) {
    expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true);
  }
  for (const edge of graph.parents.filter((edge) => edge.type !== 'guardian')) {
    if (positions.has(edge.parent) && positions.has(edge.child))
      expect(positions.get(edge.parent)!.y, edge.id).toBeLessThan(positions.get(edge.child)!.y);
  }
  const rows = new Map<number, number[]>();
  for (const point of positions.values()) {
    const xs = rows.get(point.y) || [];
    xs.push(point.x);
    rows.set(point.y, xs);
  }
  const ys = [...rows.keys()].sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i++)
    expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(CARD_HEIGHT + ROW_GAP);
  for (const xs of rows.values()) {
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++)
      expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(CARD_WIDTH + 24 - 0.001);
  }
  const reversed = {
    people: [...graph.people].reverse(),
    parents: [...graph.parents].reverse(),
    partners: [...graph.partners].reverse().map((edge) => ({ ...edge, a: edge.b, b: edge.a })),
  };
  const reordered = layoutFullTree(reversed, reversed.parents, reference);
  for (const [id, point] of positions) {
    expect(reordered.get(id)!.x, id).toBeCloseTo(point.x, 6);
    expect(reordered.get(id)!.y, id).toBe(point.y);
  }
  return positions;
}

function fixture() {
  const template = seedFamily(0).people[0];
  const ids = [
    'a-father',
    'a-mother',
    'b-father',
    'b-mother',
    'a-older',
    'a-reference',
    'a-younger',
    'b-older',
    'b-reference',
    'b-younger',
    'child',
    'unconnected',
  ];
  const people = ids.map((id, index) => ({
    ...summary({
      ...template,
      id,
      dob: id.endsWith('older')
        ? '1970'
        : id.endsWith('younger')
          ? '1980'
          : id.endsWith('reference')
            ? '1975'
            : id === 'child'
              ? '2000'
              : String(1940 + index),
    }),
    generation: '',
    level: null,
    levels: [],
  }));
  const parents = ['a', 'b'].flatMap((family) =>
    ['older', 'reference', 'younger'].flatMap((member) =>
      ['father', 'mother'].map((parent) => ({
        id: `${family}-${member}-${parent}`,
        parent: `${family}-${parent}`,
        child: `${family}-${member}`,
        type: 'biological' as const,
      })),
    ),
  );
  parents.push(
    ...['a-reference', 'b-reference'].map((parent) => ({
      id: `${parent}-child`,
      parent,
      child: 'child',
      type: 'biological' as const,
    })),
  );
  const partners = ['a', 'b'].map((family) => ({
    id: family,
    a: `${family}-father`,
    b: `${family}-mother`,
    former: false,
  }));
  partners.push({ id: 'reference-couple', a: 'a-reference', b: 'b-reference', former: false });
  return { people, parents, partners };
}

test('reference lineage outranks in-laws and unrelated members without all-pairs searches', () => {
  const graph = fixture();
  const weights = referenceLayoutPriority(graph, 'a-reference');
  expect(weights.get('a-reference')).toBeGreaterThan(weights.get('a-father')!);
  expect(weights.get('a-father')).toBeGreaterThan(weights.get('a-older')!);
  expect(weights.get('a-older')).toBeGreaterThan(weights.get('b-father')!);
  expect(weights.get('child')).toBeGreaterThan(weights.get('unconnected')!);
  expect(referenceLayoutPriority(graph, 'missing').size).toBe(0);
});

test('switching reference gives their birth-family sibling group placement priority', () => {
  const graph = fixture();
  const layouts = ['a', 'b'].map((family) => {
    const reference = `${family}-reference`;
    const positions = layoutFullTree(graph, graph.parents, reference);
    expect(positions.get(reference)!.x).toBe(0);
    expect(layoutFullTree(graph, graph.parents, reference)).toEqual(positions);
    const familyMembers = [
      `${family}-older`,
      `${family}-reference`,
      `${family}-younger`,
      `${family === 'a' ? 'b' : 'a'}-reference`,
    ];
    const y = positions.get(reference)!.y;
    for (const id of familyMembers) expect(positions.get(id)!.y).toBe(y);
    const row = graph.people
      .filter((person) => positions.get(person.id)!.y === y)
      .sort((a, b) => positions.get(a.id)!.x - positions.get(b.id)!.x)
      .map((person) => person.id);
    const start = row.findIndex((id) => familyMembers.includes(id));
    expect(new Set(row.slice(start, start + familyMembers.length))).toEqual(new Set(familyMembers));
    expect(positions.get(`${family}-older`)!.x).toBeLessThan(positions.get(reference)!.x);
    expect(positions.get(reference)!.x).toBeLessThan(positions.get(`${family}-younger`)!.x);
    for (const edge of graph.parents)
      expect(positions.get(edge.parent)!.y).toBeLessThan(positions.get(edge.child)!.y);
    const otherFamily = family === 'a' ? 'b' : 'a';
    expect(positions.get(`${family}-father`)!.y).toBeGreaterThanOrEqual(
      positions.get(`${otherFamily}-father`)!.y,
    );
    return positions;
  });
  expect(layouts[0]).not.toEqual(layouts[1]);
});

test('reference layouts remain collision-free and fast for the realistic extended family', () => {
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
  for (const reference of ['siti', 'adi', 'naufal']) {
    const started = performance.now();
    const positions = layoutFullTree(graph, graph.parents, reference);
    expect(performance.now() - started).toBeLessThan(500);
    expect(positions.size).toBe(graph.people.length);
    for (const edge of graph.parents.filter((edge) => edge.type !== 'guardian'))
      expect(positions.get(edge.parent)!.y).toBeLessThan(positions.get(edge.child)!.y);
    const rows = new Map<number, number[]>();
    for (const position of positions.values()) {
      const row = rows.get(position.y) || [];
      row.push(position.x);
      rows.set(position.y, row);
    }
    const ys = [...rows.keys()].sort((a, b) => a - b);
    for (let index = 1; index < ys.length; index++)
      expect(ys[index] - ys[index - 1]).toBeGreaterThanOrEqual(CARD_HEIGHT);
    for (const xs of rows.values()) {
      xs.sort((a, b) => a - b);
      for (let index = 1; index < xs.length; index++)
        expect(xs[index] - xs[index - 1]).toBeGreaterThanOrEqual(CARD_WIDTH - 0.001);
    }
  }
});

test('reference layout stays within the existing 5,000-member layout budget', () => {
  const family = seedFamily(4978);
  const graph = {
    ...family,
    people: family.people.map((person) => ({
      ...summary(person),
      generation: '',
      level: null,
      levels: [],
    })),
  };
  const started = performance.now();
  const positions = layoutFullTree(graph, graph.parents, 'siti');
  expect(performance.now() - started).toBeLessThan(500);
  expect(positions.size).toBe(5000);
  expect(positions.get('siti')!.x).toBe(0);
});

test.each<LinkType>(['biological', 'adoptive', 'unspecified'])(
  '%s siblings sort by their own birthdays, including unknown dates and much older spouses',
  (type) => {
    const graph = smallGraph(
      {
        parent: '1940',
        older: '1970',
        reference: '1975',
        younger: '1980',
        unknown: '',
        'older-spouse': '1972',
        'younger-spouse': '1955',
        'unknown-spouse': '1960',
      },
      ['older', 'reference', 'younger', 'unknown'].map((id) => ['parent', id, type]),
      [
        ['older', 'older-spouse'],
        ['younger', 'younger-spouse'],
        ['unknown', 'unknown-spouse'],
      ],
    );
    const positions = expectReadable(graph, 'reference');
    const siblings = ['older', 'reference', 'younger', 'unknown'];
    for (let i = 1; i < siblings.length; i++) {
      expect(positions.get(siblings[i - 1])!.x).toBeLessThan(positions.get(siblings[i])!.x);
      expect(positions.get(siblings[i])!.y).toBe(positions.get('reference')!.y);
    }
  },
);

test('children stay in birthday order when their spouses have differently ordered descendants', () => {
  const graph = smallGraph(
    {
      reference: '1940',
      older: '1970',
      younger: '1980',
      'older-spouse': '1971',
      'younger-spouse': '1981',
      'older-child': '2010',
      'younger-child': '2000',
    },
    [
      ['reference', 'older'],
      ['reference', 'younger'],
      ['older', 'older-child'],
      ['older-spouse', 'older-child'],
      ['younger', 'younger-child'],
      ['younger-spouse', 'younger-child'],
    ],
    [
      ['older', 'older-spouse'],
      ['younger', 'younger-spouse'],
    ],
  );
  const positions = expectReadable(graph, 'reference');
  expect(positions.get('older')!.x).toBeLessThan(positions.get('younger')!.x);
  expect(positions.get('older')!.y).toBe(positions.get('younger')!.y);
});

test('half-siblings and adopted siblings share a readable cohort around their common parent', () => {
  const graph = smallGraph(
    {
      father: '1940',
      'mother-a': '1942',
      'mother-b': '1944',
      older: '1970',
      reference: '1975',
      younger: '1980',
      adopted: '1985',
    },
    [
      ['father', 'older'],
      ['mother-a', 'older'],
      ['father', 'reference'],
      ['mother-a', 'reference'],
      ['father', 'younger'],
      ['mother-b', 'younger'],
      ['father', 'adopted', 'adoptive'],
    ],
    [
      ['father', 'mother-a', true],
      ['father', 'mother-b'],
    ],
  );
  const positions = expectReadable(graph, 'reference');
  for (const id of ['older', 'younger', 'adopted'])
    expect(positions.get(id)!.y).toBe(positions.get('reference')!.y);
  expect(positions.get('older')!.x).toBeLessThan(positions.get('reference')!.x);
  expect(positions.get('reference')!.x).toBeLessThan(positions.get('younger')!.x);
  expect(positions.get('younger')!.x).toBeLessThan(positions.get('adopted')!.x);
});

test('half-siblings from both unpartnered parents stay around the reference in birthday order', () => {
  const graph = smallGraph(
    {
      father: '1940',
      mother: '1942',
      'paternal-older': '1960',
      'maternal-older': '1965',
      reference: '1970',
      'paternal-younger': '1975',
      'maternal-younger': '1980',
    },
    [
      ['father', 'reference'],
      ['mother', 'reference'],
      ['father', 'paternal-older'],
      ['mother', 'maternal-older'],
      ['father', 'paternal-younger'],
      ['mother', 'maternal-younger'],
    ],
  );
  const positions = expectReadable(graph, 'reference');
  const ids = [
    'paternal-older',
    'maternal-older',
    'reference',
    'paternal-younger',
    'maternal-younger',
  ];
  for (let i = 1; i < ids.length; i++) {
    expect(positions.get(ids[i])!.y).toBe(positions.get(ids[0])!.y);
    expect(positions.get(ids[i - 1])!.x).toBeLessThan(positions.get(ids[i])!.x);
    expect(positions.get(ids[i])!.x - positions.get(ids[i - 1])!.x).toBeCloseTo(CARD_WIDTH + 24);
  }
});

test('multiple biological and adoptive parent families remain above a reference child', () => {
  const graph = smallGraph(
    {
      bio1: '1940',
      bio2: '1942',
      adopt1: '1950',
      adopt2: '1952',
      reference: '1980',
      sibling: '1985',
      guardian: '1960',
    },
    [
      ['bio1', 'reference'],
      ['bio2', 'reference'],
      ['adopt1', 'reference', 'adoptive'],
      ['adopt2', 'reference', 'adoptive'],
      ['adopt1', 'sibling', 'adoptive'],
      ['adopt2', 'sibling', 'adoptive'],
      ['guardian', 'reference', 'guardian'],
    ],
    [
      ['bio1', 'bio2'],
      ['adopt1', 'adopt2'],
    ],
  );
  const positions = expectReadable(graph, 'reference');
  expect(positions.get('sibling')!.y).toBe(positions.get('reference')!.y);
  expect(positions.get('sibling')!.x).toBeGreaterThan(positions.get('reference')!.x);
});

test.each([0, 1, 2, 3, 8])('%i partners and their children remain visible and ordered', (count) => {
  const dates: Record<string, string> = { reference: '1970' };
  const links: [string, string, LinkType?][] = [];
  const couples: [string, string, boolean?][] = [];
  for (let i = 0; i < count; i++) {
    dates[`spouse-${i}`] = String(1960 + i);
    dates[`child-${i}`] = String(1990 + i);
    dates[`inlaw-${i}`] = '1940';
    couples.push(['reference', `spouse-${i}`, i !== count - 1]);
    links.push(
      ['reference', `child-${i}`],
      [`spouse-${i}`, `child-${i}`],
      [`inlaw-${i}`, `spouse-${i}`],
    );
  }
  const graph = smallGraph(dates, links, couples);
  const positions = expectReadable(graph, 'reference');
  for (let i = 0; i < count; i++)
    expect(positions.get(`spouse-${i}`)!.y).toBe(positions.get('reference')!.y);
  if (count === 2) {
    const x = positions.get('reference')!.x;
    expect((positions.get('spouse-0')!.x - x) * (positions.get('spouse-1')!.x - x)).toBeLessThan(0);
  }
  if (count > 2) {
    const ordered = ['reference', ...Array.from({ length: count }, (_, i) => `spouse-${i}`)].sort(
      (a, b) => positions.get(a)!.x - positions.get(b)!.x,
    );
    expect(ordered.indexOf('reference')).toBe(Math.floor(ordered.length / 2));
  }
  for (let i = 1; i < count; i++)
    expect(positions.get(`child-${i - 1}`)!.x).toBeLessThan(positions.get(`child-${i}`)!.x);
});

test('guardian-only placement handles several wards and ignores mixed ancestry cycles', () => {
  const graph = smallGraph(
    { reference: '1960', guardian: '1940', ward1: '1990', ward2: '1995', parent: '1930' },
    [
      ['guardian', 'reference', 'guardian'],
      ['reference', 'ward1', 'guardian'],
      ['reference', 'ward2', 'guardian'],
      ['parent', 'reference'],
      ['ward1', 'parent', 'guardian'],
    ],
  );
  const positions = expectReadable(graph, 'reference');
  for (const id of ['ward1', 'ward2'])
    expect(positions.get(id)!.y).toBeGreaterThan(positions.get('reference')!.y);
  expect(positions.get('ward1')!.x).toBeLessThan(positions.get('ward2')!.x);
});

test('inter-generation partnerships fall back without flattening a valid lineage', () => {
  const graph = smallGraph(
    { ancestor: '1900', parent: '1930', reference: '1960', spouse: '1935', sibling: '1965' },
    [
      ['ancestor', 'parent'],
      ['parent', 'reference'],
      ['parent', 'sibling'],
      ['ancestor', 'spouse'],
    ],
    [['reference', 'spouse']],
  );
  expectReadable(graph, 'reference');
  const contractedCycle = smallGraph(
    { ancestor: '1900', parent: '1930', reference: '1960', unrelated: '1950' },
    [
      ['ancestor', 'parent'],
      ['parent', 'reference'],
    ],
    [['ancestor', 'reference']],
  );
  expectReadable(contractedCycle, 'reference');
});

test('a partnership cycle only separates the affected units, preserving other reference couples', () => {
  const graph = smallGraph(
    {
      ancestor: '1900',
      middle: '1930',
      descendant: '1960',
      reference: '1970',
      between: '1971',
      spouse: '1972',
      child: '2000',
    },
    [
      ['ancestor', 'middle'],
      ['middle', 'descendant'],
      ['reference', 'child'],
      ['spouse', 'child'],
    ],
    [
      ['ancestor', 'descendant'],
      ['reference', 'spouse'],
    ],
  );
  const positions = expectReadable(graph, 'reference');
  expect(positions.get('spouse')!.y).toBe(positions.get('reference')!.y);
  expect(Math.abs(positions.get('spouse')!.x - positions.get('reference')!.x)).toBe(
    CARD_WIDTH + 24,
  );
});

test.each([0, 1, 2, 4, 12])('%i parent records do not hide or flatten family members', (count) => {
  const dates: Record<string, string> = { reference: '1980', sibling: '1985' };
  const links: [string, string, LinkType?][] = [];
  for (let i = 0; i < count; i++) {
    dates[`parent-${i}`] = String(1940 + i);
    const type = (['biological', 'adoptive', 'unspecified'] as const)[i % 3];
    links.push([`parent-${i}`, 'reference', type], [`parent-${i}`, 'sibling', type]);
  }
  expectReadable(smallGraph(dates, links), 'reference');
});

test.each([0, 1, 2, 10, 40])('%i children stay readable in birthday order', (count) => {
  const dates: Record<string, string> = { reference: '1940' };
  const links: [string, string, LinkType?][] = [];
  for (let i = 0; i < count; i++) {
    dates[`child-${i}`] = String(1970 + i);
    links.push(['reference', `child-${i}`]);
  }
  const graph = smallGraph(dates, links);
  const positions = expectReadable(graph, 'reference');
  for (let i = 1; i < count; i++) {
    expect(positions.get(`child-${i}`)!.y).toBe(positions.get('child-0')!.y);
    expect(positions.get(`child-${i - 1}`)!.x).toBeLessThan(positions.get(`child-${i}`)!.x);
  }
});

test('cousin marriages and shared ancestors preserve all generation constraints', () => {
  const graph = smallGraph(
    {
      grandparent: '1900',
      aunt: '1930',
      father: '1932',
      reference: '1960',
      cousin: '1962',
      child: '1990',
      adopted: '1995',
    },
    [
      ['grandparent', 'aunt'],
      ['grandparent', 'father'],
      ['father', 'reference'],
      ['aunt', 'cousin'],
      ['reference', 'child'],
      ['cousin', 'child'],
      ['reference', 'adopted', 'adoptive'],
      ['cousin', 'adopted', 'adoptive'],
    ],
    [['reference', 'cousin']],
  );
  expectReadable(graph, 'reference');
});

test('mixed complex trees keep valid ancestry and stable positions across record order', () => {
  for (let seed = 1; seed <= 30; seed++) {
    let state = seed;
    const random = (max: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state % max;
    };
    const dates: Record<string, string> = {};
    const links: [string, string, LinkType?][] = [];
    const couples: [string, string, boolean?][] = [];
    for (let i = 0; i < 60; i++) {
      dates[`p${i}`] = random(7) ? String(1880 + Math.floor(i / 10) * 25 + random(12)) : '';
      if (i >= 10) {
        const previousGeneration = Math.floor(i / 10) * 10;
        for (let j = 0, count = random(4); j < count; j++)
          links.push([
            `p${random(previousGeneration)}`,
            `p${i}`,
            (['biological', 'adoptive', 'unspecified', 'guardian'] as const)[random(4)],
          ]);
      }
      if (i && random(3) === 0) couples.push([`p${random(i)}`, `p${i}`, random(2) === 0]);
    }
    const graph = smallGraph(dates, links, couples);
    expectReadable(graph, `p${random(60)}`);
  }
});

test('multiple guardians place wards below them while recorded parents retain precedence', () => {
  const graph = smallGraph(
    {
      reference: '1960',
      'co-guardian': '1965',
      ward1: '1990',
      ward2: '1995',
      parent: '1940',
      guardian: '1920',
    },
    [
      ['reference', 'ward1', 'guardian'],
      ['co-guardian', 'ward1', 'guardian'],
      ['reference', 'ward2', 'guardian'],
      ['co-guardian', 'ward2', 'guardian'],
      ['parent', 'reference'],
      ['guardian', 'reference', 'guardian'],
    ],
  );
  const positions = expectReadable(graph, 'reference');
  for (const guardian of ['reference', 'co-guardian'])
    for (const ward of ['ward1', 'ward2'])
      expect(positions.get(guardian)!.y).toBeLessThan(positions.get(ward)!.y);
  expect(positions.get('ward1')!.y).toBe(positions.get('ward2')!.y);
});

test('a partnership chain keeps every recorded partner adjacent, including former links', () => {
  const graph = smallGraph(
    { a: '1980', b: '1970', c: '1960', d: '1950', e: '1940' },
    [],
    [
      ['a', 'c', true],
      ['c', 'e'],
      ['e', 'b', true],
      ['b', 'd'],
    ],
  );
  const positions = expectReadable(graph, 'c');
  for (const edge of graph.partners) {
    expect(positions.get(edge.a)!.y).toBe(positions.get(edge.b)!.y);
    expect(Math.abs(positions.get(edge.a)!.x - positions.get(edge.b)!.x)).toBe(CARD_WIDTH + 24);
  }
});

test('cyclic partnership networks keep every member visible without treating marriage as ancestry', () => {
  const graph = smallGraph(
    { a: '1960', b: '1970', c: '1980', child: '2000' },
    [
      ['a', 'child'],
      ['b', 'child', 'adoptive'],
      ['c', 'child', 'unspecified'],
    ],
    [
      ['a', 'b', true],
      ['b', 'c'],
      ['c', 'a'],
    ],
  );
  const positions = expectReadable(graph, 'b');
  for (const id of ['a', 'c']) expect(positions.get(id)!.y).toBe(positions.get('b')!.y);
});

test('deep ancestry and a long partnership contraction cycle do not exhaust the call stack', () => {
  const dates: Record<string, string> = {};
  const links: [string, string, LinkType?][] = [];
  for (let i = 0; i < 1500; i++) {
    dates[`p${i}`] = String(1000 + i);
    if (i) links.push([`p${i - 1}`, `p${i}`]);
  }
  expectReadable(smallGraph(dates, links, [['p0', 'p1499', true]]), 'p750');
});

test('empty, filtered, disconnected and missing-reference graphs remain stable', () => {
  expectReadable(smallGraph({}), 'missing');
  const graph = smallGraph({ reference: '', detached: '', other: '2000' });
  graph.parents.push({ id: 'filtered', parent: 'absent', child: 'reference', type: 'biological' });
  graph.partners.push({ id: 'filtered-partner', a: 'reference', b: 'absent', former: false });
  expectReadable(graph, 'reference');
  expectReadable(graph, 'missing');
  expectReadable(graph);
});

test('even malformed lineage cycles use a deterministic, reference-centred fallback', () => {
  const graph = smallGraph({ a: '1970', b: '1980', c: '' }, [
    ['a', 'b'],
    ['b', 'a'],
  ]);
  const positions = layoutFullTree(graph, graph.parents, 'b');
  expect(positions.get('b')!.x).toBe(0);
  expect([...positions.values()].every((point) => point.y === 0)).toBe(true);
  const reversed = { ...graph, people: [...graph.people].reverse() };
  expect(layoutFullTree(reversed, reversed.parents, 'b')).toEqual(positions);
});
