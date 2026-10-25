import { CARD_HEIGHT, CARD_WIDTH, type Point } from './graph-layout';
import type { GraphResult } from './types';

// Matching hues in both themes; relationship types retain their dash patterns.
export const FAMILY_LINE_COLORS = [
  { light: '#1649c9', dark: '#75aeff' },
  { light: '#006b3c', dark: '#62e1a2' },
  { light: '#7c23b0', dark: '#d6a0ff' },
  { light: '#a64600', dark: '#ffb350' },
  { light: '#b51e48', dark: '#ff8fa3' },
  { light: '#006579', dark: '#61def3' },
] as const;
export const MUTED_LINE_OPACITY = 0.72;

const paletteRgb = FAMILY_LINE_COLORS.map(({ light }) =>
  [1, 3, 5].map((offset) => parseInt(light.slice(offset, offset + 2), 16)),
);
const colorSeparation = (a: number, b: number) =>
  paletteRgb[a].reduce(
    (sum, value, channel) => sum + [2, 4, 3][channel] * (value - paletteRgb[b][channel]) ** 2,
    0,
  );

type Family = {
  key: string;
  edges: string[];
  left: number;
  right: number;
  top: number;
  bottom: number;
};

/** One color per recorded parent set, with different hues for overlapping
 * family envelopes where the palette permits. Independent of focus and theme. */
export function familyConnectionColors(
  graph: Pick<GraphResult, 'parents' | 'partners'>,
  positions: Map<string, Point>,
): Map<string, number> {
  const parentSets = new Map<string, Set<string>>();
  const kind = (type: string) => (type === 'guardian' ? 'care' : 'lineage');
  for (const edge of graph.parents) {
    if (!positions.has(edge.parent) || !positions.has(edge.child)) continue;
    const child = JSON.stringify([kind(edge.type), edge.child]);
    const parents = parentSets.get(child) || new Set<string>();
    parents.add(edge.parent);
    parentSets.set(child, parents);
  }
  const families = new Map<string, Family>();
  const add = (key: string, id: string, a: string, b: string) => {
    const source = positions.get(a),
      target = positions.get(b);
    if (!source || !target) return;
    const family = families.get(key) || {
      key,
      edges: [],
      left: Infinity,
      right: -Infinity,
      top: Infinity,
      bottom: -Infinity,
    };
    family.edges.push(id);
    family.left = Math.min(family.left, source.x + CARD_WIDTH / 2, target.x + CARD_WIDTH / 2);
    family.right = Math.max(family.right, source.x + CARD_WIDTH / 2, target.x + CARD_WIDTH / 2);
    family.top = Math.min(family.top, source.y, target.y);
    family.bottom = Math.max(family.bottom, source.y + CARD_HEIGHT, target.y + CARD_HEIGHT);
    families.set(key, family);
  };
  for (const edge of graph.parents) {
    const parents = parentSets.get(JSON.stringify([kind(edge.type), edge.child]));
    if (parents)
      add(JSON.stringify([kind(edge.type), [...parents].sort()]), edge.id, edge.parent, edge.child);
  }
  for (const edge of graph.partners) {
    const pair = [edge.a, edge.b].sort();
    const lineageKey = JSON.stringify(['lineage', pair]);
    add(
      families.has(lineageKey) ? lineageKey : JSON.stringify(['partners', pair]),
      edge.id,
      edge.a,
      edge.b,
    );
  }
  const ordered = [...families.values()].sort(
    (a, b) => a.left - b.left || a.top - b.top || a.key.localeCompare(b.key),
  );
  const result = new Map<string, number>();
  let active: { family: Family; color: number }[] = [];
  for (const family of ordered) {
    active = active.filter((entry) => entry.family.right + 24 >= family.left);
    const used = new Set<number>();
    for (const entry of active) {
      if (entry.family.bottom + 24 < family.top || family.bottom + 24 < entry.family.top) continue;
      used.add(entry.color);
      if (used.size === FAMILY_LINE_COLORS.length) break;
    }
    let hash = 2166136261;
    for (let i = 0; i < family.key.length; i++)
      hash = Math.imul(hash ^ family.key.charCodeAt(i), 16777619);
    const preferred = (hash >>> 0) % FAMILY_LINE_COLORS.length;
    let color = preferred;
    let separation = -1;
    for (let offset = 0; offset < FAMILY_LINE_COLORS.length; offset++) {
      const candidate = (preferred + offset) % FAMILY_LINE_COLORS.length;
      if (used.has(candidate)) continue;
      // Prefer the most distinct remaining hue over the next palette entry:
      // nearby green/teal or purple/red lines should be a last resort.
      const distance = used.size
        ? Math.min(...[...used].map((other) => colorSeparation(candidate, other)))
        : 0;
      if (distance > separation) {
        color = candidate;
        separation = distance;
      }
    }
    active.push({ family, color });
    for (const id of family.edges) result.set(id, color);
  }
  return result;
}
