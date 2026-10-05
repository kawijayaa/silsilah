import type { GraphResult } from './types';
export type Point = { x: number; y: number };
export function birthDateKey(dob: string) {
  if (!dob) return '9999-99-99';
  const [year, month = '00', day = '00'] = dob.split('-');
  return `${year}-${month}-${day}`;
}
export const CARD_WIDTH = 320,
  CARD_HEIGHT = 220;
const GAP = 36,
  ROW_HEIGHT = 300;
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
  const roots = [...groups.keys()].filter((id) => !primaryParent.has(id));
  const unitWidth = (id: string) => groups.get(id)!.length * (CARD_WIDTH + GAP) - GAP;
  const widths = new Map<string, number>();
  for (const start of roots) {
    const stack: { id: string; exit: boolean }[] = [{ id: start, exit: false }];
    while (stack.length) {
      const next = stack.pop()!;
      if (next.exit) {
        const descendants = children.get(next.id) || [];
        widths.set(
          next.id,
          Math.max(
            unitWidth(next.id),
            descendants.reduce((sum, id) => sum + widths.get(id)!, 0) +
              Math.max(0, descendants.length - 1) * GAP,
          ),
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
        width = widths.get(id)!,
        members = groups.get(id)!,
        cardLeft = left + (width - unitWidth(id)) / 2;
      members.forEach((member, index) =>
        positions.set(member, {
          x: cardLeft + index * (CARD_WIDTH + GAP),
          y: rank.get(id)! * ROW_HEIGHT,
        }),
      );
      const childIds = children.get(id) || [],
        childrenWidth =
          childIds.reduce((sum, child) => sum + widths.get(child)!, 0) +
          Math.max(0, childIds.length - 1) * GAP;
      let childLeft = left + (width - childrenWidth) / 2;
      for (const child of childIds) {
        queue.push({ id: child, left: childLeft });
        childLeft += widths.get(child)! + GAP;
      }
    }
    offsetX += widths.get(start)! + 2 * GAP;
  }
  return orderByBirthDate(graph.people, positions, graph.partners);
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
