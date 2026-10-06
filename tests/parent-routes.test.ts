import { expect, test } from 'vitest';
import { parentRoutes } from '../src/lib/parent-routes';

test('overlapping ancestry branches use separate routes and colors while co-parents share a route', () => {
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
  expect(routes.get('a1')!.centerY).not.toBe(routes.get('b1')!.centerY);
  expect(routes.get('a1')!.color).not.toBe(routes.get('b1')!.color);
  expect(parentRoutes({ parents: [...parents].reverse() }, positions)).toEqual(routes);
});
