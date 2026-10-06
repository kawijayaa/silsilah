import type { GraphResult } from './types';

export const CONNECTION_LANE_GAP = 20;
export const CONNECTION_MARGIN = 24;
type Point = { x: number; y: number };

/** One arrival bus per recorded parent set; unrelated buses never share a lane. */
export function connectionLanes(
  graph: Pick<GraphResult, 'parents'>,
  positions: Map<string, Point>,
  cardWidth: number,
) {
  const rows = [...new Set([...positions.values()].map((point) => point.y))].sort((a, b) => a - b);
  const rowIndex = new Map(rows.map((y, index) => [y, index]));
  const parentIds = new Map<string, Set<string>>();
  for (const edge of graph.parents) {
    const ids = parentIds.get(edge.child) || new Set<string>();
    ids.add(edge.parent);
    parentIds.set(edge.child, ids);
  }
  const families = new Map<string, { edges: string[]; left: number; right: number; row: number }>();
  const familyIds = new Map<string, string>();
  const departures = new Map<number, Set<string>>();
  for (const edge of graph.parents) {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    if (!source || !target || target.y <= source.y) continue;
    const id = JSON.stringify([target.y, [...parentIds.get(edge.child)!].sort()]);
    familyIds.set(edge.id, id);
    const family = families.get(id) || {
      edges: [],
      left: Infinity,
      right: -Infinity,
      row: target.y,
    };
    family.edges.push(edge.id);
    family.left = Math.min(family.left, source.x + cardWidth / 2, target.x + cardWidth / 2);
    family.right = Math.max(family.right, source.x + cardWidth / 2, target.x + cardWidth / 2);
    families.set(id, family);
    if (rowIndex.get(target.y)! > rowIndex.get(source.y)! + 1) {
      const ids = departures.get(source.y) || new Set<string>();
      ids.add(id);
      departures.set(source.y, ids);
    }
  }
  const result = new Map<string, { lane: number; departureLane?: number }>();
  const arrivalCounts = new Map<number, number>();
  const byRow = new Map<
    number,
    typeof families extends Map<string, infer T> ? [string, T][] : never
  >();
  for (const entry of families) {
    const row = byRow.get(entry[1].row) || [];
    row.push(entry);
    byRow.set(entry[1].row, row);
  }
  for (const [y, row] of byRow) {
    row.sort((a, b) => a[1].left - b[1].left || a[0].localeCompare(b[0]));
    const ends: number[] = [];
    for (const [, family] of row) {
      let lane = ends.findIndex((end) => end + 8 < family.left);
      if (lane < 0) lane = ends.length;
      ends[lane] = family.right;
      for (const id of family.edges) result.set(id, { lane });
    }
    arrivalCounts.set(y, ends.length);
  }
  for (const edge of graph.parents) {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    if (!source || !target || rowIndex.get(target.y)! <= rowIndex.get(source.y)! + 1) continue;
    const lane = result.get(edge.id);
    if (lane)
      lane.departureLane = [...(departures.get(source.y) || [])]
        .sort()
        .indexOf(familyIds.get(edge.id)!);
  }
  const gapLaneCounts = new Map<number, number>();
  for (let i = 1; i < rows.length; i++)
    gapLaneCounts.set(
      rows[i],
      (arrivalCounts.get(rows[i]) || 0) + (departures.get(rows[i - 1])?.size || 0),
    );
  return { edges: result, familyIds, gapLaneCounts, rows, rowIndex };
}
