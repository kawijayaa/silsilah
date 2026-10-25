import type { GraphResult } from './types';

export const CONNECTION_LANE_GAP = 20;
export const CONNECTION_MARGIN = 24;
type Point = { x: number; y: number };

/** Route vertical connections from upper to lower, including care links that
 * cannot determine placement and partnerships separated by cycle recovery. */
export function routingConnections(
  graph: Pick<GraphResult, 'parents'> & Partial<Pick<GraphResult, 'partners'>>,
  positions: Map<string, Point>,
): GraphResult['parents'] {
  const links = graph.parents.map((edge) => {
    const parent = positions.get(edge.parent),
      child = positions.get(edge.child);
    return parent && child && parent.y > child.y
      ? { ...edge, parent: edge.child, child: edge.parent }
      : edge;
  });
  for (const edge of graph.partners || []) {
    const a = positions.get(edge.a),
      b = positions.get(edge.b);
    if (!a || !b || a.y === b.y) continue;
    links.push({
      id: edge.id,
      parent: a.y < b.y ? edge.a : edge.b,
      child: a.y < b.y ? edge.b : edge.a,
      type: 'unspecified',
    });
  }
  return links;
}

/** Non-adjacent partners and same-row care links travel above the cards. */
export function lateralLanes(
  graph: Partial<Pick<GraphResult, 'parents' | 'partners'>>,
  positions: Map<string, Point>,
  cardWidth: number,
) {
  const links = [
    ...(graph.partners || []).map((edge) => ({ ...edge, forceLane: false })),
    ...(graph.parents || [])
      .filter((edge) => {
        const parent = positions.get(edge.parent),
          child = positions.get(edge.child);
        return parent && child && parent.y === child.y;
      })
      .map((edge) => ({ id: edge.id, a: edge.parent, b: edge.child, forceLane: true })),
  ];
  if (!links.length)
    return { edges: new Map<string, number>(), laneCounts: new Map<number, number>() };
  const rows = new Map<number, { id: string; left: number; right: number }[]>();
  const orderedRows = new Map<number, number[]>();
  const indices = new Map<string, number>();
  for (const point of positions.values()) {
    const row = orderedRows.get(point.y) || [];
    row.push(point.x);
    orderedRows.set(point.y, row);
  }
  for (const [y, xs] of orderedRows) {
    xs.sort((a, b) => a - b);
    xs.forEach((x, index) => indices.set(`${y}:${x}`, index));
  }
  for (const edge of links) {
    const a = positions.get(edge.a),
      b = positions.get(edge.b);
    if (!a || !b || a.y !== b.y) continue;
    // Adjacent cards keep the familiar short, straight partnership connection.
    if (
      !edge.forceLane &&
      Math.abs(indices.get(`${a.y}:${a.x}`)! - indices.get(`${b.y}:${b.x}`)!) <= 1
    )
      continue;
    const row = rows.get(a.y) || [];
    row.push({ id: edge.id, left: Math.min(a.x, b.x) + cardWidth, right: Math.max(a.x, b.x) });
    rows.set(a.y, row);
  }
  const edges = new Map<string, number>(),
    laneCounts = new Map<number, number>();
  for (const [y, row] of rows) {
    row.sort((a, b) => a.left - b.left || a.right - b.right || a.id.localeCompare(b.id));
    const ends: number[] = [];
    for (const edge of row) {
      let lane = ends.findIndex((end) => end + 8 < edge.left);
      if (lane < 0) lane = ends.length;
      ends[lane] = edge.right;
      edges.set(edge.id, y - CONNECTION_MARGIN - lane * CONNECTION_LANE_GAP);
    }
    laneCounts.set(y, ends.length);
  }
  return { edges, laneCounts };
}

/** One arrival bus per recorded parent set; unrelated buses never share a lane. */
export function connectionLanes(
  graph: Pick<GraphResult, 'parents'> & Partial<Pick<GraphResult, 'partners'>>,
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
  const partnerships = lateralLanes(graph, positions, cardWidth);
  for (let i = 1; i < rows.length; i++)
    gapLaneCounts.set(
      rows[i],
      (arrivalCounts.get(rows[i]) || 0) +
        (departures.get(rows[i - 1])?.size || 0) +
        (partnerships.laneCounts.get(rows[i]) || 0),
    );
  return { edges: result, familyIds, gapLaneCounts, rows, rowIndex, partnerships };
}
