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

type ParentMerge = {
  edges: Set<string>;
  /** Row of the parents' cards. */
  row: number;
  /** Column of the single line descending from the merged parents. */
  stem: number;
  left: number;
  right: number;
};
/** Parents of one family on one row join into a single stem before reaching
 * their children. Guardians and cross-row partners keep their own lines, since
 * they are drawn differently and are not part of the couple. */
function parentMerges(
  graph: Pick<GraphResult, 'parents'> & Partial<Pick<GraphResult, 'partners'>>,
  positions: Map<string, Point>,
  cardWidth: number,
  familyId: (edge: { parent: string; child: string }, targetY: number) => string,
  detours: Map<string, number>,
) {
  const partnerLinks = new Set((graph.partners || []).map((edge) => edge.id));
  const candidates = new Map<
    string,
    { edges: Set<string>; centers: Map<string, number>; rows: Set<number> }
  >();
  for (const edge of graph.parents) {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    if (!source || !target || target.y <= source.y) continue;
    if (edge.type === 'guardian' || partnerLinks.has(edge.id)) continue;
    const id = familyId(edge, target.y);
    const candidate = candidates.get(id) || {
      edges: new Set<string>(),
      centers: new Map<string, number>(),
      rows: new Set<number>(),
    };
    candidate.edges.add(edge.id);
    candidate.centers.set(edge.parent, source.x + cardWidth / 2);
    candidate.rows.add(source.y);
    candidates.set(id, candidate);
  }
  const merges = new Map<string, ParentMerge>();
  for (const [id, { edges, centers, rows }] of candidates) {
    if (centers.size < 2 || rows.size !== 1) continue;
    const xs = [...centers.values()];
    const left = Math.min(...xs),
      right = Math.max(...xs);
    const planned = [...edges].map((edge) => detours.get(edge)).find((x) => x !== undefined);
    const stem = planned ?? (left + right) / 2;
    merges.set(id, {
      edges,
      row: [...rows][0],
      stem,
      left: Math.min(left, stem),
      right: Math.max(right, stem),
    });
  }
  return merges;
}

/** One arrival bus per recorded parent set; unrelated buses never share a lane. */
export function connectionLanes(
  graph: Pick<GraphResult, 'parents'> & Partial<Pick<GraphResult, 'partners'>>,
  positions: Map<string, Point>,
  cardWidth: number,
  detours = new Map<string, number>(),
) {
  const rows = [...new Set([...positions.values()].map((point) => point.y))].sort((a, b) => a - b);
  const rowIndex = new Map(rows.map((y, index) => [y, index]));
  const parentIds = new Map<string, Set<string>>();
  for (const edge of graph.parents) {
    const ids = parentIds.get(edge.child) || new Set<string>();
    ids.add(edge.parent);
    parentIds.set(edge.child, ids);
  }
  const familyId = (edge: { parent: string; child: string }, targetY: number) =>
    JSON.stringify([targetY, [...parentIds.get(edge.child)!].sort()]);
  const merges = parentMerges(graph, positions, cardWidth, familyId, detours);
  const families = new Map<string, { edges: string[]; left: number; right: number; row: number }>();
  const familyIds = new Map<string, string>();
  const departures = new Map<number, Set<string>>();
  for (const edge of graph.parents) {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    if (!source || !target || target.y <= source.y) continue;
    const id = familyId(edge, target.y);
    familyIds.set(edge.id, id);
    const merge = merges.get(id);
    const merged = merge?.edges.has(edge.id);
    const family = families.get(id) || {
      edges: [],
      left: Infinity,
      right: -Infinity,
      row: target.y,
    };
    family.edges.push(edge.id);
    // A detoured link arrives along its bus from the detour column, so that
    // column belongs to the family's lane extent as well. Merged parents reach
    // the bus only through their shared stem.
    const from = merged ? merge!.stem : source.x + cardWidth / 2;
    const detour = detours.get(edge.id) ?? target.x + cardWidth / 2;
    family.left = Math.min(family.left, from, target.x + cardWidth / 2, detour);
    family.right = Math.max(family.right, from, target.x + cardWidth / 2, detour);
    families.set(id, family);
    if (!merged && rowIndex.get(target.y)! > rowIndex.get(source.y)! + 1) {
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
  // Couples whose merge segments do not overlap can share a lane, which keeps
  // rows from growing with every couple. They sit below the long departures.
  const mergeLanes = new Map<string, number>(),
    mergeCounts = new Map<number, number>();
  const mergesByRow = new Map<number, [string, ParentMerge][]>();
  for (const entry of merges) {
    const row = mergesByRow.get(entry[1].row) || [];
    row.push(entry);
    mergesByRow.set(entry[1].row, row);
  }
  for (const [y, row] of mergesByRow) {
    row.sort(
      (a, b) => a[1].left - b[1].left || a[1].right - b[1].right || a[0].localeCompare(b[0]),
    );
    const ends: number[] = [];
    for (const [id, merge] of row) {
      let lane = ends.findIndex((end) => end + 8 < merge.left);
      if (lane < 0) lane = ends.length;
      ends[lane] = merge.right;
      mergeLanes.set(id, lane);
    }
    mergeCounts.set(y, ends.length);
  }
  for (const edge of graph.parents) {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    const lane = result.get(edge.id);
    if (!source || !target || !lane) continue;
    const id = familyIds.get(edge.id)!;
    if (merges.get(id)?.edges.has(edge.id))
      lane.departureLane = (departures.get(source.y)?.size || 0) + mergeLanes.get(id)!;
    else if (rowIndex.get(target.y)! > rowIndex.get(source.y)! + 1)
      lane.departureLane = [...(departures.get(source.y) || [])].sort().indexOf(id);
  }
  const gapLaneCounts = new Map<number, number>();
  const partnerships = lateralLanes(graph, positions, cardWidth);
  for (let i = 1; i < rows.length; i++)
    gapLaneCounts.set(
      rows[i],
      (arrivalCounts.get(rows[i]) || 0) +
        (departures.get(rows[i - 1])?.size || 0) +
        (mergeCounts.get(rows[i - 1]) || 0) +
        (partnerships.laneCounts.get(rows[i]) || 0),
    );
  return { edges: result, familyIds, gapLaneCounts, rows, rowIndex, partnerships, merges };
}

/** Vertical trunks for links spanning several rows. A trunk that would pass
 * through an intermediate card moves into the nearest free gap. */
export function parentDetours(
  graph: Pick<GraphResult, 'parents'>,
  positions: Map<string, Point>,
  lanes: ReturnType<typeof connectionLanes>,
  cardWidth: number,
  cardHeight: number,
) {
  const result = new Map<string, number>();
  const edges = new Map(graph.parents.map((edge) => [edge.id, edge]));
  const obstacleCache = new Map<string, [number, number][]>();
  const detourColumns: { x: number; owner: string; top: number; bottom: number }[] = [];
  const stems = new Map<string, number>();
  // Earlier trunks claim columns first, so plan them in geometric order rather
  // than record order; reordering records must not move cards or lanes.
  const order = [...lanes.edges.keys()]
    .map((id) => {
      const edge = edges.get(id)!;
      return { id, source: positions.get(edge.parent)!, target: positions.get(edge.child)! };
    })
    .sort(
      (a, b) =>
        a.target.y - b.target.y ||
        a.source.y - b.source.y ||
        a.source.x - b.source.x ||
        a.target.x - b.target.x ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  for (const { id } of order) {
    const familyId = lanes.familyIds.get(id)!;
    const edge = edges.get(id)!,
      source = positions.get(edge.parent)!,
      target = positions.get(edge.child)!;
    const merge = lanes.merges.get(familyId);
    const merged = !!merge?.edges.has(id);
    // Every parent line of a merged family runs down the same stem.
    const stem = stems.get(familyId);
    if (merged && stem !== undefined) {
      result.set(id, stem);
      continue;
    }
    if (lanes.rowIndex.get(target.y)! <= lanes.rowIndex.get(source.y)! + 1) {
      if (merged) {
        stems.set(familyId, merge!.stem);
        result.set(id, merge!.stem);
      }
      continue;
    }
    const key = `${source.y}:${target.y}`;
    let blocked = obstacleCache.get(key);
    if (!blocked) {
      const intervals = [...positions.values()]
        .filter((point) => point.y > source.y && point.y < target.y)
        .map((point) => [point.x - 8, point.x + cardWidth + 8] as [number, number])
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
    const sx = merged ? merge!.stem : source.x + cardWidth / 2,
      tx = target.x + cardWidth / 2;
    const free = (x: number) => !blocked!.some(([left, right]) => x >= left && x <= right);
    if (free(sx)) {
      if (merged) {
        stems.set(familyId, sx);
        result.set(id, sx);
      }
      continue;
    }
    const distance = (a: number, b: number) =>
      Math.abs(a - sx) + Math.abs(a - tx) - Math.abs(b - sx) - Math.abs(b - tx) ||
      Math.abs(a - sx) - Math.abs(b - sx) ||
      a - b;
    let detourX = [tx, ...blocked.flatMap(([left, right]) => [left - 4, right + 4])]
      .filter(free)
      .sort(distance)[0];
    const available = (x: number) =>
      !detourColumns.some(
        (column) =>
          column.owner !== familyId &&
          Math.abs(column.x - x) < 4 &&
          column.top < target.y &&
          column.bottom > source.y + cardHeight,
      );
    // Keep unrelated vertical trunks apart, even when they choose the same gap.
    if (!available(detourX)) {
      const candidates: number[] = [];
      // Only occupied detour columns can force us away from a free boundary.
      // Find its first available lane instead of allocating every possible
      // lane for every obstacle and sorting hundreds of thousands of points.
      for (const [left, right] of blocked)
        for (const direction of [-1, 1]) {
          const boundary = direction === -1 ? left : right;
          for (let step = 1; step <= detourColumns.length * 2 + 1; step++) {
            const x = boundary + direction * 4 * step;
            if (free(x) && available(x)) {
              candidates.push(x);
              break;
            }
          }
        }
      detourX = candidates.sort(distance)[0] ?? detourX;
    }
    detourColumns.push({
      x: detourX,
      owner: familyId,
      top: source.y + cardHeight,
      bottom: target.y,
    });
    if (merged) stems.set(familyId, detourX);
    result.set(id, detourX);
  }
  return result;
}

/** Plan detours first, then lanes, so a detour's arrival segment never shares
 * a bus lane with an unrelated family. */
export function routedLanes(
  graph: Pick<GraphResult, 'parents'> & Partial<Pick<GraphResult, 'partners'>>,
  positions: Map<string, Point>,
  cardWidth: number,
  cardHeight: number,
) {
  const detours = parentDetours(
    graph,
    positions,
    connectionLanes(graph, positions, cardWidth),
    cardWidth,
    cardHeight,
  );
  return { ...connectionLanes(graph, positions, cardWidth, detours), detours };
}
