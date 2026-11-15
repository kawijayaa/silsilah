import {
  routedLanes,
  routingConnections,
  CONNECTION_LANE_GAP,
  CONNECTION_MARGIN,
} from './graph-lanes';
import type { GraphResult } from './types';
import { referenceLayoutPriority } from './graph-priority';
export type Point = { x: number; y: number };
export function birthDateKey(dob: string) {
  if (!dob) return '9999-99-99';
  const [year, month = '00', day = '00'] = dob.split('-');
  return `${year}-${month}-${day}`;
}
export const CARD_WIDTH = 320,
  CARD_HEIGHT = 200;
export const COLUMN_GAP = 24,
  ROW_GAP = 120;
const GAP = COLUMN_GAP,
  ROW_HEIGHT = CARD_HEIGHT + ROW_GAP;

/** Iterative SCC search: deep pedigrees must not depend on the call-stack limit. */
function cyclicUnits(edges: Map<string, Set<string>>) {
  const reverse = new Map<string, string[]>();
  for (const [parent, children] of edges) {
    if (!reverse.has(parent)) reverse.set(parent, []);
    for (const child of children) {
      const parents = reverse.get(child) || [];
      parents.push(parent);
      reverse.set(child, parents);
    }
  }
  const seen = new Set<string>(),
    finished: string[] = [];
  for (const start of reverse.keys()) {
    const stack: { id: string; exit: boolean }[] = [{ id: start, exit: false }];
    while (stack.length) {
      const { id, exit } = stack.pop()!;
      if (exit) {
        finished.push(id);
        continue;
      }
      if (seen.has(id)) continue;
      seen.add(id);
      stack.push({ id, exit: true });
      for (const child of edges.get(id) || [])
        if (!seen.has(child)) stack.push({ id: child, exit: false });
    }
  }
  seen.clear();
  const result = new Set<string>();
  for (const start of finished.reverse()) {
    if (seen.has(start)) continue;
    const component: string[] = [],
      stack = [start];
    seen.add(start);
    while (stack.length) {
      const id = stack.pop()!;
      component.push(id);
      for (const parent of reverse.get(id) || [])
        if (!seen.has(parent)) {
          seen.add(parent);
          stack.push(parent);
        }
    }
    if (component.length > 1 || edges.get(start)?.has(start))
      for (const id of component) result.add(id);
  }
  return result;
}
/** A deterministic full-tree layout with grouped partners and family branches.
 * All records receive a position. Secondary parents remain edges in the graph.
 * If grouping partners would introduce a cycle, use separate cards instead.
 */
export function layoutFullTree(
  graph: Pick<GraphResult, 'people' | 'parents' | 'partners'>,
  routingParents = graph.parents,
  reference?: string,
): Map<string, Point> {
  const people = new Map(graph.people.map((p) => [p.id, p])),
    representatives = new Map(graph.people.map((p) => [p.id, p.id]));
  // Parse dates and collate IDs once. Repeated alignment/cohort comparisons
  // should only compare numbers, including on large trees with equal years.
  const birthDates = new Map(graph.people.map((person) => [person.id, birthDateKey(person.dob)]));
  const orderedMembers = [...people.keys()].sort((a, b) => {
    const first = birthDates.get(a)!,
      second = birthDates.get(b)!;
    return first < second ? -1 : first > second ? 1 : a.localeCompare(b);
  });
  const memberOrder = new Map(orderedMembers.map((id, index) => [id, index]));
  const compareMembers = (a: string, b: string) => memberOrder.get(a)! - memberOrder.get(b)!;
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
  // Two parents of one child sit side by side like a couple, even when no
  // partnership is recorded; otherwise they compete for the same space above
  // their child and end up far apart.
  const partnered = new Set(
    graph.partners.flatMap((link) => [`${link.a}|${link.b}`, `${link.b}|${link.a}`]),
  );
  const parentsByChild = new Map<string, Set<string>>();
  for (const link of graph.parents)
    if (link.type !== 'guardian' && people.has(link.parent) && people.has(link.child))
      parentsByChild.set(
        link.child,
        (parentsByChild.get(link.child) || new Set()).add(link.parent),
      );
  const coParents = new Map<string, { a: string; b: string }>();
  for (const parents of parentsByChild.values()) {
    if (parents.size !== 2) continue;
    const [a, b] = [...parents].sort();
    if (!partnered.has(`${a}|${b}`)) coParents.set(`${a}|${b}`, { a, b });
  }
  const placementPartners = [...graph.partners, ...coParents.values()];
  for (const link of placementPartners) {
    if (people.has(link.a) && people.has(link.b)) representatives.set(root(link.b), root(link.a));
  }
  const lineage = graph.parents.filter(
    (link) => link.type !== 'guardian' && people.has(link.parent) && people.has(link.child),
  );
  // In a filtered view, a ward's biological parents may be absent. Place the
  // ward below their guardian instead of presenting them as an ancestor/root.
  // Recorded lineage takes precedence, and care links must not introduce cycles.
  const recordedParents = new Set(lineage.map((link) => link.child));
  const placementChildren = new Map<string, Set<string>>();
  const addPlacementEdge = (parent: string, child: string) => {
    const children = placementChildren.get(root(parent)) || new Set<string>();
    children.add(root(child));
    placementChildren.set(root(parent), children);
  };
  for (const link of lineage) addPlacementEdge(link.parent, link.child);
  for (const link of graph.parents
    .filter((edge) => edge.type === 'guardian')
    .sort((a, b) => a.id.localeCompare(b.id))) {
    if (!people.has(link.parent) || !people.has(link.child) || recordedParents.has(link.child))
      continue;
    const parent = root(link.parent),
      seen = new Set<string>(),
      queue = [root(link.child)];
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      if (seen.has(id)) continue;
      seen.add(id);
      for (const child of placementChildren.get(id) || []) if (!seen.has(child)) queue.push(child);
    }
    if (seen.has(parent)) continue;
    lineage.push(link);
    addPlacementEdge(link.parent, link.child);
  }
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
    // Only dissolve partnership components participating in an ancestry cycle.
    // One inter-generation marriage must not split every unrelated couple.
    const edges = new Map<string, Set<string>>();
    for (const link of lineage) {
      const parent = root(link.parent),
        children = edges.get(parent) || new Set<string>();
      children.add(root(link.child));
      edges.set(parent, children);
    }
    const cyclic = cyclicUnits(edges);
    groupOf = (id) => (cyclic.has(root(id)) ? id : root(id));
    projected = generations(groupOf);
  }
  if (!projected) {
    const origin = reference && people.has(reference) ? memberOrder.get(reference)! : 0;
    return new Map(
      orderedMembers.map((id, i) => [id, { x: (i - origin) * (CARD_WIDTH + GAP), y: 0 }]),
    );
  }
  const { groups, rank } = projected;
  const memberPriority = referenceLayoutPriority(graph, reference);
  const groupPriority = new Map(
    [...groups].map(([id, members]) => [
      id,
      Math.max(...members.map((member) => memberPriority.get(member) || 1)),
    ]),
  );
  const blockPriority = (ids: string[]) => Math.max(...ids.map((id) => groupPriority.get(id)!));
  // Give siblings the same generation even when one spouse has a deeper
  // recorded ancestry. Keep these rank groups separate from couple/card units.
  const rankRepresentatives = new Map([...groups.keys()].map((id) => [id, id]));
  const rankRoot = (id: string): string => {
    let current = id;
    while (rankRepresentatives.get(current) !== current)
      current = rankRepresentatives.get(current)!;
    while (id !== current) {
      const next = rankRepresentatives.get(id)!;
      rankRepresentatives.set(id, current);
      id = next;
    }
    return current;
  };
  for (const children of projected.edges.values()) {
    const ids = [...children];
    for (let index = 1; index < ids.length; index++)
      rankRepresentatives.set(rankRoot(ids[index]), rankRoot(ids[0]));
  }
  const rankEdges = new Map<string, Set<string>>();
  const rankDegrees = new Map([...groups.keys()].map((id) => [rankRoot(id), 0]));
  let validSiblingRanks = true;
  for (const [parent, children] of projected.edges)
    for (const child of children) {
      const a = rankRoot(parent),
        b = rankRoot(child);
      if (a === b) {
        validSiblingRanks = false;
        continue;
      }
      const descendants = rankEdges.get(a) || new Set<string>();
      if (!descendants.has(b)) rankDegrees.set(b, rankDegrees.get(b)! + 1);
      descendants.add(b);
      rankEdges.set(a, descendants);
    }
  const rankQueue = [...rankDegrees.keys()].filter((id) => rankDegrees.get(id) === 0);
  const siblingRank = new Map([...rankDegrees.keys()].map((id) => [id, 0]));
  for (let index = 0; index < rankQueue.length; index++)
    for (const child of rankEdges.get(rankQueue[index]) || []) {
      siblingRank.set(
        child,
        Math.max(siblingRank.get(child)!, siblingRank.get(rankQueue[index])! + 1),
      );
      rankDegrees.set(child, rankDegrees.get(child)! - 1);
      if (rankDegrees.get(child) === 0) rankQueue.push(child);
    }
  if (validSiblingRanks && rankQueue.length === rankDegrees.size) {
    for (const id of [...rankQueue].reverse()) {
      const children = [...(rankEdges.get(id) || [])];
      if (children.length)
        siblingRank.set(id, Math.min(...children.map((child) => siblingRank.get(child)!)) - 1);
    }
    for (const id of groups.keys()) rank.set(id, siblingRank.get(rankRoot(id))!);
  } else {
    // Inter-generation marriages can make sibling equality impossible. Keep
    // valid parent-before-child ranks rather than flattening an ancestry cycle.
    for (const id of [...groups.keys()].sort((a, b) => rank.get(b)! - rank.get(a)!)) {
      const descendants = [...(projected.edges.get(id) || [])];
      if (descendants.length)
        rank.set(id, Math.min(...descendants.map((child) => rank.get(child)!)) - 1);
    }
  }
  const lineCounts = new Map<string, number>();
  for (const link of lineage) {
    const key = `${groupOf(link.parent)}|${groupOf(link.child)}`;
    lineCounts.set(key, (lineCounts.get(key) || 0) + 1);
  }
  shortenSkippedRows(
    projected.edges,
    rank,
    (parent, child) => lineCounts.get(`${parent}|${child}`) || 1,
  );
  const primaryParent = new Map<string, string>();
  for (const members of groups.values()) members.sort(compareMembers);
  const oldestMembers = new Map([...groups].map(([id, members]) => [id, members[0]]));
  // Cache the DOB order once; layout sweeps compare thousands of groups.
  const groupOrder = new Map(
    [...groups.keys()]
      .sort((a, b) => compareMembers(oldestMembers.get(a)!, oldestMembers.get(b)!))
      .map((id, index) => [id, index]),
  );
  const compareGroups = (a: string, b: string) => groupOrder.get(a)! - groupOrder.get(b)!;
  // A couple can belong to either spouse's family. Reference proximity wins,
  // then the number of siblings, so marriage does not split that sibling set.
  const parentCandidates = new Map<string, Set<string>>();
  const childrenByParent = new Map<string, Map<string, string>>();
  for (const link of lineage) {
    const child = groupOf(link.child),
      parent = groupOf(link.parent);
    const candidates = parentCandidates.get(child) || new Set<string>();
    candidates.add(parent);
    parentCandidates.set(child, candidates);
    const children = childrenByParent.get(parent) || new Map<string, string>();
    const previous = children.get(child);
    if (!previous || compareMembers(link.child, previous) < 0) children.set(child, link.child);
    childrenByParent.set(parent, children);
  }
  const siblingCounts = new Map<string, number>();
  for (const candidates of parentCandidates.values())
    for (const parent of candidates)
      siblingCounts.set(parent, (siblingCounts.get(parent) || 0) + 1);
  for (const [child, candidates] of parentCandidates)
    primaryParent.set(
      child,
      [...candidates].sort(
        (a, b) =>
          groupPriority.get(b)! - groupPriority.get(a)! ||
          siblingCounts.get(b)! - siblingCounts.get(a)! ||
          compareGroups(a, b),
      )[0],
    );
  // Within a family, compare the actual children, never their spouses' dates.
  // Cache keys after choosing the owner; the repeated sweeps must use the same
  // order even for unknown birthdays and couples connected to both families.
  const siblingMembers = new Map(
    [...primaryParent].map(([child, parent]) => [child, childrenByParent.get(parent)!.get(child)!]),
  );
  // The reference can have siblings through several unpartnered parent sets
  // (half-siblings, biological and adoptive families). Keep that immediate
  // sibling circle together without inventing parent links for ownership.
  const referenceParents = new Set(
    lineage
      .filter((link) => link.child === reference && link.type !== 'guardian')
      .map((link) => link.parent),
  );
  const referenceSiblings = new Map<string, string>();
  for (const link of lineage) {
    if (link.type === 'guardian' || !referenceParents.has(link.parent)) continue;
    const child = groupOf(link.child),
      previous = referenceSiblings.get(child);
    if (!previous || compareMembers(link.child, previous) < 0)
      referenceSiblings.set(child, link.child);
  }
  for (const [id, member] of referenceSiblings) siblingMembers.set(id, member);
  const referenceOwner =
    reference && people.has(reference) ? primaryParent.get(groupOf(reference)) : undefined;
  const siblingOrder = new Map(
    [...groups.keys()]
      .sort((a, b) =>
        compareMembers(
          siblingMembers.get(a) || oldestMembers.get(a)!,
          siblingMembers.get(b) || oldestMembers.get(b)!,
        ),
      )
      .map((id, index) => [id, index]),
  );
  const compareSiblings = (a: string, b: string) => siblingOrder.get(a)! - siblingOrder.get(b)!;
  const siblingCohorts = (ids: string[]) => {
    const cohorts = new Map<string, string[]>();
    for (const id of ids) {
      const owner = (referenceSiblings.has(id) && referenceOwner) || primaryParent.get(id) || id;
      const members = cohorts.get(owner) || [];
      members.push(id);
      cohorts.set(owner, members);
    }
    for (const members of cohorts.values()) members.sort(compareSiblings);
    return cohorts;
  };
  // A remarried member sits between former/current partners when the partnership
  // component is a path. Sorting every spouse by DOB alone can hide a connection
  // behind the intervening person's card.
  const partnerNeighbors = new Map<string, Set<string>>();
  for (const link of placementPartners)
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
      ) {
        // More than two partners cannot all be adjacent to one shared member.
        // Put the busiest member in the middle to shorten the longest links;
        // reference proximity and birthdays resolve equal-degree choices.
        const hub = [...members].sort(
          (a, b) =>
            (partnerNeighbors.get(b)?.size || 0) - (partnerNeighbors.get(a)?.size || 0) ||
            (memberPriority.get(b) || 1) - (memberPriority.get(a) || 1) ||
            compareMembers(a, b),
        )[0];
        const ordered = members.filter((member) => member !== hub);
        ordered.splice(Math.floor(members.length / 2), 0, hub);
        groups.set(id, ordered);
        continue;
      }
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
  // Partners read man on the left, woman on the right where possible. Flipping a
  // whole unit keeps remarriage chains and hubs adjacent; unrecorded or same
  // gender pairs keep the birthday order.
  const gender = (id: string) => people.get(id)?.gender;
  for (const [id, members] of groups) {
    let balance = 0;
    for (let index = 1; index < members.length; index++) {
      const left = members[index - 1],
        right = members[index];
      if (!partnerNeighbors.get(left)?.has(right)) continue;
      if (gender(left) === 'male' && gender(right) === 'female') balance++;
      if (gender(left) === 'female' && gender(right) === 'male') balance--;
    }
    if (balance < 0) groups.set(id, [...members].reverse());
  }
  const unitWidth = (id: string) => groups.get(id)!.length * (CARD_WIDTH + GAP) - GAP;
  // Reserve descendants' space in their ancestors' slots. A couple with three
  // children needs that children's width even though its own cards are narrower.
  const ownedChildren = new Map<string, string[]>();
  for (const [child, parent] of primaryParent) {
    const children = ownedChildren.get(parent) || [];
    children.push(child);
    ownedChildren.set(parent, children);
  }
  const slotWidths = new Map<string, number>();
  for (const id of [...groups.keys()].sort((a, b) => rank.get(b)! - rank.get(a)!)) {
    const children = ownedChildren.get(id) || [];
    slotWidths.set(
      id,
      Math.max(
        unitWidth(id),
        children.reduce((sum, child) => sum + unitWidth(child), 0) +
          Math.max(0, children.length - 1) * GAP,
      ),
    );
  }
  const slotWidth = (id: string) => slotWidths.get(id)!;
  const positions = new Map<string, Point>();
  let initialLeft = 0;
  for (const id of [...groups.keys()].sort(compareGroups)) {
    groups.get(id)!.forEach((member, index) =>
      positions.set(member, {
        x: initialLeft + index * (CARD_WIDTH + GAP),
        y: rank.get(id)! * ROW_HEIGHT,
      }),
    );
    initialLeft += unitWidth(id) + GAP;
  }
  // Keep descendants under their owning ancestor unit. Independent row
  // compaction loses that anchor and can strand children across the canvas.
  const childIdsByGroup = new Map<string, Set<string>>();
  for (const link of lineage) {
    const parent = groupOf(link.parent),
      ids = childIdsByGroup.get(parent) || new Set<string>();
    ids.add(link.child);
    childIdsByGroup.set(parent, ids);
  }
  const rows = new Map<number, string[]>();
  for (const id of groups.keys()) {
    const y = positions.get(groups.get(id)![0])!.y;
    const row = rows.get(y) || [];
    row.push(id);
    rows.set(y, row);
  }
  const leftOf = (id: string) => positions.get(groups.get(id)![0])!.x;
  const centreOf = (id: string) => leftOf(id) + unitWidth(id) / 2;
  const put = (id: string, left: number, y: number) =>
    groups
      .get(id)!
      .forEach((member, index) =>
        positions.set(member, { x: left + index * (CARD_WIDTH + GAP), y }),
      );
  type Block = { ids: string[]; offsets: number[]; width: number; desired: number };
  const place = (blocks: Block[], y: number) => {
    let base = 0;
    const bases: number[] = [],
      pools: { first: number; last: number; sum: number; count: number }[] = [];
    blocks.forEach((block, index) => {
      bases.push(base);
      const weight = blockPriority(block.ids);
      pools.push({
        first: index,
        last: index,
        sum: (block.desired - base) * weight,
        count: weight,
      });
      while (pools.length > 1) {
        const right = pools.at(-1)!,
          left = pools.at(-2)!;
        if (left.sum / left.count <= right.sum / right.count) break;
        pools.splice(-2, 2, {
          first: left.first,
          last: right.last,
          sum: left.sum + right.sum,
          count: left.count + right.count,
        });
      }
      base += block.width + GAP;
    });
    for (const pool of pools)
      for (let i = pool.first; i <= pool.last; i++) {
        const left = bases[i] + pool.sum / pool.count;
        blocks[i].ids.forEach((id, index) => put(id, left + blocks[i].offsets[index], y));
      }
  };
  // Start with compact rows, then align family units together. Do not apply
  // independent row compaction after ancestor anchors have been settled.
  for (const [y, ids] of rows) {
    ids.sort((a, b) => leftOf(a) - leftOf(b));
    const width = ids.reduce((total, id) => total + unitWidth(id), 0) + (ids.length - 1) * GAP;
    let left = -width / 2;
    for (const id of ids) {
      put(id, left, y);
      left += unitWidth(id) + GAP;
    }
  }
  const incoming = new Map<string, { parent: string; child: string }[]>();
  for (const link of lineage) {
    const id = groupOf(link.child),
      links = incoming.get(id) || [];
    if (!links.some((edge) => edge.parent === groupOf(link.parent) && edge.child === link.child))
      links.push({ parent: groupOf(link.parent), child: link.child });
    incoming.set(id, links);
  }
  const orderedRows = [...rows.keys()].sort((a, b) => a - b);
  for (let pass = 0; pass < 4; pass++) {
    // Parents follow actual descendants, including both spouses' ancestries.
    for (const y of [...orderedRows].reverse()) {
      const blocks = rows
        .get(y)!
        .map((id) => {
          const centres = [...(childIdsByGroup.get(id) || [])].map(
            (child) => positions.get(child)!.x + CARD_WIDTH / 2,
          );
          const desired = centres.length
            ? (Math.min(...centres) + Math.max(...centres)) / 2 - unitWidth(id) / 2
            : leftOf(id);
          return {
            ids: [id],
            offsets: [(slotWidth(id) - unitWidth(id)) / 2],
            width: slotWidth(id),
            desired: desired - (slotWidth(id) - unitWidth(id)) / 2,
          };
        })
        .sort((a, b) => a.desired - b.desired || compareGroups(a.ids[0], b.ids[0]));
      place(blocks, y);
    }
    // A sibling block is centred on its ancestors as a whole. Spouses remain
    // adjacent; only actual child centres determine the family anchor.
    for (const y of orderedRows) {
      const cohorts = siblingCohorts(rows.get(y)!);
      const blocks = [...cohorts]
        .map(([owner, ids]) => {
          ids.sort(compareSiblings);
          let width = 0;
          const offsets = ids.map((id) => {
            const offset = width + (slotWidth(id) - unitWidth(id)) / 2;
            width += slotWidth(id) + GAP;
            return offset;
          });
          width -= GAP;
          const first = ids[0];
          const anchorsByParent = new Map<string, number[]>();
          ids.forEach((id, index) => {
            for (const link of incoming.get(id) || []) {
              const anchors = anchorsByParent.get(link.parent) || [];
              anchors.push(
                offsets[index] +
                  groups.get(id)!.indexOf(link.child) * (CARD_WIDTH + GAP) +
                  CARD_WIDTH / 2,
              );
              anchorsByParent.set(link.parent, anchors);
            }
          });
          const targets = [...anchorsByParent].map(
            ([parent, anchors]) =>
              centreOf(parent) - (Math.min(...anchors) + Math.max(...anchors)) / 2,
          );
          const desired = targets.length
            ? targets.reduce((sum, value) => sum + value, 0) / targets.length
            : leftOf(first);
          return { ids, offsets, width, desired };
        })
        .sort(
          (a, b) =>
            a.desired + a.width / 2 - b.desired - b.width / 2 || compareGroups(a.ids[0], b.ids[0]),
        );
      place(blocks, y);
    }
  }
  // Descendants are the final horizontal anchors. Each generation keeps one row:
  // competing ancestry moves sideways rather than onto extra rows, since lines
  // into a stacked row have to pass the cards above it.
  for (const y of [...orderedRows].reverse()) {
    // Move whole sibling cohorts; separating their couple units here
    // used to undo the sibling grouping from the earlier alignment sweeps.
    const desiredByGroup = new Map<string, number>();
    for (const id of rows.get(y)!) {
      const centres = [...(childIdsByGroup.get(id) || [])].map(
        (child) => positions.get(child)!.x + CARD_WIDTH / 2,
      );
      desiredByGroup.set(
        id,
        centres.length
          ? (Math.min(...centres) + Math.max(...centres)) / 2 - unitWidth(id) / 2
          : leftOf(id),
      );
    }
    const blocks = [...siblingCohorts(rows.get(y)!)]
      .map(([owner, ids]) => {
        // Nearby family must read in birthday order on a single row. Remote
        // ancestry may follow descendant anchors to avoid very long lines.
        const keepSiblingOrder = (groupPriority.get(owner) || 1) >= 16;
        // A sibling without descendants is free to move beside the family.
        // Its stale position must not force a new vertical tier or displace
        // siblings whose children already provide their horizontal anchors.
        const anchored = ids.filter((id) => childIdsByGroup.get(id)?.size);
        const occupied = anchored.map((id) => ({
          left: desiredByGroup.get(id)!,
          right: desiredByGroup.get(id)! + unitWidth(id),
        }));
        if (anchored.length)
          for (const id of ids.filter((id) => !childIdsByGroup.get(id)?.size)) {
            const next = anchored.find((other) => compareSiblings(id, other) < 0);
            const anchor = next || anchored.at(-1)!;
            const direction = next ? -1 : 1;
            let left =
              direction < 0
                ? desiredByGroup.get(anchor)! - GAP - unitWidth(id)
                : desiredByGroup.get(anchor)! + unitWidth(anchor) + GAP;
            let collision;
            while (
              (collision = occupied.find(
                (slot) =>
                  left < slot.right + GAP - 0.001 && left + unitWidth(id) + GAP > slot.left + 0.001,
              ))
            )
              left = direction < 0 ? collision.left - GAP - unitWidth(id) : collision.right + GAP;
            desiredByGroup.set(id, left);
            occupied.push({ left, right: left + unitWidth(id) });
          }
        // Follow descendant anchors when their branches already occupy a row;
        // DOB remains the tie-breaker and the order for siblings without children.
        ids.sort(
          keepSiblingOrder
            ? compareSiblings
            : (a, b) => desiredByGroup.get(a)! - desiredByGroup.get(b)! || compareSiblings(a, b),
        );
        place(
          ids.map((id) => ({
            ids: [id],
            offsets: [0],
            width: unitWidth(id),
            desired: desiredByGroup.get(id)!,
          })),
          y,
        );
        const desired = leftOf(ids[0]);
        const offsets = ids.map((id) => leftOf(id) - desired);
        const width = Math.max(...ids.map((id, index) => offsets[index] + unitWidth(id)));
        return { ids, offsets, width, desired };
      })
      .sort((a, b) => a.desired - b.desired || compareGroups(a.ids[0], b.ids[0]));
    place(blocks, y);
  }
  // Plan lanes on the drawn coordinates: shifting afterwards rounds x values,
  // and routing compares them exactly. Snap away the floating-point noise that
  // record order leaves, so routing ties resolve the same way for any order.
  const origin = reference ? (positions.get(reference)?.x ?? 0) : 0;
  for (const point of positions.values()) point.x = Math.round((point.x - origin) * 1000) / 1000;
  // Reserve readable lanes instead of squeezing every relationship into a fixed gap.
  // Lanes are planned on the final geometry, which can need more lanes than the
  // provisional evenly spaced rows did; widen any short gap until it all fits.
  const routingGraph = { parents: routingParents, partners: graph.partners };
  const rowYs = [...new Set([...positions.values()].map((point) => point.y))].sort((a, b) => a - b);
  const rowOf = new Map(rowYs.map((y, index) => [y, index]));
  const members = [...positions.values()].map((point) => [point, rowOf.get(point.y)!] as const);
  const needed = rowYs.map(() => 0);
  for (let attempt = 0; attempt < 4; attempt++) {
    const lanes = routedLanes(
      { ...routingGraph, parents: routingConnections(routingGraph, positions) },
      positions,
      CARD_WIDTH,
      CARD_HEIGHT,
    );
    let grew = false;
    lanes.rows.forEach((y, index) => {
      const count = lanes.gapLaneCounts.get(y) || 0;
      if (count > needed[index]) {
        needed[index] = count;
        grew = true;
      }
    });
    if (!grew) break;
    let top = 0;
    const vertical = needed.map((count, index) => {
      if (index)
        top += CARD_HEIGHT + Math.max(ROW_GAP, 2 * CONNECTION_MARGIN + count * CONNECTION_LANE_GAP);
      return top;
    });
    for (const [point, index] of members) point.y = vertical[index];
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

/** Cost of a parent line passing one row of cards, against siblings sitting on different rows. */
const SKIPPED_ROW_COST = 4,
  SPLIT_SIBLING_COST = 1;
/**
 * Equal sibling rows and deep ancestry can leave a parent several rows above a
 * child, so the line passes the cards in between. Shift a family block — a unit
 * plus the relatives that only lead into it — up or down whenever that removes
 * more skipped rows than it adds. Parents always stay above their children.
 */
function shortenSkippedRows(
  childEdges: Map<string, Set<string>>,
  rank: Map<string, number>,
  /** Drawn lines between two units: one per parent in the unit. */
  lines: (parent: string, child: string) => number,
) {
  const parentEdges = new Map<string, Set<string>>();
  for (const [parent, children] of childEdges)
    for (const child of children) {
      const parents = parentEdges.get(child) || new Set<string>();
      parents.add(parent);
      parentEdges.set(child, parents);
    }
  const none = new Set<string>();
  const childrenOf = (id: string) => childEdges.get(id) || none,
    parentsOf = (id: string) => parentEdges.get(id) || none;
  const ids = [...rank.keys()].sort((a, b) => rank.get(b)! - rank.get(a)! || a.localeCompare(b));
  const MAX_BLOCK = 256;
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (const start of ids)
      for (const direction of [1, -1] as const) {
        // Moving down, ancestors whose every child is in the block come along;
        // moving up, descendants whose every parent is in the block do.
        const toward = direction > 0 ? childrenOf : parentsOf,
          away = direction > 0 ? parentsOf : childrenOf;
        const block = new Set([start]),
          queue = [start];
        for (let i = 0; i < queue.length && block.size <= MAX_BLOCK; i++)
          for (const relative of away(queue[i]))
            if (!block.has(relative) && [...toward(relative)].every((id) => block.has(id))) {
              block.add(relative);
              queue.push(relative);
            }
        if (block.size > MAX_BLOCK) continue;
        let limit = Infinity;
        for (const id of block)
          for (const other of toward(id))
            if (!block.has(other))
              limit = Math.min(limit, Math.abs(rank.get(other)! - rank.get(id)!) - 1);
        if (!Number.isFinite(limit) || limit < 1) continue;
        // Lines toward the move shorten by d; lines away from it lengthen by d.
        let shortened = 0,
          lengthened = 0;
        const siblings: [number, number][] = [];
        for (const id of block) {
          const count = (other: string, towardChild: boolean) =>
            towardChild ? lines(id, other) : lines(other, id);
          for (const other of toward(id))
            if (!block.has(other)) shortened += count(other, direction > 0);
          for (const other of away(id))
            if (!block.has(other)) lengthened += count(other, direction < 0);
          for (const parent of parentsOf(id))
            if (!block.has(parent))
              for (const sibling of childrenOf(parent))
                if (!block.has(sibling)) siblings.push([rank.get(id)!, rank.get(sibling)!]);
        }
        let best = 0,
          bestGain = 0;
        for (let d = 1; d <= limit; d++) {
          const split = siblings.reduce(
            (sum, [own, other]) =>
              sum + Number(own + d * direction !== other) - Number(own !== other),
            0,
          );
          const gain = SKIPPED_ROW_COST * d * (shortened - lengthened) - SPLIT_SIBLING_COST * split;
          if (gain > bestGain) {
            best = d;
            bestGain = gain;
          }
        }
        if (!best) continue;
        for (const id of block) rank.set(id, rank.get(id)! + best * direction);
        changed = true;
      }
    if (!changed) break;
  }
}
