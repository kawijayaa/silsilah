import { expect, test } from 'vitest';
import { CARD_HEIGHT, CARD_WIDTH, ROW_GAP, layoutFullTree } from '../src/lib/graph-layout';
import { parentRoutes, roundedPath, type ParentRoute } from '../src/lib/parent-routes';
import {
  connectionLanes,
  lateralLanes,
  routedLanes,
  routingConnections,
  arrivalLaneOrder,
} from '../src/lib/graph-lanes';
import { demoFamily } from '../src/lib/demo-family';
import { summary } from '../src/lib/types';

/** What a family's lines have in common; each still ends at its own card. */
const shared = (route?: ParentRoute) => {
  const { points: _, ...plan } = route!;
  return plan;
};

test('overlapping ancestry branches use separate routes while co-parents share a route', () => {
  const parents = [
    { id: 'a1', parent: 'left1', child: 'a', type: 'biological' as const },
    { id: 'a2', parent: 'left2', child: 'a', type: 'biological' as const },
    { id: 'b1', parent: 'right1', child: 'b', type: 'biological' as const },
    { id: 'b2', parent: 'right2', child: 'b', type: 'biological' as const },
  ];
  const positions = new Map([
    ['left1', { x: 0, y: 0 }],
    ['left2', { x: 344, y: 0 }],
    ['right1', { x: 688, y: 0 }],
    ['right2', { x: 1032, y: 0 }],
    ['a', { x: 516, y: 264 }],
    ['b', { x: 172, y: 264 }],
  ]);
  const routes = parentRoutes({ parents }, positions);
  expect(shared(routes.get('a1'))).toEqual(shared(routes.get('a2')));
  expect(shared(routes.get('b1'))).toEqual(shared(routes.get('b2')));
  expect(Math.abs(routes.get('a1')!.centerY - routes.get('b1')!.centerY)).toBeGreaterThanOrEqual(
    20,
  );
  expect(parentRoutes({ parents: [...parents].reverse() }, positions)).toEqual(routes);
});

test('unrelated long connections do not share departure lanes or detour trunks', () => {
  const parents = [
    { id: 'a', parent: 'p1', child: 'c1', type: 'biological' as const },
    { id: 'b', parent: 'p2', child: 'c2', type: 'biological' as const },
  ];
  const positions = new Map([
    ['p1', { x: 0, y: 0 }],
    ['p2', { x: 344, y: 0 }],
    ['obstacle1', { x: 0, y: 264 }],
    ['obstacle2', { x: 344, y: 264 }],
    ['c1', { x: 688, y: 528 }],
    ['c2', { x: 1032, y: 528 }],
  ]);
  const routes = parentRoutes({ parents }, positions);
  expect(routes.get('a')!.departureY).not.toBe(routes.get('b')!.departureY);
  expect(routes.get('a')!.detourX).not.toBe(routes.get('b')!.detourX);
  for (const edge of parents) {
    const route = routes.get(edge.id)!;
    const sourceX = positions.get(edge.parent)!.x + 160;
    const targetX = positions.get(edge.child)!.x + 160;
    // A clear corridor exists between the endpoints: no horizontal backtracking.
    expect(Math.abs(route.detourX! - sourceX) + Math.abs(targetX - route.detourX!)).toBe(
      Math.abs(targetX - sourceX),
    );
    expect(route.departureY).toBeGreaterThan(CARD_HEIGHT);
    expect(route.departureY).toBeLessThan(CARD_HEIGHT + ROW_GAP);
  }
});

test('non-adjacent partners use distinct lanes above cards and below incoming family buses', () => {
  const graph = {
    parents: [{ id: 'parent', parent: 'p', child: 'reference', type: 'biological' as const }],
    partners: [
      { id: 'left', a: 'reference', b: 'a', former: true },
      { id: 'adjacent', a: 'reference', b: 'b', former: false },
      { id: 'right', a: 'reference', b: 'd', former: false },
      { id: 'overlap', a: 'a', b: 'c', former: true },
    ],
  };
  const positions = new Map([
    ['p', { x: 688, y: 0 }],
    ...['a', 'b', 'reference', 'c', 'd'].map(
      (id, index) => [id, { x: index * 344, y: 600 }] as const,
    ),
  ]);
  const partners = lateralLanes(graph, positions, 320);
  expect(partners.edges.has('adjacent')).toBe(false);
  expect(partners.edges.get('left')).not.toBe(partners.edges.get('overlap'));
  const parent = parentRoutes(graph, positions).get('parent')!;
  for (const routeY of partners.edges.values()) {
    expect(routeY).toBeLessThan(600);
    expect(routeY).toBeGreaterThan(parent.centerY);
  }
  expect(parent.centerY).toBeGreaterThan(CARD_HEIGHT);
  expect(connectionLanes(graph, positions, 320).gapLaneCounts.get(600)).toBe(3);
  const reversed = { ...graph, partners: [...graph.partners].reverse() };
  expect(lateralLanes(reversed, positions, 320)).toEqual(partners);
});

test('partners separated by ancestry cycles route around intervening cards', () => {
  const graph = {
    parents: [],
    partners: [{ id: 'cross-generation', a: 'lower', b: 'upper', former: false }],
  };
  const positions = new Map([
    ['upper', { x: 0, y: 0 }],
    ['middle', { x: 0, y: 320 }],
    ['lower', { x: 0, y: 640 }],
  ]);
  const connections = routingConnections(graph, positions);
  expect(connections).toEqual([
    { id: 'cross-generation', parent: 'upper', child: 'lower', type: 'unspecified' },
  ]);
  const route = parentRoutes(graph, positions).get('cross-generation')!;
  expect(route.departureY).toBeGreaterThan(CARD_HEIGHT);
  expect(route.centerY).toBeLessThan(640);
  expect(route.detourX).toBeDefined();
  expect(route.detourX! < 0 || route.detourX! > CARD_WIDTH).toBe(true);
});

test('care links can route above their row or around intervening generations without changing lineage', () => {
  const graph = {
    parents: [
      { id: 'same-row', parent: 'left', child: 'right', type: 'guardian' as const },
      { id: 'upward', parent: 'lower', child: 'upper', type: 'guardian' as const },
    ],
    partners: [],
  };
  const positions = new Map([
    ['left', { x: 344, y: 320 }],
    ['right', { x: 688, y: 320 }],
    ['upper', { x: 0, y: 0 }],
    ['middle', { x: 0, y: 320 }],
    ['lower', { x: 0, y: 640 }],
  ]);
  expect(lateralLanes(graph, positions, 320).edges.get('same-row')).toBeLessThan(320);
  const route = parentRoutes(graph, positions).get('upward')!;
  expect(route.departureY).toBeGreaterThan(CARD_HEIGHT);
  expect(route.centerY).toBeLessThan(640);
  expect(route.detourX).toBeDefined();
  expect(graph.parents[1]).toEqual({
    id: 'upward',
    parent: 'lower',
    child: 'upper',
    type: 'guardian',
  });
});

test('detoured arrivals never share a bus segment with an unrelated family', () => {
  const family = demoFamily();
  const graph = {
    people: family.people
      .filter((person) => !person.archived)
      .map((person) => ({ ...summary(person), generation: '', level: null, levels: [] })),
    parents: family.parents,
    partners: family.partners,
  };
  // These references previously routed a detour's arrival along another family's bus.
  for (const reference of ['budi', 'rizky', 'naufal', 'demo-founder-0-a']) {
    const positions = layoutFullTree(graph, graph.parents, reference);
    const routes = parentRoutes(graph, positions);
    const routing = { ...graph, parents: routingConnections(graph, positions) };
    const { familyIds } = routedLanes(routing, positions, CARD_WIDTH, CARD_HEIGHT);
    const edges = new Map(routing.parents.map((edge) => [edge.id, edge]));
    const segments = [...routes].map(([id, route]) => {
      const edge = edges.get(id)!;
      const from = route.detourX ?? positions.get(edge.parent)!.x + CARD_WIDTH / 2;
      const to = positions.get(edge.child)!.x + CARD_WIDTH / 2;
      return { id, y: route.centerY, left: Math.min(from, to), right: Math.max(from, to) };
    });
    expect(segments.some((segment) => routes.get(segment.id)!.detourX !== undefined)).toBe(true);
    for (const a of segments)
      for (const b of segments)
        if (familyIds.get(a.id) !== familyIds.get(b.id) && a.y === b.y)
          expect(
            a.left >= b.right - 1 || b.left >= a.right - 1,
            `${reference}: ${a.id} and ${b.id}`,
          ).toBe(true);
  }
});

const couple = (id: string, a: string, b: string, child: string) => [
  { id: `${id}-a`, parent: a, child, type: 'biological' as const },
  { id: `${id}-b`, parent: b, child, type: 'biological' as const },
];

test('both parents join into one stem between them before reaching their children', () => {
  const parents = [
    ...couple('first', 'father', 'mother', 'first'),
    ...couple('second', 'father', 'mother', 'second'),
  ];
  const positions = new Map([
    ['father', { x: 0, y: 0 }],
    ['mother', { x: 344, y: 0 }],
    ['first', { x: 0, y: 320 }],
    ['second', { x: 344, y: 320 }],
  ]);
  const routes = parentRoutes({ parents }, positions);
  const stem = (344 + CARD_WIDTH) / 2;
  for (const edge of parents) expect(routes.get(edge.id)!.detourX).toBe(stem);
  expect(new Set(parents.map((edge) => routes.get(edge.id)!.departureY)).size).toBe(1);
  const route = routes.get('first-a')!;
  expect(route.departureY).toBeGreaterThan(CARD_HEIGHT);
  expect(route.departureY).toBeLessThan(route.centerY);
  expect(route.centerY).toBeLessThan(320);
});

test('separate couples share a merge lane but half-sibling families do not', () => {
  const parents = [
    ...couple('one', 'a', 'b', 'c1'),
    ...couple('two', 'x', 'y', 'c2'),
    ...couple('half', 'b', 'z', 'c3'),
  ];
  const positions = new Map([
    ['a', { x: 0, y: 0 }],
    ['b', { x: 344, y: 0 }],
    ['z', { x: 688, y: 0 }],
    ['x', { x: 1376, y: 0 }],
    ['y', { x: 1720, y: 0 }],
    ['c1', { x: 0, y: 600 }],
    ['c3', { x: 688, y: 600 }],
    ['c2', { x: 1376, y: 600 }],
  ]);
  const routes = parentRoutes({ parents }, positions);
  expect(routes.get('two-a')!.departureY).toBe(routes.get('one-a')!.departureY);
  expect(routes.get('half-a')!.departureY).not.toBe(routes.get('one-a')!.departureY);
});

test('a merged stem steps around cards on intermediate rows, as one line', () => {
  const parents = couple('long', 'father', 'mother', 'child');
  const positions = new Map([
    ['father', { x: 0, y: 0 }],
    ['mother', { x: 344, y: 0 }],
    // Wide enough to cover the midpoint between the parents.
    ['middle', { x: 100, y: 320 }],
    ['child', { x: 0, y: 640 }],
  ]);
  const routes = parentRoutes({ parents }, positions);
  const { detourX } = routes.get('long-a')!;
  expect(routes.get('long-b')!.detourX).toBe(detourX);
  expect(detourX! < 100 - 8 || detourX! > 100 + CARD_WIDTH + 8).toBe(true);
});

test('guardians, single parents and cross-row partners keep their own lines', () => {
  const graph = {
    parents: [
      ...couple('pair', 'father', 'mother', 'child'),
      { id: 'care', parent: 'guardian', child: 'child', type: 'guardian' as const },
      { id: 'single', parent: 'solo', child: 'other', type: 'biological' as const },
    ],
    partners: [{ id: 'split', a: 'solo', b: 'lower', former: false }],
  };
  const positions = new Map([
    ['father', { x: 0, y: 0 }],
    ['mother', { x: 344, y: 0 }],
    ['guardian', { x: 688, y: 0 }],
    ['solo', { x: 1032, y: 0 }],
    ['child', { x: 0, y: 320 }],
    ['other', { x: 1032, y: 320 }],
    ['lower', { x: 1376, y: 320 }],
  ]);
  const routes = parentRoutes(graph, positions);
  expect(routes.get('pair-a')!.detourX).toBe((344 + CARD_WIDTH) / 2);
  for (const id of ['care', 'single', 'split']) {
    expect(routes.get(id)!.detourX).toBeUndefined();
    expect(routes.get(id)!.departureY).toBeUndefined();
  }
});

test('merge lanes fit inside the reserved row gap for the whole demo family', () => {
  const family = demoFamily();
  const graph = {
    people: family.people
      .filter((person) => !person.archived)
      .map((person) => ({ ...summary(person), generation: '', level: null, levels: [] })),
    parents: family.parents,
    partners: family.partners,
  };
  const positions = layoutFullTree(graph, graph.parents, 'budi');
  const routes = parentRoutes(graph, positions);
  const edges = new Map(graph.parents.map((edge) => [edge.id, edge]));
  let merged = 0;
  for (const [id, route] of routes) {
    const edge = edges.get(id);
    if (!edge || route.departureY === undefined) continue;
    const source = positions.get(edge.parent)!;
    merged++;
    expect(route.departureY).toBeGreaterThan(source.y + CARD_HEIGHT);
    expect(route.departureY).toBeLessThan(route.centerY);
  }
  expect(merged).toBeGreaterThan(0);
});

test('rounded paths soften corners and skip points that do not turn', () => {
  expect(
    roundedPath([
      { x: 0, y: 0 },
      { x: 0, y: 10 },
      { x: 0, y: 10 },
      { x: 0, y: 20 },
      { x: 20, y: 20 },
    ]),
  ).toBe('M 0 0 L 0 16 Q 0 20 4 20 L 20 20');
  // A child directly under the stem gets a straight drop.
  expect(
    roundedPath([
      { x: 5, y: 0 },
      { x: 5, y: 10 },
      { x: 5, y: 10 },
      { x: 5, y: 30 },
    ]),
  ).toBe('M 5 0 L 5 30');
});

test('children on different rows share one line from their parents', () => {
  const parents = [
    ...couple('near', 'father', 'mother', 'near'),
    ...couple('far', 'father', 'mother', 'far'),
  ];
  const positions = new Map([
    ['father', { x: 0, y: 0 }],
    ['mother', { x: 344, y: 0 }],
    ['near', { x: 0, y: 320 }],
    ['far', { x: 344, y: 640 }],
  ]);
  const routes = parentRoutes({ parents }, positions);
  const lines = parents.map((edge) => routes.get(edge.id)!);
  expect(new Set(lines.map((line) => line.detourX)).size).toBe(1);
  expect(new Set(lines.map((line) => line.departureY)).size).toBe(1);
  // It has to clear the nearer child's card on the way to the further one.
  expect(lines[0].detourX! < 0 - 8 || lines[0].detourX! > CARD_WIDTH + 8).toBe(true);
  expect(routes.get('near-a')!.centerY).toBeLessThan(320);
  expect(routes.get('far-a')!.centerY).toBeGreaterThan(320 + CARD_HEIGHT);
});

test('a single parent sends several detoured children down one trunk', () => {
  const parents = ['one', 'two'].map((child) => ({
    id: child,
    parent: 'parent',
    child,
    type: 'biological' as const,
  }));
  const positions = new Map([
    ['parent', { x: 0, y: 0 }],
    ['obstacle', { x: 0, y: 320 }],
    ['one', { x: 344, y: 640 }],
    ['two', { x: 688, y: 640 }],
  ]);
  const routes = parentRoutes({ parents }, positions);
  expect(routes.get('one')!.detourX).toBeDefined();
  expect(shared(routes.get('two'))).toEqual(shared(routes.get('one')));
});

test("a stem steps aside rather than running along another family's line", () => {
  const parents = [
    ...couple('pair', 'father', 'mother', 'child'),
    // This child's drop sits exactly where the couple's stem would.
    { id: 'other', parent: 'solo', child: 'below', type: 'biological' as const },
  ];
  const positions = new Map([
    ['father', { x: 0, y: 0 }],
    ['mother', { x: 344, y: 0 }],
    ['solo', { x: 1032, y: 0 }],
    ['child', { x: 0, y: 320 }],
    ['below', { x: 172, y: 320 }],
  ]);
  const { detourX } = parentRoutes({ parents }, positions).get('pair-a')!;
  expect(detourX).not.toBe(332);
  expect(Math.abs(detourX! - 332)).toBeLessThanOrEqual(96);
});

test('overlapping family buses stack so fewer lines cross another family', () => {
  // A wide family whose children straddle a neighbouring family's only child:
  // the neighbour's stem starts inside the wide bus, its child lies within it.
  const bus = (id: string, sources: number[], targets: number[]) => ({
    id,
    left: Math.min(...sources, ...targets),
    right: Math.max(...sources, ...targets),
    sources: new Set(sources),
    targets: new Set(targets),
  });
  const buses = [
    bus('left', [102], [485, 580, 675]),
    bus('wide', [655], [790, 1029, 1525]),
    bus('inner', [845], [1220]),
  ];
  const [left, wide, inner] = arrivalLaneOrder(buses);
  // The left family's drops stay clear of the wide bus by running below it.
  expect(left).toBeLessThan(wide);
  // Above the wide bus, the inner family's line crosses it once (its drop);
  // below, its stem and the wide family's middle drop would both cross.
  expect(inner).toBeGreaterThan(wide);
  // Families that do not overlap still share lanes.
  expect(arrivalLaneOrder([bus('a', [0], [100]), bus('b', [300], [400])])).toEqual([0, 0]);
});
