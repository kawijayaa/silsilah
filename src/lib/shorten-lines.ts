import { CARD_WIDTH, COLUMN_GAP, layoutFullTree } from './graph-layout';
import { referenceLayoutPriority } from './graph-priority';
import { drawnTwice, repeatPartners, type Drawn } from './repeat-partners';

const STEP = CARD_WIDTH + COLUMN_GAP;
/** A line to a parent may run this many cards sideways before it counts as hard to follow. */
export const LONG_LINE = 10;
/** One extra card must save at least this much line, in card widths beyond the limit. */
const WORTH_IT = 12;
/** Every trial lays the whole tree out again, so larger trees get fewer of them. */
const trialsFor = (people: number) => Math.min(10, Math.floor(5000 / Math.max(1, people)));

const parentsByChild = (graph: Drawn) => {
  const people = new Set(graph.people.map((person) => person.id));
  const parents = new Map<string, string[]>();
  for (const link of graph.parents)
    if (link.type !== 'guardian' && people.has(link.parent) && people.has(link.child))
      parents.set(link.child, [...(parents.get(link.child) || []), link.parent]);
  return parents;
};

/** How far each person sits from the middle of their parents, in card widths. */
export function lineLengths(graph: Drawn, reference?: string) {
  const at = layoutFullTree(graph, graph.parents, reference);
  const lengths = new Map<string, number>();
  for (const [child, parents] of parentsByChild(graph)) {
    const middle = parents.reduce((sum, id) => sum + at.get(id)!.x, 0) / parents.length;
    lengths.set(child, Math.abs(at.get(child)!.x - middle) / STEP);
  }
  return lengths;
}
const excess = (lengths: Map<string, number>) =>
  [...lengths.values()].reduce((sum, length) => sum + Math.max(0, length - LONG_LINE), 0);

/**
 * Two families joined by one marriage can sit far apart, and a line to one partner's parents
 * then crosses the whole tree. Such a couple is drawn with one family, and the other partner
 * keeps a second card at their own parents, just as when relatives marry. A card is only
 * added when the tree as a whole gets shorter lines.
 */
export function shortenLongLines(
  input: { graph: Drawn; copies: Map<string, string> },
  reference?: string,
): { graph: Drawn; copies: Map<string, string> } {
  let { graph, copies } = input;
  const trials = trialsFor(graph.people.length);
  if (trials < 2) return input;
  let lengths = lineLengths(graph, reference);
  let score = excess(lengths);
  if (score < WORTH_IT) return input;
  const weight = referenceLayoutPriority(graph, reference);
  const men = new Set(graph.people.filter((p) => p.gender === 'male').map((p) => p.id));
  const tried = new Set<string>();
  for (let trial = 0; trial < trials; trial++) {
    const parents = parentsByChild(graph);
    const repeated = new Set([...copies].flat());
    const [couple] = graph.partners
      .filter(
        ({ id, a, b }) =>
          !tried.has(id) &&
          parents.has(a) &&
          parents.has(b) &&
          // Nobody gets a third card.
          !repeated.has(a) &&
          !repeated.has(b),
      )
      .map(({ id, a, b }) => ({ id, a, b, far: Math.max(lengths.get(a)!, lengths.get(b)!) }))
      .filter(({ far }) => far > LONG_LINE)
      .sort((x, y) => y.far - x.far || x.id.localeCompare(y.id));
    if (!couple) break;
    tried.add(couple.id);
    const [a, b] = [couple.a, couple.b].sort();
    const order =
      (weight.get(b) || 1) - (weight.get(a) || 1) || Number(men.has(b)) - Number(men.has(a));
    const [keeper, other] = order > 0 ? [b, a] : [a, b];
    const next = drawnTwice(graph, keeper, other);
    const nextLengths = lineLengths(next.graph, reference);
    const nextScore = excess(nextLengths);
    if (score - nextScore < WORTH_IT) continue;
    graph = next.graph;
    copies = new Map([...copies, [next.copy, other]]);
    lengths = nextLengths;
    score = nextScore;
  }
  return { graph, copies };
}

/** The tree as drawn: the same relationships, with second cards where they make it readable. */
export const drawnTree = (graph: Drawn, reference?: string) =>
  shortenLongLines(repeatPartners(graph, reference), reference);
