import { connectionLanes, CONNECTION_LANE_GAP, CONNECTION_MARGIN } from './graph-lanes';
import type { GraphResult } from './types';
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
/** A deterministic full-tree layout with grouped partners and family branches.
 * All records receive a position. Secondary parents remain edges in the graph.
 * If grouping partners would introduce a cycle, use separate cards instead.
 */
export function layoutFullTree(
  graph: Pick<GraphResult, 'people' | 'parents' | 'partners'>,
  routingParents = graph.parents,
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
    groupOf = (id) => id;
    projected = generations(groupOf);
  }
  if (!projected) {
    return new Map(graph.people.map((p, i) => [p.id, { x: i * (CARD_WIDTH + GAP), y: 0 }]));
  }
  const { groups, rank } = projected;
  // Give siblings the same generation even when one spouse has a deeper
  // recorded ancestry. Keep these rank groups separate from couple/card units.
  const rankRepresentatives = new Map([...groups.keys()].map((id) => [id, id]));
  const rankRoot = (id: string): string => {
    const parent = rankRepresentatives.get(id)!;
    if (parent === id) return id;
    const result = rankRoot(parent);
    rankRepresentatives.set(id, result);
    return result;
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
  const primaryParent = new Map<string, string>();
  for (const link of lineage) {
    const a = groupOf(link.parent),
      b = groupOf(link.child);
    if (primaryParent.has(b)) continue;
    primaryParent.set(b, a);
  }
  const compareMembers = (a: string, b: string) =>
    birthDateKey(people.get(a)!.dob).localeCompare(birthDateKey(people.get(b)!.dob)) ||
    a.localeCompare(b);
  for (const members of groups.values()) members.sort(compareMembers);
  const oldestMembers = new Map([...groups].map(([id, members]) => [id, members[0]]));
  // Cache the DOB order once; layout sweeps compare thousands of groups.
  const groupOrder = new Map(
    [...groups.keys()]
      .sort((a, b) => compareMembers(oldestMembers.get(a)!, oldestMembers.get(b)!))
      .map((id, index) => [id, index]),
  );
  const compareGroups = (a: string, b: string) => groupOrder.get(a)! - groupOrder.get(b)!;
  // A couple can belong to either spouse's birth family. Prefer the parent
  // family with more sibling units so marriage does not split that sibling set.
  const parentCandidates = new Map<string, Set<string>>();
  for (const link of lineage) {
    const child = groupOf(link.child),
      parent = groupOf(link.parent);
    const candidates = parentCandidates.get(child) || new Set<string>();
    candidates.add(parent);
    parentCandidates.set(child, candidates);
  }
  const siblingCounts = new Map<string, number>();
  for (const candidates of parentCandidates.values())
    for (const parent of candidates)
      siblingCounts.set(parent, (siblingCounts.get(parent) || 0) + 1);
  for (const [child, candidates] of parentCandidates)
    primaryParent.set(
      child,
      [...candidates].sort(
        (a, b) => siblingCounts.get(b)! - siblingCounts.get(a)! || compareGroups(a, b),
      )[0],
    );
  const siblingCohorts = (ids: string[]) => {
    const cohorts = new Map<string, string[]>();
    for (const id of ids) {
      const owner = primaryParent.get(id) || id;
      const members = cohorts.get(owner) || [];
      members.push(id);
      cohorts.set(owner, members);
    }
    for (const members of cohorts.values()) members.sort(compareGroups);
    return cohorts;
  };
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
      pools.push({ first: index, last: index, sum: block.desired - base, count: 1 });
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
          ids.sort(compareGroups);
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
  // Descendants are the final horizontal anchors. When spouses' ancestry
  // competes for the same space, stagger those ancestor units vertically instead
  // of pushing their children across the canvas. Each generation occupies its
  // own band, so every parent remains above every child.
  const tierRows = new Map<number, string[][]>();
  for (const y of [...orderedRows].reverse()) {
    // Move/tier whole sibling cohorts; separating their couple units here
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
    const blocks = [...siblingCohorts(rows.get(y)!).values()]
      .map((ids) => {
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
            const next = anchored.find((other) => compareGroups(id, other) < 0);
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
        ids.sort((a, b) => desiredByGroup.get(a)! - desiredByGroup.get(b)! || compareGroups(a, b));
        place(
          ids.map((id) => ({
            ids: [id],
            offsets: [0],
            width: unitWidth(id),
            desired: desiredByGroup.get(id)!,
          })),
          y,
        );
        const needsInternalTiers = ids.some(
          (id) => Math.abs(leftOf(id) - desiredByGroup.get(id)!) > CARD_WIDTH / 2 + GAP / 2 + 0.001,
        );
        const desired = needsInternalTiers ? desiredByGroup.get(ids[0])! : leftOf(ids[0]);
        const offsets = ids.map(
          (id) => (needsInternalTiers ? desiredByGroup.get(id)! : leftOf(id)) - desired,
        );
        const width = Math.max(...ids.map((id, index) => offsets[index] + unitWidth(id)));
        const internalEnds: number[] = [];
        const localTiers = ids.map((id, index) => {
          if (!needsInternalTiers) return 0;
          let tier = internalEnds.findIndex((end) => end + GAP <= offsets[index] + 0.001);
          if (tier < 0) tier = internalEnds.length;
          internalEnds[tier] = offsets[index] + unitWidth(id);
          return tier;
        });
        return { ids, offsets, width, desired, localTiers, height: Math.max(...localTiers) + 1 };
      })
      .sort((a, b) => a.desired - b.desired || compareGroups(a.ids[0], b.ids[0]));
    place(blocks, y);
    const fitsNearAncestors = blocks.every(
      (block) =>
        block.height === 1 &&
        block.ids.every(
          (id) =>
            Math.abs(leftOf(id) - desiredByGroup.get(id)!) <= CARD_WIDTH / 2 + GAP / 2 + 0.001,
        ),
    );
    if (fitsNearAncestors) {
      tierRows.set(y, [blocks.flatMap((block) => block.ids)]);
      continue;
    }
    const tiers: string[][] = [],
      ends: number[] = [];
    for (const block of blocks) {
      // Reserve the cohort's whole footprint so unrelated families cannot be
      // threaded between siblings even when ancestry needs a second tier.
      let tier = 0;
      while (
        Array.from({ length: block.height }, (_, index) => ends[tier + index]).some(
          (end) => end !== undefined && end + GAP > block.desired + 0.001,
        )
      )
        tier++;
      for (let index = 0; index < block.height; index++) {
        ends[tier + index] = block.desired + block.width;
        tiers[tier + index] ||= [];
      }
      block.ids.forEach((id, index) => {
        tiers[tier + block.localTiers[index]].push(id);
        put(id, block.desired + block.offsets[index], y);
      });
    }
    tierRows.set(y, tiers);
  }
  let band = 0;
  for (const y of orderedRows) {
    const tiers = tierRows.get(y)!;
    tiers.forEach((ids, tier) =>
      ids.forEach((id) => put(id, leftOf(id), (band + tier) * ROW_HEIGHT)),
    );
    band += tiers.length;
  }
  // Reserve readable lanes instead of squeezing every relationship into a fixed gap.
  const lanes = connectionLanes({ parents: routingParents }, positions, CARD_WIDTH);
  const vertical = new Map<number, number>();
  let top = 0;
  lanes.rows.forEach((y, index) => {
    if (index)
      top +=
        CARD_HEIGHT +
        Math.max(
          ROW_GAP,
          2 * CONNECTION_MARGIN + (lanes.gapLaneCounts.get(y) || 0) * CONNECTION_LANE_GAP,
        );
    vertical.set(y, top);
  });
  for (const point of positions.values()) point.y = vertical.get(point.y)!;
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
