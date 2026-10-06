import type { GraphResult } from './types';
import { CARD_WIDTH, CARD_HEIGHT, ROW_GAP, type Point } from './graph-layout';

/** Separate overlapping family buses; siblings with the same parents share a bus. */
export function parentRoutes(graph: Pick<GraphResult, 'parents'>, positions: Map<string, Point>) {
  const parents = new Map<string, string[]>();
  for (const edge of graph.parents) {
    const ids = parents.get(edge.child) || [];
    ids.push(edge.parent);
    parents.set(edge.child, ids);
  }
  const families = new Map<
    string,
    { id: string; edges: string[]; left: number; right: number; row: number }
  >();
  for (const edge of graph.parents) {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    if (!source || !target) continue;
    const id = JSON.stringify([target.y, [...new Set(parents.get(edge.child))].sort()]);
    const family = families.get(id) || {
      id,
      edges: [],
      left: Infinity,
      right: -Infinity,
      row: target.y,
    };
    family.edges.push(edge.id);
    family.left = Math.min(family.left, source.x + CARD_WIDTH / 2, target.x + CARD_WIDTH / 2);
    family.right = Math.max(family.right, source.x + CARD_WIDTH / 2, target.x + CARD_WIDTH / 2);
    families.set(id, family);
  }
  const rows = new Map<number, typeof families extends Map<string, infer T> ? T[] : never>();
  for (const family of families.values()) {
    const row = rows.get(family.row) || [];
    row.push(family);
    rows.set(family.row, row);
  }
  const result = new Map<string, { centerY: number; detourX?: number; color: string }>();
  const edges = new Map(graph.parents.map((edge) => [edge.id, edge]));
  const obstacleCache = new Map<string, [number, number][]>();
  const colors = ['#8fa99c', '#78a8c4', '#c5a979', '#ba92af', '#83b4ac', '#b1b67c'];
  for (const row of rows.values()) {
    const ends: number[] = [],
      assignments: { family: (typeof row)[number]; lane: number }[] = [];
    row.sort((a, b) => a.left - b.left || a.id.localeCompare(b.id));
    for (const family of row) {
      let lane = ends.findIndex((end) => end + 8 < family.left);
      if (lane < 0) lane = ends.length;
      ends[lane] = family.right;
      assignments.push({ family, lane });
    }
    for (const { family, lane } of assignments)
      for (const id of family.edges) {
        // Keep bends away from node borders even when there are only two lanes.
        const edge = edges.get(id)!,
          source = positions.get(edge.parent)!,
          target = positions.get(edge.child)!;
        let detourX: number | undefined;
        if (target.y - source.y - CARD_HEIGHT > ROW_GAP) {
          const key = `${source.y}:${target.y}`;
          let blocked = obstacleCache.get(key);
          if (!blocked) {
            const intervals = [...positions.values()]
              .filter((point) => point.y > source.y && point.y < target.y)
              .map((point) => [point.x - 8, point.x + CARD_WIDTH + 8] as [number, number])
              .sort((a, b) => a[0] - b[0]);
            blocked = [];
            for (const interval of intervals) {
              const previous = blocked.at(-1);
              if (previous && previous[1] >= interval[0])
                previous[1] = Math.max(previous[1], interval[1]);
              else blocked.push([...interval]);
            }
            obstacleCache.set(key, blocked);
          }
          const sx = source.x + CARD_WIDTH / 2,
            tx = target.x + CARD_WIDTH / 2;
          const free = (x: number) => !blocked!.some(([left, right]) => x >= left && x <= right);
          if (!free(sx))
            detourX = [tx, ...blocked.flatMap(([left, right]) => [left - 1, right + 1])]
              .filter(free)
              .sort(
                (a, b) =>
                  Math.abs(a - sx) + Math.abs(a - tx) - Math.abs(b - sx) - Math.abs(b - tx) ||
                  Math.abs(a - sx) - Math.abs(b - sx) ||
                  a - b,
              )[0];
        }
        result.set(id, {
          centerY: family.row - ROW_GAP + 8 + ((ROW_GAP - 16) * (lane + 1)) / (ends.length + 1),
          detourX,
          color: colors[lane % colors.length],
        });
      }
  }
  return result;
}
