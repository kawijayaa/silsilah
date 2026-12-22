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

/** A stem or trunk this close to a child's column moves onto it: a short sideways
 * step reads as a mistake, while a straight drop reads as a line. */
const STRAIGHTEN = 60;
/** Lines can leave a card anywhere along its edge except the rounded corners. */
export const onCardEdge = (x: number, center: number, cardWidth: number) =>
  Math.abs(x - center) <= cardWidth / 2 - 16;
const PORT = 32;
export type Ends = { from: number; to: number };
/**
 * Where each line leaves its upper card and reaches its lower one. Family lines use
 * the middle of the card. Care links and partners on different rows are drawn
 * differently, so they get their own points beside it: sharing the middle would hide
 * them under the family line and push that line sideways.
 */
export function connectionEnds(
  graph: Pick<GraphResult, 'parents'> & Partial<Pick<GraphResult, 'partners'>>,
  positions: Map<string, Point>,
  cardWidth: number,
) {
  const partnerLinks = new Set((graph.partners || []).map((edge) => edge.id));
  const ends = new Map<string, Ends>();
  for (const edge of graph.parents) {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    if (!source || !target) continue;
    const from = source.x + cardWidth / 2,
      to = target.x + cardWidth / 2;
    if (edge.type !== 'guardian' && !partnerLinks.has(edge.id)) {
      ends.set(edge.id, { from, to });
      continue;
    }
    const side = to >= from ? 1 : -1;
    // Cards almost above each other: one column that suits both keeps the line straight.
    const shared = [PORT, -PORT, PORT + 16, -PORT - 16, PORT + 32, -PORT - 32]
      .map((offset) => from + offset * side)
      .find(
        (x) =>
          onCardEdge(x, from, cardWidth) &&
          onCardEdge(x, to, cardWidth) &&
          Math.abs(x - to) >= PORT / 2,
      );
    ends.set(edge.id, {
      from: shared ?? from + PORT * side,
      to: shared ?? to - PORT * side,
    });
  }
  return ends;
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

type DescentGroup = {
  /** Lineage links from these parents to any of their children. */
  edges: Set<string>;
  /** Card center of each parent. */
  centers: Map<string, number>;
  /** Row of the parents' cards. */
  row: number;
  /** Row of the furthest child: the shared line must reach it. */
  deepest: number;
  /** Card center of each child. */
  targets: Set<number>;
};
/** Everything descending from one set of parents shares one line, whichever row
 * each child sits on. Guardians and cross-row partners keep their own lines,
 * since they are drawn differently and are not part of the couple. */
function descentGroups(
  graph: Pick<GraphResult, 'parents'> & Partial<Pick<GraphResult, 'partners'>>,
  positions: Map<string, Point>,
  cardWidth: number,
) {
  const partnerLinks = new Set((graph.partners || []).map((edge) => edge.id));
  const lineage = graph.parents.filter((edge) => {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    return (
      source &&
      target &&
      target.y > source.y &&
      edge.type !== 'guardian' &&
      !partnerLinks.has(edge.id)
    );
  });
  const parentsOf = new Map<string, Set<string>>();
  for (const edge of lineage) {
    const parents = parentsOf.get(edge.child) || new Set<string>();
    parents.add(edge.parent);
    parentsOf.set(edge.child, parents);
  }
  const groups = new Map<string, DescentGroup & { rows: Set<number> }>();
  for (const edge of lineage) {
    const id = JSON.stringify([...parentsOf.get(edge.child)!].sort());
    const source = positions.get(edge.parent)!,
      target = positions.get(edge.child)!;
    const group = groups.get(id) || {
      edges: new Set<string>(),
      centers: new Map<string, number>(),
      rows: new Set<number>(),
      row: source.y,
      deepest: target.y,
      targets: new Set<number>(),
    };
    group.edges.add(edge.id);
    group.centers.set(edge.parent, source.x + cardWidth / 2);
    group.rows.add(source.y);
    group.deepest = Math.max(group.deepest, target.y);
    group.targets.add(target.x + cardWidth / 2);
    groups.set(id, group);
  }
  const groupOf = new Map<string, string>();
  for (const [id, group] of groups) {
    // Parents placed on different rows cannot join below a single row of cards.
    if (group.rows.size > 1) groups.delete(id);
    else for (const edge of group.edges) groupOf.set(edge, id);
  }
  return { groups: groups as Map<string, DescentGroup>, groupOf };
}
const midpoint = (group: DescentGroup) => {
  const xs = [...group.centers.values()];
  return (Math.min(...xs) + Math.max(...xs)) / 2;
};

type Bus = { id: string; left: number; right: number; sources: Set<number>; targets: Set<number> };
const BUS_CLEARANCE = 8;
const overlaps = (a: Bus, b: Bus) =>
  a.left <= b.right + BUS_CLEARANCE && b.left <= a.right + BUS_CLEARANCE;
/** Crossings when `upper` runs above `lower`: the upper bus's drops to its
 * children pass the lower bus, and the lower bus's stem passes the upper one. */
const crossings = (upper: Bus, lower: Bus) => {
  const within = (x: number, bus: Bus) =>
    x >= bus.left - BUS_CLEARANCE && x <= bus.right + BUS_CLEARANCE;
  let count = 0;
  for (const x of upper.targets) if (within(x, lower)) count++;
  for (const x of lower.sources) if (within(x, upper)) count++;
  return count;
};
/** Larger clusters keep plain first-fit packing; ordering them is quadratic. */
const MAX_ORDERED_CLUSTER = 48;
/** Arrival lanes for one row; lane 0 sits nearest the children. Overlapping
 * buses are stacked so that fewer lines cross another family's bus, and
 * buses that do not overlap share a lane. */
export function arrivalLaneOrder(buses: Bus[]) {
  const order = buses
    .map((bus, index) => ({ bus, index }))
    .sort((a, b) => a.bus.left - b.bus.left || a.bus.id.localeCompare(b.bus.id));
  const lanes = new Array<number>(buses.length).fill(0);
  // Overlapping buses form clusters; only buses within a cluster interact.
  const clusters: (typeof order)[] = [];
  let reach = -Infinity;
  for (const entry of order) {
    if (!clusters.length || entry.bus.left > reach + BUS_CLEARANCE) clusters.push([]);
    clusters.at(-1)!.push(entry);
    reach = Math.max(reach, entry.bus.right);
  }
  for (const cluster of clusters) {
    if (cluster.length > MAX_ORDERED_CLUSTER) {
      const ends: number[] = [];
      for (const { bus, index } of cluster) {
        let lane = ends.findIndex((end) => end + BUS_CLEARANCE < bus.left);
        if (lane < 0) lane = ends.length;
        ends[lane] = bus.right;
        lanes[index] = lane;
      }
      continue;
    }
    // above[i][j]: bus i belongs above bus j, since that crosses fewer lines.
    const above = cluster.map(({ bus }) =>
      cluster.map(
        ({ bus: other }) =>
          bus !== other && overlaps(bus, other) && crossings(bus, other) < crossings(other, bus),
      ),
    );
    const placed: number[] = [];
    const remaining = new Set(cluster.map((_, i) => i));
    while (remaining.size) {
      // Place the bus that the fewest remaining buses must sit below next;
      // left-to-right order breaks ties, as in plain first-fit packing.
      let next = -1,
        waits = Infinity;
      for (const i of remaining) {
        let count = 0;
        for (const j of remaining) if (above[i][j]) count++;
        if (count < waits) {
          next = i;
          waits = count;
        }
      }
      remaining.delete(next);
      const bus = cluster[next].bus;
      const taken = new Set<number>();
      let lowest = 0;
      for (const j of placed) {
        if (!overlaps(bus, cluster[j].bus)) continue;
        const lane = lanes[cluster[j].index];
        taken.add(lane);
        if (above[next][j]) lowest = Math.max(lowest, lane + 1);
      }
      let lane = lowest;
      while (taken.has(lane)) lane++;
      lanes[cluster[next].index] = lane;
      placed.push(next);
    }
  }
  return lanes;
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
  const partnerLinks = new Set((graph.partners || []).map((edge) => edge.id));
  const ownLine = (edge: GraphResult['parents'][number]) =>
    edge.type === 'guardian' || partnerLinks.has(edge.id);
  const parentIds = new Map<string, Set<string>>();
  for (const edge of graph.parents) {
    if (ownLine(edge)) continue;
    const ids = parentIds.get(edge.child) || new Set<string>();
    ids.add(edge.parent);
    parentIds.set(edge.child, ids);
  }
  const { groups, groupOf } = descentGroups(graph, positions, cardWidth);
  const ends = connectionEnds(graph, positions, cardWidth);
  const spansRows = (top: number, bottom: number) => rowIndex.get(bottom)! > rowIndex.get(top)! + 1;
  const families = new Map<
    string,
    {
      edges: string[];
      left: number;
      right: number;
      row: number;
      /** Where lines come down onto the bus, and where they leave it for children. */
      sources: Set<number>;
      targets: Set<number>;
    }
  >();
  const familyIds = new Map<string, string>();
  const departures = new Map<number, Set<string>>();
  for (const edge of graph.parents) {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    if (!source || !target || target.y <= source.y) continue;
    const { from: sx, to: tx } = ends.get(edge.id)!;
    // A care link never shares the family's bus, or siblings of a ward would split
    // from it and the dotted line would run along the solid one.
    const id = ownLine(edge)
      ? JSON.stringify([target.y, edge.parent, sx, partnerLinks.has(edge.id) ? edge.id : 'care'])
      : JSON.stringify([target.y, [...parentIds.get(edge.child)!].sort()]);
    familyIds.set(edge.id, id);
    const groupId = groupOf.get(edge.id);
    const group = groupId ? groups.get(groupId) : undefined;
    const couple = !!group && group.centers.size > 1;
    const family = families.get(id) || {
      edges: [],
      left: Infinity,
      right: -Infinity,
      row: target.y,
      sources: new Set<number>(),
      targets: new Set<number>(),
    };
    family.edges.push(edge.id);
    // The bus starts where the line reaches it: the shared stem or detour column
    // when there is one, otherwise directly below the parent.
    const detour = detours.get(edge.id);
    const from = detour ?? (couple ? midpoint(group!) : sx);
    family.left = Math.min(family.left, from, tx);
    family.right = Math.max(family.right, from, tx);
    family.sources.add(from);
    family.targets.add(tx);
    families.set(id, family);
    if (
      !couple &&
      (detour === undefined
        ? spansRows(source.y, group ? group.deepest : target.y)
        : !onCardEdge(detour, source.x + cardWidth / 2, cardWidth))
    ) {
      const ids = departures.get(source.y) || new Set<string>();
      ids.add(groupId ?? id);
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
    const lanes = arrivalLaneOrder(row.map(([id, family]) => ({ id, ...family })));
    row.forEach(([, family], index) => {
      for (const id of family.edges) result.set(id, { lane: lanes[index] });
    });
    arrivalCounts.set(y, Math.max(0, ...lanes.map((lane) => lane + 1)));
  }
  // Couples whose joining segments do not overlap can share a lane, which keeps
  // rows from growing with every couple. They sit below the long departures.
  const coupleLanes = new Map<string, number>(),
    coupleCounts = new Map<number, number>();
  const couplesByRow = new Map<number, { id: string; left: number; right: number }[]>();
  for (const [id, group] of groups) {
    if (group.centers.size < 2) continue;
    const xs = [...group.centers.values()];
    const planned = [...group.edges].map((edge) => detours.get(edge)).find((x) => x !== undefined);
    const stem = planned ?? midpoint(group);
    const row = couplesByRow.get(group.row) || [];
    row.push({ id, left: Math.min(...xs, stem), right: Math.max(...xs, stem) });
    couplesByRow.set(group.row, row);
  }
  for (const [y, row] of couplesByRow) {
    row.sort((a, b) => a.left - b.left || a.right - b.right || a.id.localeCompare(b.id));
    const ends: number[] = [];
    for (const couple of row) {
      let lane = ends.findIndex((end) => end + 8 < couple.left);
      if (lane < 0) lane = ends.length;
      ends[lane] = couple.right;
      coupleLanes.set(couple.id, lane);
    }
    coupleCounts.set(y, ends.length);
  }
  for (const edge of graph.parents) {
    const source = positions.get(edge.parent),
      target = positions.get(edge.child);
    const lane = result.get(edge.id);
    if (!source || !target || !lane) continue;
    const groupId = groupOf.get(edge.id);
    const group = groupId ? groups.get(groupId) : undefined;
    if (group && group.centers.size > 1)
      lane.departureLane = (departures.get(source.y)?.size || 0) + coupleLanes.get(groupId!)!;
    else {
      const index = [...(departures.get(source.y) || [])]
        .sort()
        .indexOf(groupId ?? familyIds.get(edge.id)!);
      if (index >= 0) lane.departureLane = index;
    }
  }
  const gapLaneCounts = new Map<number, number>();
  const partnerships = lateralLanes(graph, positions, cardWidth);
  for (let i = 1; i < rows.length; i++)
    gapLaneCounts.set(
      rows[i],
      (arrivalCounts.get(rows[i]) || 0) +
        (departures.get(rows[i - 1])?.size || 0) +
        (coupleCounts.get(rows[i - 1]) || 0) +
        (partnerships.laneCounts.get(rows[i]) || 0),
    );
  return {
    edges: result,
    familyIds,
    gapLaneCounts,
    rows,
    rowIndex,
    partnerships,
    groups,
    groupOf,
    ends,
  };
}

/** Vertical trunks for links spanning several rows. A trunk that would pass
 * through an intermediate card moves into the nearest free gap. Couples always
 * get a trunk, since their lines must join; so do all children of one group. */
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
  // Lines already fixed in place: below each parent and above each child.
  type Column = {
    x: number;
    owner: string;
    parent?: string;
    /** Directly below the parent's card, rather than a drop into a child. */
    stub?: boolean;
    top: number;
    bottom: number;
  };
  const columns = new Map<number, Column[]>();
  let columnCount = 0;
  const claim = (column: Column) => {
    const bucket = Math.floor(column.x / 4);
    const list = columns.get(bucket) || [];
    list.push(column);
    columns.set(bucket, list);
    columnCount++;
  };
  for (const id of lanes.edges.keys()) {
    const edge = edges.get(id)!,
      source = positions.get(edge.parent)!,
      target = positions.get(edge.child)!;
    const owner = lanes.groupOf.get(id) ?? lanes.familyIds.get(id)!;
    const below = lanes.rows[lanes.rowIndex.get(source.y)! + 1];
    const above = lanes.rows[lanes.rowIndex.get(target.y)! - 1];
    claim({
      x: lanes.ends.get(id)!.from,
      owner,
      parent: edge.parent,
      stub: true,
      top: source.y + cardHeight,
      bottom: below,
    });
    claim({
      x: lanes.ends.get(id)!.to,
      owner,
      parent: edge.parent,
      top: above + cardHeight,
      bottom: target.y,
    });
  }
  const trunks = new Map<string, number | undefined>();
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
  const plan = (
    owner: string,
    own: Set<string>,
    sx: number,
    targets: number[],
    top: number,
    bottom: number,
    straight: number | undefined,
    /** The middle of the parents; `sx` can be a child's column beside it. */
    middle = sx,
  ) => {
    const key = `${top}:${bottom}`;
    let blocked = obstacleCache.get(key);
    if (!blocked) {
      const intervals = [...positions.values()]
        .filter((point) => point.y > top && point.y < bottom)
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
    const free = (x: number) => !blocked!.some(([left, right]) => x >= left && x <= right);
    const available = (x: number) => {
      const bucket = Math.floor(x / 4);
      for (let b = bucket - 1; b <= bucket + 1; b++)
        for (const column of columns.get(b) || [])
          if (
            column.owner !== owner &&
            // A lone parent's lines all start under their card, so sharing is natural.
            // A couple's stem must still avoid a half-sibling's drop, or that
            // child would read as the other partner's too.
            !(column.parent && own.has(column.parent) && (own.size === 1 || column.stub)) &&
            Math.abs(column.x - x) < 4 &&
            column.top < bottom &&
            column.bottom > top + cardHeight
          )
            return false;
      return true;
    };
    const take = (x: number) => {
      // Only a line directly under the lone parent's card counts as that parent's stub.
      const alone = own.size === 1 && x === middle;
      claim({
        x,
        owner,
        parent: alone ? [...own][0] : undefined,
        stub: alone,
        top: top + cardHeight,
        bottom,
      });
      return x;
    };
    if (free(sx)) {
      if (available(sx)) {
        take(sx);
        return straight;
      }
      // Another family's line runs here; step aside so the two don't read as one.
      for (let step = 1; step <= 12; step++)
        for (const direction of [-1, 1]) {
          const x = sx + direction * 8 * step;
          if (free(x) && available(x)) return take(x);
        }
    }
    const cost = (x: number) =>
      Math.abs(x - sx) + targets.reduce((sum, tx) => sum + Math.abs(x - tx), 0);
    const distance = (a: number, b: number) =>
      cost(a) - cost(b) || Math.abs(a - sx) - Math.abs(b - sx) || a - b;
    let detourX = [...targets, ...blocked.flatMap(([left, right]) => [left - 4, right + 4])]
      .filter(free)
      .sort(distance)[0];
    // Keep unrelated vertical trunks apart, even when they choose the same gap.
    if (!available(detourX)) {
      const candidates: number[] = [];
      // Only occupied detour columns can force us away from a free boundary.
      // Find its first available lane instead of allocating every possible
      // lane for every obstacle and sorting hundreds of thousands of points.
      for (const [left, right] of blocked)
        for (const direction of [-1, 1]) {
          const boundary = direction === -1 ? left : right;
          for (let step = 1; step <= columnCount * 2 + 1; step++) {
            const x = boundary + direction * 4 * step;
            if (free(x) && available(x)) {
              candidates.push(x);
              break;
            }
          }
        }
      detourX = candidates.sort(distance)[0] ?? detourX;
    }
    return take(detourX);
  };
  for (const { id } of order) {
    const edge = edges.get(id)!,
      source = positions.get(edge.parent)!,
      target = positions.get(edge.child)!;
    const groupId = lanes.groupOf.get(id);
    const group = groupId ? lanes.groups.get(groupId) : undefined;
    if (group) {
      if (!trunks.has(groupId!)) {
        const couple = group.centers.size > 1;
        const middle = couple ? midpoint(group) : source.x + cardWidth / 2;
        const nearest = [...group.targets].sort(
          (a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b,
        )[0];
        const sx = Math.abs(nearest - middle) <= STRAIGHTEN ? nearest : middle;
        const straight = couple || sx !== middle ? sx : undefined;
        trunks.set(
          groupId!,
          plan(
            groupId!,
            new Set(group.centers.keys()),
            sx,
            [...group.targets],
            group.row,
            group.deepest,
            straight,
            middle,
          ),
        );
      }
      const trunk = trunks.get(groupId!);
      if (trunk !== undefined) result.set(id, trunk);
      continue;
    }
    const trunk = plan(
      lanes.familyIds.get(id)!,
      new Set([edge.parent]),
      lanes.ends.get(id)!.from,
      [lanes.ends.get(id)!.to],
      source.y,
      target.y,
      undefined,
    );
    if (trunk !== undefined) result.set(id, trunk);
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
