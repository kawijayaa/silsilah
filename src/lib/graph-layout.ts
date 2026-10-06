import type { GraphResult } from './types';
export type Point = { x: number; y: number };
export function birthDateKey(dob: string) {
  if (!dob) return '9999-99-99';
  const [year, month = '00', day = '00'] = dob.split('-');
  return `${year}-${month}-${day}`;
}
export const CARD_WIDTH = 320,
  CARD_HEIGHT = 220;
export const COLUMN_GAP = 24,
  ROW_GAP = 44;
const GAP = COLUMN_GAP,
  ROW_HEIGHT = CARD_HEIGHT + ROW_GAP;
/** A deterministic full-tree layout with grouped partners and family branches.
 * All records receive a position. Secondary parents remain edges in the graph.
 * If grouping partners would introduce a cycle, use separate cards instead.
 */
export function layoutFullTree(
  graph: Pick<GraphResult, 'people' | 'parents' | 'partners'>,
): Map<string, Point> {
  const people = new Map(graph.people.map((p) => [p.id, p])),
    representatives = new Map(graph.people.map((p) => [p.id, p.id]));
  const root = (id: string): string => {
    let current = id;
    while (representatives.get(current) !== current) current = representatives.get(current)!;
    while (id !== current) {
      const next = representatives.get(id)!;
      representatives.set(id, current);
      id = next;
    }
    return current;
  };
  for (const link of graph.partners) {
    if (people.has(link.a) && people.has(link.b)) representatives.set(root(link.b), root(link.a));
  }
  const lineage = graph.parents.filter(
    (link) => link.type !== 'guardian' && people.has(link.parent) && people.has(link.child),
  );
  function generations(groupOf: (id: string) => string) {
    const groups = new Map<string, string[]>();
    for (const p of graph.people) {
      const group = groupOf(p.id),
        members = groups.get(group);
      if (members) members.push(p.id);
      else groups.set(group, [p.id]);
    }
    const edges = new Map<string, Set<string>>(),
      degrees = new Map([...groups.keys()].map((id) => [id, 0]));
    for (const link of lineage) {
      const a = groupOf(link.parent),
        b = groupOf(link.child);
      if (a === b) return null;
      let children = edges.get(a);
      if (!children) {
        children = new Set();
        edges.set(a, children);
      }
      if (!children.has(b)) {
        children.add(b);
        degrees.set(b, degrees.get(b)! + 1);
      }
    }
    const rank = new Map([...groups.keys()].map((id) => [id, 0])),
      queue = [...groups.keys()].filter((id) => degrees.get(id) === 0);
    for (let i = 0; i < queue.length; i++)
      for (const child of edges.get(queue[i]) || []) {
        rank.set(child, Math.max(rank.get(child)!, (rank.get(queue[i]) || 0) + 1));
        degrees.set(child, degrees.get(child)! - 1);
        if (degrees.get(child) === 0) queue.push(child);
      }
    return queue.length === groups.size ? { groups, edges, rank } : null;
  }
  let groupOf = root,
    projected = generations(groupOf);
  if (!projected) {
    groupOf = (id) => id;
    projected = generations(groupOf);
  }
  if (!projected) {
    return new Map(graph.people.map((p, i) => [p.id, { x: i * (CARD_WIDTH + GAP), y: 0 }]));
  }
  const { groups, rank } = projected;
  const primaryParent = new Map<string, string>(),
    children = new Map<string, string[]>();
  for (const link of lineage) {
    const a = groupOf(link.parent),
      b = groupOf(link.child);
    if (primaryParent.has(b)) continue;
    primaryParent.set(b, a);
    const row = children.get(a);
    if (row) row.push(b);
    else children.set(a, [b]);
  }
  const compareMembers = (a: string, b: string) =>
    birthDateKey(people.get(a)!.dob).localeCompare(birthDateKey(people.get(b)!.dob)) ||
    a.localeCompare(b);
  for (const members of groups.values()) members.sort(compareMembers);
  const oldestMembers = new Map([...groups].map(([id, members]) => [id, members[0]]));
  const compareGroups = (a: string, b: string) =>
    compareMembers(oldestMembers.get(a)!, oldestMembers.get(b)!);
  // A remarried member sits between former/current partners when the partnership
  // component is a path. Sorting every spouse by DOB alone can hide a connection
  // behind the intervening person's card.
  const partnerNeighbors = new Map<string, Set<string>>();
  for (const link of graph.partners)
    if (people.has(link.a) && people.has(link.b)) {
      const a = partnerNeighbors.get(link.a) || new Set<string>(),
        b = partnerNeighbors.get(link.b) || new Set<string>();
      a.add(link.b);
      b.add(link.a);
      partnerNeighbors.set(link.a, a);
      partnerNeighbors.set(link.b, b);
    }
  for (const [id, members] of groups)
    if (members.length > 2) {
      const endpoints = members
        .filter((member) => partnerNeighbors.get(member)?.size === 1)
        .sort(compareMembers);
      if (
        endpoints.length !== 2 ||
        members.some((member) => (partnerNeighbors.get(member)?.size || 0) > 2)
      )
        continue;
      const ordered: string[] = [],
        seen = new Set<string>();
      let next: string | undefined = endpoints[0];
      while (next && !seen.has(next)) {
        ordered.push(next);
        seen.add(next);
        next = [...(partnerNeighbors.get(next) || [])].find((member) => !seen.has(member));
      }
      if (ordered.length === members.length) groups.set(id, ordered);
    }
  for (const siblings of children.values()) siblings.sort(compareGroups);
  const roots = [...groups.keys()].filter((id) => !primaryParent.has(id)).sort(compareGroups);
  const unitWidth = (id: string) => groups.get(id)!.length * (CARD_WIDTH + GAP) - GAP;
  // Anchor a descendant unit on the actual children of this parent unit.
  // Their spouses occupy space but must not pull the children off-centre.
  const childMembers = new Map<string, Set<string>>();
  for (const link of lineage) {
    const parent = groupOf(link.parent),
      child = groupOf(link.child);
    if (primaryParent.get(child) !== parent) continue;
    const members = childMembers.get(child) || new Set<string>();
    members.add(link.child);
    childMembers.set(child, members);
  }
  const childOffsets = new Map<string, number>();
  for (const [id, members] of childMembers) {
    const positions = groups
      .get(id)!
      .flatMap((member, index) =>
        members.has(member) ? [index * (CARD_WIDTH + GAP) + CARD_WIDTH / 2] : [],
      );
    childOffsets.set(id, (Math.min(...positions) + Math.max(...positions)) / 2 - unitWidth(id) / 2);
  }
  const widths = new Map<string, number>(),
    anchors = new Map<string, number>(),
    childPadding = new Map<string, number>();
  for (const start of roots) {
    const stack: { id: string; exit: boolean }[] = [{ id: start, exit: false }];
    while (stack.length) {
      const next = stack.pop()!;
      if (next.exit) {
        const descendants = children.get(next.id) || [];
        const childrenWidth =
          descendants.reduce((sum, id) => sum + widths.get(id)!, 0) +
          Math.max(0, descendants.length - 1) * GAP;
        const last = descendants.at(-1);
        // Centre the parent unit over the actual outer child centres, rather than
        // over descendant branch widths, which can be very asymmetric.
        const anchor = last
          ? (anchors.get(descendants[0])! +
              (childOffsets.get(descendants[0]) || 0) +
              childrenWidth -
              widths.get(last)! +
              anchors.get(last)! +
              (childOffsets.get(last) || 0)) /
            2
          : unitWidth(next.id) / 2;
        const padding = Math.max(0, unitWidth(next.id) / 2 - anchor);
        anchors.set(next.id, anchor + padding);
        childPadding.set(next.id, padding);
        widths.set(
          next.id,
          Math.max(childrenWidth + padding, anchor + padding + unitWidth(next.id) / 2),
        );
      } else {
        stack.push({ id: next.id, exit: true });
        for (const child of children.get(next.id) || []) stack.push({ id: child, exit: false });
      }
    }
  }
  const positions = new Map<string, Point>();
  let offsetX = 0;
  for (const start of roots) {
    const queue = [{ id: start, left: offsetX }];
    for (let i = 0; i < queue.length; i++) {
      const { id, left } = queue[i],
        members = groups.get(id)!,
        cardLeft = left + anchors.get(id)! - unitWidth(id) / 2;
      members.forEach((member, index) =>
        positions.set(member, {
          x: cardLeft + index * (CARD_WIDTH + GAP),
          y: rank.get(id)! * ROW_HEIGHT,
        }),
      );
      const childIds = children.get(id) || [];
      let childLeft = left + childPadding.get(id)!;
      for (const child of childIds) {
        queue.push({ id: child, left: childLeft });
        childLeft += widths.get(child)! + GAP;
      }
    }
    offsetX += widths.get(start)! + 2 * GAP;
  }
  // Both partners can have their own parents. Align every parent unit with its
  // actual children, then resolve row collisions with minimum squared movement.
  // The original forest follows only one parent unit and can strand the other.
  const childIdsByGroup = new Map<string, Set<string>>();
  for (const link of lineage) {
    const group = groupOf(link.parent),
      ids = childIdsByGroup.get(group) || new Set<string>();
    ids.add(link.child);
    childIdsByGroup.set(group, ids);
  }
  const rows = new Map<number, string[]>();
  for (const id of groups.keys()) {
    const y = positions.get(groups.get(id)![0])!.y;
    const row = rows.get(y) || [];
    row.push(id);
    rows.set(y, row);
  }
  for (const y of [...rows.keys()].sort((a, b) => b - a)) {
    const row = rows
      .get(y)!
      .sort((a, b) => positions.get(groups.get(a)![0])!.x - positions.get(groups.get(b)![0])!.x);
    let base = 0;
    const bases: number[] = [],
      blocks: { first: number; last: number; sum: number; count: number }[] = [];
    row.forEach((id, index) => {
      const members = groups.get(id)!,
        current = positions.get(members[0])!.x;
      const childCentres = [...(childIdsByGroup.get(id) || [])].map(
        (child) => positions.get(child)!.x + CARD_WIDTH / 2,
      );
      const desired = childCentres.length
        ? (Math.min(...childCentres) + Math.max(...childCentres)) / 2 - unitWidth(id) / 2
        : current;
      bases.push(base);
      blocks.push({ first: index, last: index, sum: desired - base, count: 1 });
      while (blocks.length > 1) {
        const right = blocks[blocks.length - 1],
          left = blocks[blocks.length - 2];
        if (left.sum / left.count <= right.sum / right.count) break;
        blocks.splice(-2, 2, {
          first: left.first,
          last: right.last,
          sum: left.sum + right.sum,
          count: left.count + right.count,
        });
      }
      base += unitWidth(id) + GAP;
    });
    for (const block of blocks)
      for (let i = block.first; i <= block.last; i++) {
        const left = bases[i] + block.sum / block.count;
        groups
          .get(row[i])!
          .forEach((member, index) =>
            positions.set(member, { x: left + index * (CARD_WIDTH + GAP), y }),
          );
      }
  }
  return positions;
}

export function orderByBirthDate(
  people: Pick<GraphResult['people'][number], 'id' | 'dob'>[],
  positions: Map<string, Point>,
  partners: GraphResult['partners'] = [],
) {
  const dates = new Map(people.map((p) => [p.id, birthDateKey(p.dob)]));
  const rows = new Map<number, string[]>();
  for (const [id, point] of positions) {
    const row = rows.get(point.y) || [];
    row.push(id);
    rows.set(point.y, row);
  }
  const result = new Map(positions);
  for (const ids of rows.values()) {
    const members = new Set(ids);
    const groups = new Map(ids.map((id) => [id, id]));
    const root = (id: string): string => {
      let current = id;
      while (groups.get(current) !== current) current = groups.get(current)!;
      return current;
    };
    for (const pair of partners) {
      if (members.has(pair.a) && members.has(pair.b)) groups.set(root(pair.b), root(pair.a));
    }
    const compare = (a: string, b: string) =>
      (dates.get(a) || '').localeCompare(dates.get(b) || '') || a.localeCompare(b);
    const units = new Map<string, string[]>();
    for (const id of ids) {
      const unit = root(id);
      const unitMembers = units.get(unit) || [];
      unitMembers.push(id);
      units.set(unit, unitMembers);
    }
    const ordered = [...units.values()]
      .map((unit) => unit.sort(compare))
      .sort((a, b) => compare(a[0], b[0]))
      .flat();
    const slots = ids.map((id) => positions.get(id)!.x);
    const left =
      (Math.min(...slots) + Math.max(...slots) - (ids.length - 1) * (CARD_WIDTH + GAP)) / 2;
    ordered.forEach((id, i) =>
      result.set(id, { x: left + i * (CARD_WIDTH + GAP), y: positions.get(id)!.y }),
    );
  }
  return result;
}
