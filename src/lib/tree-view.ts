import { visiblePeople } from './kinship';
import type { Family } from './types';

/** Relatives a card has that the current view leaves out. Counts only, never who they are. */
export interface HiddenRelatives {
  parents: number;
  partners: number;
  children: number;
}
/** `up:<id>` adds someone's parents; `down:<id>` adds their partners and children. */
export type Expansion = string;
export const MAX_EXPANSIONS = 60;
/** Views that start small and grow on request, so their cards show what is left out. */
export const expandableMode = (mode: string) => mode === 'family' || mode === 'branch';

export interface TreeSelection {
  ids: Set<string>;
  truncated: boolean;
  hidden?: Map<string, HiddenRelatives>;
}

function relatives(f: Family) {
  const parents = new Map<string, string[]>(),
    lineageParents = new Map<string, string[]>(),
    children = new Map<string, string[]>(),
    lineageChildren = new Map<string, string[]>(),
    partners = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, from: string, to: string) => {
    const list = map.get(from);
    if (!list) map.set(from, [to]);
    else if (!list.includes(to)) list.push(to);
  };
  for (const link of f.parents) {
    add(parents, link.child, link.parent);
    add(children, link.parent, link.child);
    if (link.type === 'guardian') continue;
    add(lineageParents, link.child, link.parent);
    add(lineageChildren, link.parent, link.child);
  }
  for (const link of f.partners) {
    add(partners, link.a, link.b);
    add(partners, link.b, link.a);
  }
  const of = (map: Map<string, string[]>) => (id: string) => map.get(id) || [];
  return {
    parents: of(parents),
    lineageParents: of(lineageParents),
    children: of(children),
    lineageChildren: of(lineageChildren),
    partners: of(partners),
  };
}

/** The most distant recorded ancestor, preferring the father's line between equals. */
function topAncestor(f: Family, of: ReturnType<typeof relatives>, start: string) {
  const gender = new Map(f.people.map((person) => [person.id, person.gender]));
  const seen = new Set([start]);
  let row = [start],
    top = start;
  while (row.length) {
    top = row[0];
    const next: string[] = [];
    for (const id of row)
      for (const parent of [...of.lineageParents(id)].sort(
        (a, b) =>
          Number(gender.get(b) === 'male') - Number(gender.get(a) === 'male') || a.localeCompare(b),
      ))
        if (!seen.has(parent)) {
          seen.add(parent);
          next.push(parent);
        }
    row = next;
  }
  return top;
}

/** Who a tree view shows, and how many close relatives each shown person still has hidden. */
export function treeSelection(
  f: Family,
  view: {
    focus: string;
    mode: string;
    depth: number;
    /** Extra people, such as a traced relationship path. */
    extra?: string[];
    expand?: Expansion[];
    branch?: string | null;
  },
): TreeSelection {
  const { focus, mode, depth, extra = [], expand = [] } = view;
  if (!expandableMode(mode)) return visiblePeople(f, focus, mode, depth, extra);
  const active = new Set(f.people.filter((p) => !p.archived).map((p) => p.id));
  const of = relatives(f);
  const ids = new Set<string>();
  const show = (...people: string[]) => {
    for (const id of people) if (active.has(id)) ids.add(id);
  };
  /** A child is shown with every recorded parent, so its line is never half a couple. */
  const showChild = (id: string) => show(id, ...of.lineageParents(id));
  const showDescendants = (id: string) => {
    show(...of.partners(id));
    of.lineageChildren(id).forEach(showChild);
  };
  if (mode === 'family') {
    if (active.has(focus)) {
      show(focus, ...of.parents(focus), ...of.children(focus));
      showDescendants(focus);
      for (const parent of of.lineageParents(focus)) of.lineageChildren(parent).forEach(showChild);
    }
  } else {
    const chosen = (f.branches || []).find((item) => item.id === view.branch);
    const roots = chosen ? chosen.founderIds : active.has(focus) ? [topAncestor(f, of, focus)] : [];
    // Archived ancestors stay invisible but still lead to their descendants.
    const seen = new Set(roots);
    let row = [...roots];
    show(...roots);
    for (let generation = 0; row.length; generation++) {
      for (const id of row) show(...of.partners(id));
      if (depth && generation >= depth) break;
      const next: string[] = [];
      for (const id of row)
        for (const child of of.lineageChildren(id)) {
          showChild(child);
          if (seen.has(child)) continue;
          seen.add(child);
          next.push(child);
        }
      row = next;
    }
    // Deeper members of the branch are shown with the line that leads to them.
    if (active.has(focus) && !ids.has(focus)) {
      const previous = new Map<string, string>([[focus, '']]);
      const queue = [focus];
      for (let i = 0; i < queue.length; i++) {
        if (ids.has(queue[i])) {
          for (let id = previous.get(queue[i]); id; id = previous.get(id)) showChild(id);
          show(...of.partners(focus));
          break;
        }
        for (const parent of of.lineageParents(queue[i]))
          if (!previous.has(parent)) {
            previous.set(parent, queue[i]);
            queue.push(parent);
          }
      }
    }
  }
  show(...extra);
  // An expansion can open from a person that another expansion brought in.
  let waiting = expand.slice(0, MAX_EXPANSIONS);
  for (let before = -1; waiting.length && waiting.length !== before;) {
    before = waiting.length;
    waiting = waiting.filter((key) => {
      const [, direction, id] = /^(up|down):(.+)$/s.exec(key) || [];
      if (!id || !ids.has(id)) return true;
      if (direction === 'up') show(...of.parents(id));
      else {
        showDescendants(id);
        show(...of.children(id));
      }
      return false;
    });
  }
  const missing = (list: string[]) => list.filter((id) => active.has(id) && !ids.has(id)).length;
  const hidden = new Map<string, HiddenRelatives>();
  for (const id of ids) {
    const counts = {
      parents: missing(of.parents(id)),
      partners: missing(of.partners(id)),
      children: missing(of.children(id)),
    };
    if (counts.parents || counts.partners || counts.children) hidden.set(id, counts);
  }
  return { ids, truncated: false, hidden };
}
