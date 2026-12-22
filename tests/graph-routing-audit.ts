import { CARD_HEIGHT, CARD_WIDTH, layoutFullTree, type Point } from '../src/lib/graph-layout';
import { lateralLanes, routingConnections } from '../src/lib/graph-lanes';
import { parentRoutes } from '../src/lib/parent-routes';
import { repeatPartners } from '../src/lib/repeat-partners';
import { treeSelection } from '../src/lib/tree-view';
import { summary, type Family, type GraphResult } from '../src/lib/types';

export type View = { mode: string; depth: number };
/** Every option the graph toolbar offers. */
export const allViews: View[] = [
  { mode: 'all', depth: 0 },
  { mode: 'family', depth: 0 },
  ...[2, 6].map((depth) => ({ mode: 'branch', depth })),
  ...['nearby', 'ancestors', 'descendants'].flatMap((mode) =>
    [1, 2, 3, 4, 5, 6].map((depth) => ({ mode, depth })),
  ),
];
/** The same selection the graph endpoint makes, with the repeated cards the graph draws. */
export function visibleGraph(
  f: Family,
  focus: string,
  view: View,
  branch?: string,
  reference = focus,
) {
  const { ids } = treeSelection(f, { focus, mode: view.mode, depth: view.depth || 2, branch });
  const byId = new Map(f.people.map((p) => [p.id, p]));
  if (branch && view.mode !== 'branch')
    for (const id of ids) if (!byId.get(id)?.branchIds?.includes(branch)) ids.delete(id);
  const graph = {
    people: f.people
      .filter((p) => !p.archived && ids.has(p.id))
      .map((p) => ({ ...summary(p), generation: '', level: null, levels: [] })),
    parents: f.parents.filter((e) => ids.has(e.parent) && ids.has(e.child)),
    partners: f.partners.filter((e) => ids.has(e.a) && ids.has(e.b)),
  } as Pick<GraphResult, 'people' | 'parents' | 'partners'>;
  return repeatPartners(graph, reference).graph;
}
type Polyline = Point[];
export type Violation = { rule: string; detail: string };
const segments = (line: Polyline) =>
  line
    .slice(1)
    .map((b, i) => [line[i], b] as const)
    .filter(([a, b]) => a.x !== b.x || a.y !== b.y);

/** Rebuilds each vertical connection as drawn and checks what a reader relies on. */
export function auditRoutes(
  graph: Pick<GraphResult, 'people' | 'parents' | 'partners'>,
  reference: string,
) {
  const positions = layoutFullTree(graph, graph.parents, reference);
  const routes = parentRoutes(graph, positions);
  const connections = routingConnections(graph, positions);
  const lateral = lateralLanes(graph, positions, CARD_WIDTH).edges;
  const violations: Violation[] = [];
  const partnerIds = new Set(graph.partners.map((e) => e.id));
  const cards = [...positions.entries()];
  const rows = [...new Set(cards.map(([, card]) => card.y))].sort((a, b) => a - b);
  const lines: { id: string; family: string; line: Polyline; a: string; b: string }[] = [];
  const stems = new Map<string, Set<string>>(),
    parentRows = new Map<string, Set<number>>();
  /** Care links and partners on different rows, which are not part of a family's line. */
  const stemless = new Set(
    connections.filter((e) => e.type === 'guardian' || partnerIds.has(e.id)).map((e) => e.id),
  );
  const lineageOf = new Map<string, Set<string>>();
  for (const e of connections) {
    const source = positions.get(e.parent),
      target = positions.get(e.child);
    if (!source || !target || target.y <= source.y) continue;
    if (e.type === 'guardian' || partnerIds.has(e.id)) continue;
    const set = lineageOf.get(e.child) || new Set<string>();
    set.add(e.parent);
    lineageOf.set(e.child, set);
  }
  for (const e of connections) {
    const route = routes.get(e.id);
    const source = positions.get(e.parent),
      target = positions.get(e.child);
    if (!source || !target || !route || target.y <= source.y) continue;
    const sy = source.y + CARD_HEIGHT,
      ty = target.y;
    const line: Polyline = route.points;
    const family = JSON.stringify([
      target.y,
      stemless.has(e.id) ? e.id : [...lineageOf.get(e.child)!].sort(),
    ]);
    lines.push({ id: e.id, family, line, a: e.parent, b: e.child });
    // Horizontal runs stay inside the gap they belong to, clear of any card row.
    const rowBelow = rows.find((y) => y > source.y)!;
    const rowAbove = rows.filter((y) => y < target.y).at(-1)!;
    if (route.departureY !== undefined && route.detourX !== undefined)
      if (route.departureY <= sy || route.departureY >= rowBelow)
        violations.push({ rule: 'departure-outside-gap', detail: `${e.id} ${route.departureY}` });
    if (route.centerY <= rowAbove + CARD_HEIGHT || route.centerY >= ty)
      violations.push({ rule: 'bus-outside-gap', detail: `${e.id} ${route.centerY}` });
    for (let i = 1; i < line.length; i++)
      if (line[i].y < line[i - 1].y)
        violations.push({ rule: 'goes-upward', detail: `${e.id} ${line[i - 1].y}->${line[i].y}` });
    for (const [a, b] of segments(line))
      for (const [id, card] of cards) {
        if (id === e.parent || id === e.child) continue;
        const left = Math.min(a.x, b.x),
          right = Math.max(a.x, b.x),
          top = Math.min(a.y, b.y),
          bottom = Math.max(a.y, b.y);
        if (
          right > card.x &&
          left < card.x + CARD_WIDTH &&
          bottom > card.y &&
          top < card.y + CARD_HEIGHT
        )
          violations.push({ rule: 'crosses-card', detail: `${e.id} through ${id}` });
      }
    // Every stretch is level or upright, and a trunk leaves its card without a small hop.
    for (const [index, [a, b]] of segments(line).entries()) {
      if (a.x !== b.x && a.y !== b.y) violations.push({ rule: 'slanted', detail: e.id });
      if (a.y === b.y && Math.abs(a.x - b.x) < 30 && index < segments(line).length - 2)
        violations.push({ rule: 'short-step', detail: `${e.id} ${Math.abs(a.x - b.x)}` });
    }
    if (!partnerIds.has(e.id) && e.type !== 'guardian') {
      const key = JSON.stringify([...lineageOf.get(e.child)!].sort());
      const set = stems.get(key) || new Set<string>();
      set.add(`${route.detourX ?? 'none'}|${route.departureY ?? 'none'}`);
      stems.set(key, set);
      const rows = parentRows.get(key) || new Set<number>();
      rows.add(source.y);
      parentRows.set(key, rows);
    }
  }
  // A stem close to a child drops straight onto it instead of stepping sideways.
  const arrivals = new Map<string, { trunk: number; children: Set<number> }>();
  for (const { id, family, line, b } of lines) {
    const own = lineageOf.get(b)?.size && !stemless.has(id) ? family : id;
    const arrival = arrivals.get(own) || { trunk: line.at(-3)!.x, children: new Set<number>() };
    arrival.children.add(line.at(-1)!.x);
    arrivals.set(own, arrival);
  }
  for (const [key, { trunk, children }] of arrivals) {
    const step = Math.min(...[...children].map((x) => Math.abs(x - trunk)));
    if (step > 0 && step < 30)
      violations.push({ rule: 'jog-above-child', detail: `${key} ${step}` });
  }
  // Everything from one set of parents must travel by one shared line.
  for (const [key, set] of stems) {
    const parents: string[] = JSON.parse(key);
    if (parentRows.get(key)!.size > 1) {
      violations.push({ rule: 'parents-on-different-rows', detail: key });
      continue;
    }
    // A lone parent with no detour goes straight down, so a mix only occurs with detours.
    const trunks = new Set([...set].map((value) => value.split('|')[0]));
    const lanesUsed = new Set([...set].map((value) => value.split('|')[1]));
    if (trunks.size > 1 || (parents.length > 1 && (trunks.has('none') || lanesUsed.size > 1)))
      violations.push({
        rule: 'several-lines-from-parents',
        detail: `${key} ${[...set].join(' ')}`,
      });
  }
  // Unrelated families must not run along the same stretch of line.
  type Piece = {
    fixed: number;
    from: number;
    to: number;
    family: string;
    id: string;
    a: string;
    b: string;
    role: string;
  };
  const horizontal: Piece[] = [],
    vertical: Piece[] = [];
  for (const { line, family, id, a: parent, b: child } of lines)
    for (const [index, [a, b]] of segments(line).entries())
      (a.y === b.y ? horizontal : vertical).push({
        fixed: a.y === b.y ? a.y : a.x,
        from: a.y === b.y ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
        to: a.y === b.y ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
        family,
        id,
        a: parent,
        b: child,
        role: index === 0 ? 'stub' : index === segments(line).length - 1 ? 'drop' : 'trunk',
      });
  for (const [name, pieces] of [
    ['horizontal-overlap', horizontal],
    ['vertical-overlap', vertical],
  ] as const) {
    const groups = new Map<number, Piece[]>();
    for (const piece of pieces) {
      const group = groups.get(piece.fixed) || [];
      group.push(piece);
      groups.set(piece.fixed, group);
    }
    for (const group of groups.values()) {
      group.sort((a, b) => a.from - b.from);
      for (let i = 0; i < group.length; i++)
        for (let j = i + 1; j < group.length && group[j].from < group[i].to; j++)
          if (
            group[i].family !== group[j].family &&
            // A parent's own line and a child's own drop legitimately carry two families.
            group[i].a !== group[j].a &&
            group[i].b !== group[j].b &&
            JSON.stringify([...(lineageOf.get(group[i].b) || [])].sort()) !==
              JSON.stringify([...(lineageOf.get(group[j].b) || [])].sort())
          )
            violations.push({
              rule: name,
              detail: `${[group[i].role, group[j].role].sort().join('+')} ${group[i].id} / ${group[j].id} at ${group[i].fixed} y ${group[j].from}-${Math.min(group[i].to, group[j].to)}`,
            });
    }
  }
  return { violations, count: lines.length + lateral.size, people: positions.size };
}
