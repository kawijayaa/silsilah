import { referenceLayoutPriority } from './graph-priority';
import type { GraphResult } from './types';

export type Drawn = Pick<GraphResult, 'people' | 'parents' | 'partners'>;
const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());

/**
 * When relatives marry, both partners already have a place under their own parents
 * and the lines close a loop that cannot be drawn without a long detour. Such a
 * couple is drawn once, and the other partner's own place keeps a second card.
 *
 * Every relationship is still drawn exactly once, with its original id; only the
 * card it ends at may be the repeat. `copies` maps each repeated card to its person.
 */
export function repeatPartners(graph: Drawn, reference?: string) {
  const people = new Map(graph.people.map((person) => [person.id, person]));
  const parentsOf = new Map<string, Set<string>>();
  for (const link of graph.parents)
    if (link.type !== 'guardian' && people.has(link.parent) && people.has(link.child))
      parentsOf.set(link.child, (parentsOf.get(link.child) || new Set()).add(link.parent));
  const couples = new Map<string, [string, string]>();
  const addCouple = (a: string, b: string) => {
    if (a !== b && people.has(a) && people.has(b))
      couples.set(pairKey(a, b), [a, b].sort() as [string, string]);
  };
  for (const link of graph.partners) addCouple(link.a, link.b);
  for (const parents of parentsOf.values())
    if (parents.size === 2) addCouple(...([...parents] as [string, string]));

  const root = new Map(graph.people.map((person) => [person.id, person.id]));
  const find = (id: string) => {
    while (root.get(id) !== id) {
      root.set(id, root.get(root.get(id)!)!);
      id = root.get(id)!;
    }
    return id;
  };
  const join = (a: string, b: string) => root.set(find(a), find(b));
  const priority = referenceLayoutPriority(graph, reference);
  const weight = (id: string) => priority.get(id) || 1;
  /** The partner whose own family the couple stays with comes first. */
  const placed = ([a, b]: [string, string]): [string, string] => {
    const order =
      weight(b) - weight(a) ||
      Number(people.get(b)!.gender === 'male') - Number(people.get(a)!.gender === 'male');
    return order > 0 ? [b, a] : [a, b];
  };
  const contested = new Map(
    [...couples]
      .filter(([, pair]) => pair.every((id) => parentsOf.has(id)))
      .map(([key, pair]) => [key, placed(pair)]),
  );
  for (const [key, [a, b]] of couples) if (!contested.has(key)) join(a, b);
  for (const [child, parents] of parentsOf) {
    const couple =
      parents.size === 2 && contested.get(pairKey(...([...parents] as [string, string])));
    // Shared children go with the couple, so they do not count as another path.
    if (couple) join(child, couple[0]);
    else for (const parent of parents) join(child, parent);
  }
  const copies = new Map<string, string>();
  const moved = new Map<string, { person: string; copy: string }>();
  // The closest families to the reference keep both partners' lines when they can.
  for (const [key, [keeper, other]] of [...contested].sort(
    ([first, a], [second, b]) =>
      weight(b[0]) - weight(a[0]) || weight(b[1]) - weight(a[1]) || first.localeCompare(second),
  )) {
    if (find(keeper) !== find(other)) {
      join(keeper, other);
      continue;
    }
    let copy = '';
    for (let index = 2; !copy || people.has(copy); index++) copy = `${other}~${index}`;
    while (copies.has(copy)) copy += '~';
    copies.set(copy, other);
    moved.set(key, { person: other, copy });
  }
  if (!copies.size) return { graph, copies };
  const redirect = (key: string, id: string) => {
    const change = moved.get(key);
    return change?.person === id ? change.copy : id;
  };
  return {
    copies,
    graph: {
      people: [
        ...graph.people,
        ...[...copies].map(([copy, id]) => ({
          ...people.get(id)!,
          id: copy,
          repeatOf: id,
          hidden: undefined,
        })),
      ],
      partners: graph.partners.map((link) => {
        const key = pairKey(link.a, link.b);
        return moved.has(key)
          ? { ...link, a: redirect(key, link.a), b: redirect(key, link.b) }
          : link;
      }),
      parents: graph.parents.map((link) => {
        const parents = parentsOf.get(link.child);
        if (link.type === 'guardian' || parents?.size !== 2) return link;
        const parent = redirect(pairKey(...([...parents] as [string, string])), link.parent);
        return parent === link.parent ? link : { ...link, parent };
      }),
    } as Drawn,
  };
}

/** The same second card for one chosen couple: `keeper`'s family is where the couple stays. */
export function drawnTwice(graph: Drawn, keeper: string, other: string) {
  const ids = new Set(graph.people.map((person) => person.id));
  let copy = '';
  for (let index = 2; !copy || ids.has(copy); index++) copy = `${other}~${index}`;
  const shared = new Set<string>();
  const parents = new Map<string, Set<string>>();
  for (const link of graph.parents)
    if (link.type !== 'guardian')
      parents.set(link.child, (parents.get(link.child) || new Set()).add(link.parent));
  for (const [child, set] of parents)
    if (set.size === 2 && set.has(keeper) && set.has(other)) shared.add(child);
  const isCouple = (a: string, b: string) =>
    (a === keeper && b === other) || (a === other && b === keeper);
  const redirect = (id: string) => (id === other ? copy : id);
  return {
    copy,
    graph: {
      people: [
        ...graph.people,
        {
          ...graph.people.find((person) => person.id === other)!,
          id: copy,
          repeatOf: other,
          hidden: undefined,
        },
      ],
      partners: graph.partners.map((link) =>
        isCouple(link.a, link.b) ? { ...link, a: redirect(link.a), b: redirect(link.b) } : link,
      ),
      parents: graph.parents.map((link) =>
        link.parent === other && link.type !== 'guardian' && shared.has(link.child)
          ? { ...link, parent: copy }
          : link,
      ),
    } as Drawn,
  };
}
