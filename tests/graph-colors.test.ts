import { expect, test } from 'vitest';
import {
  FAMILY_LINE_COLORS,
  MUTED_LINE_OPACITY,
  familyConnectionColors,
} from '../src/lib/graph-colors';
import type { GraphResult } from '../src/lib/types';

test('co-parents, their children and their partnership share a color while care links stay separate', () => {
  const graph: Pick<GraphResult, 'parents' | 'partners'> = {
    parents: [
      { id: 'a1', parent: 'a', child: 'one', type: 'biological' },
      { id: 'b1', parent: 'b', child: 'one', type: 'unspecified' },
      { id: 'a2', parent: 'a', child: 'two', type: 'adoptive' },
      { id: 'b2', parent: 'b', child: 'two', type: 'adoptive' },
      { id: 'care', parent: 'guardian', child: 'one', type: 'guardian' },
      { id: 'missing', parent: 'absent', child: 'one', type: 'biological' },
    ],
    partners: [{ id: 'couple', a: 'a', b: 'b', former: false }],
  };
  const points = new Map([
    ['a', { x: 0, y: 0 }],
    ['b', { x: 344, y: 0 }],
    ['guardian', { x: 688, y: 0 }],
    ['one', { x: 100, y: 320 }],
    ['two', { x: 444, y: 320 }],
  ]);
  const colors = familyConnectionColors(graph, points);
  expect(new Set(['a1', 'b1', 'a2', 'b2', 'couple'].map((id) => colors.get(id))).size).toBe(1);
  expect(colors.get('care')).not.toBe(colors.get('a1'));
  expect(colors.has('missing')).toBe(false);
  expect(
    familyConnectionColors(
      {
        parents: [...graph.parents].reverse(),
        partners: graph.partners.map((edge) => ({ ...edge, a: edge.b, b: edge.a })),
      },
      points,
    ),
  ).toEqual(colors);
  const shifted = new Map(
    [...points].map(([id, point]) => [id, { x: point.x - 2000, y: point.y + 1000 }]),
  );
  expect(familyConnectionColors(graph, shifted)).toEqual(colors);
});

test('overlapping groups use all available hues before reusing the bounded palette', () => {
  const parents: GraphResult['parents'] = [];
  const points = new Map<string, { x: number; y: number }>();
  for (let i = 0; i < 9; i++) {
    parents.push({
      id: `edge-${i}`,
      parent: `parent-${i}`,
      child: `child-${i}`,
      type: 'biological',
    });
    points.set(`parent-${i}`, { x: i * 344, y: 0 });
    points.set(`child-${i}`, { x: (9 - i) * 344, y: 320 });
  }
  const colors = familyConnectionColors({ parents, partners: [] }, points);
  const first = [...colors.values()].slice(0, FAMILY_LINE_COLORS.length);
  expect(new Set(first).size).toBe(FAMILY_LINE_COLORS.length);
  expect(colors.size).toBe(parents.length);
  for (const color of colors.values()) expect(color).toBeLessThan(FAMILY_LINE_COLORS.length);
});

test('empty, disconnected and filtered partnerships have deterministic colors', () => {
  expect(familyConnectionColors({ parents: [], partners: [] }, new Map()).size).toBe(0);
  const graph = {
    parents: [],
    partners: [
      { id: 'pair', a: 'a', b: 'b', former: true },
      { id: 'absent', a: 'a', b: 'missing', former: false },
    ],
  };
  const points = new Map([
    ['a', { x: 0, y: 0 }],
    ['b', { x: 344, y: 0 }],
  ]);
  const result = familyConnectionColors(graph, points);
  expect(result.size).toBe(1);
  expect(result.has('pair')).toBe(true);
  expect(familyConnectionColors(graph, points)).toEqual(result);
});

test('color assignment remains bounded for 5,000 family groups', () => {
  const parents: GraphResult['parents'] = [];
  const points = new Map<string, { x: number; y: number }>();
  for (let i = 0; i < 5000; i++) {
    parents.push({ id: `edge-${i}`, parent: `p${i}`, child: `c${i}`, type: 'biological' });
    points.set(`p${i}`, { x: i * 344, y: 0 });
    points.set(`c${i}`, { x: i * 344 + 172, y: 320 });
  }
  const started = performance.now();
  expect(familyConnectionColors({ parents, partners: [] }, points).size).toBe(5000);
  expect(performance.now() - started).toBeLessThan(500);
});

test('normal lines exceed 5.5:1 contrast and muted lines retain 3:1 on actual theme surfaces', () => {
  const rgb = (hex: string) =>
    [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const luminance = (color: number[]) => {
    const linear = color.map((value) => {
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  for (const palette of FAMILY_LINE_COLORS)
    for (const [color, background] of [
      [palette.light, '#f4f7f0'],
      [palette.light, '#ffffff'],
      [palette.dark, '#15231c'],
      [palette.dark, '#1b2d23'],
    ]) {
      const foreground = rgb(color),
        surface = rgb(background);
      for (const opacity of [1, MUTED_LINE_OPACITY]) {
        const composited = foreground.map(
          (value, channel) => value * opacity + surface[channel] * (1 - opacity),
        );
        const values = [luminance(composited), luminance(surface)].sort((a, b) => b - a);
        expect(
          (values[0] + 0.05) / (values[1] + 0.05),
          `${color} at ${opacity} on ${background}`,
        ).toBeGreaterThanOrEqual(opacity === 1 ? 5.5 : 3);
      }
    }
});
