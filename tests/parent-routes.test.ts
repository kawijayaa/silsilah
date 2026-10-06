import { expect, test } from 'vitest';
import { CARD_HEIGHT, ROW_GAP } from '../src/lib/graph-layout';
import { parentRoutes } from '../src/lib/parent-routes';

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
  expect(routes.get('a1')).toEqual(routes.get('a2'));
  expect(routes.get('b1')).toEqual(routes.get('b2'));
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
