import type { GraphResult } from './types';

export function birthDateKey(dob: string) {
  if (!dob) return '9999-99-99';
  const [year, month = '00', day = '00'] = dob.split('-');
  return `${year}-${month}-${day}`;
}
type Key = { date: string; rank: number };
const compareKeys = (a: Key, b: Key) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : a.rank - b.rank;

/**
 * One consistent oldest-first order for everyone. Dates decide; "anak ke-2"
 * decides when a sibling has no date, or when two share the same date. An undated
 * sibling borrows a place beside a dated one, so comparisons can never form a loop.
 */
export function birthSequence(
  graph: Pick<GraphResult, 'people' | 'parents'>,
): (a: string, b: string) => number {
  const people = new Map(graph.people.map((person) => [person.id, person]));
  const keys = new Map<string, Key>(
    graph.people.map((person) => [
      person.id,
      // Ranks below 1 only separate people whose dates are equal.
      { date: birthDateKey(person.dob), rank: (person.birthOrder ?? 999) / 1000 },
    ]),
  );
  const parentsOf = new Map<string, Set<string>>();
  for (const link of graph.parents)
    if (link.type !== 'guardian' && people.has(link.parent) && people.has(link.child))
      parentsOf.set(link.child, (parentsOf.get(link.child) || new Set()).add(link.parent));
  const families = new Map<string, string[]>();
  for (const [child, parents] of parentsOf) {
    const family = JSON.stringify([...parents].sort());
    const children = families.get(family);
    if (children) children.push(child);
    else families.set(family, [child]);
  }
  for (const children of families.values()) {
    const dated = children
      .filter((id) => people.get(id)!.dob)
      .sort((a, b) => compareKeys(keys.get(a)!, keys.get(b)!) || a.localeCompare(b));
    if (!dated.length) continue;
    const numbered = dated.some((id) => people.get(id)!.birthOrder);
    for (const id of children) {
      const { dob, birthOrder } = people.get(id)!;
      if (dob || !birthOrder) continue;
      // The last dated sibling born before this one; without numbers, count along the row.
      const before = numbered
        ? dated.filter((other) => (people.get(other)!.birthOrder ?? Infinity) < birthOrder).at(-1)
        : dated[Math.min(birthOrder - 1, dated.length) - 1];
      const beside = keys.get(before || dated[0])!;
      keys.set(id, { date: beside.date, rank: (before ? 1 : -1) + birthOrder / 1000 });
    }
  }
  return (a, b) => compareKeys(keys.get(a)!, keys.get(b)!) || a.localeCompare(b);
}
