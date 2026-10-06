import type { GraphResult } from './types';

/** Direct family for a named, one-step walk through the graph. */
export function graphFamily(
  graph: Pick<GraphResult, 'people' | 'parents' | 'partners'>,
  focus: string,
) {
  const people = new Map(graph.people.map((person) => [person.id, person]));
  const groups = [
    { label: 'Orang tua', members: [] as { id: string; label: string }[] },
    { label: 'Pasangan', members: [] as { id: string; label: string }[] },
    { label: 'Anak', members: [] as { id: string; label: string }[] },
    { label: 'Wali', members: [] as { id: string; label: string }[] },
    { label: 'Anak dalam perwalian', members: [] as { id: string; label: string }[] },
  ];
  const targets = new Set([focus]);
  const edgeIds = new Set<string>();
  for (const edge of graph.parents) {
    if (edge.child === focus && people.has(edge.parent)) {
      groups[edge.type === 'guardian' ? 3 : 0].members.push({
        id: edge.parent,
        label: edge.type === 'adoptive' ? 'Adopsi' : '',
      });
      edgeIds.add(edge.id);
    }
    if (edge.parent === focus && people.has(edge.child)) {
      groups[edge.type === 'guardian' ? 4 : 2].members.push({
        id: edge.child,
        label: edge.type === 'adoptive' ? 'Adopsi' : '',
      });
      if (edge.type !== 'guardian') targets.add(edge.child);
      edgeIds.add(edge.id);
    }
  }
  for (const edge of graph.partners) {
    const other = edge.a === focus ? edge.b : edge.b === focus ? edge.a : undefined;
    if (other && people.has(other)) {
      groups[1].members.push({ id: other, label: edge.former ? 'Mantan pasangan' : '' });
      edgeIds.add(edge.id);
    }
  }
  // Show both parents of each child so a highlighted sibling bus stays complete.
  for (const edge of graph.parents)
    if (targets.has(edge.child) && edge.type !== 'guardian') edgeIds.add(edge.id);
  for (const group of groups) {
    group.members = [...new Map(group.members.map((member) => [member.id, member])).values()];
    group.members.sort(
      (a, b) =>
        (people.get(a.id)!.dob || '9999').localeCompare(people.get(b.id)!.dob || '9999') ||
        a.id.localeCompare(b.id),
    );
  }
  return { groups: groups.filter((group) => group.members.length), edgeIds };
}
