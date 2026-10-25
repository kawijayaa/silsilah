import type { GraphResult } from './types';

/** Layout importance from the reference, without computing every kinship path. */
export function referenceLayoutPriority(
  graph: Pick<GraphResult, 'people' | 'parents' | 'partners'>,
  reference?: string,
): Map<string, number> {
  const ids = new Set(graph.people.map((person) => person.id));
  if (!reference || !ids.has(reference)) return new Map();
  const lineage = new Map<string, string[]>();
  const connections = new Map<string, string[]>();
  const connect = (adjacency: Map<string, string[]>, a: string, b: string) => {
    if (!ids.has(a) || !ids.has(b)) return;
    const neighbors = adjacency.get(a) || [];
    neighbors.push(b);
    adjacency.set(a, neighbors);
  };
  for (const edge of graph.parents) {
    connect(connections, edge.parent, edge.child);
    connect(connections, edge.child, edge.parent);
    if (edge.type !== 'guardian') {
      connect(lineage, edge.parent, edge.child);
      connect(lineage, edge.child, edge.parent);
    }
  }
  for (const edge of graph.partners) {
    connect(connections, edge.a, edge.b);
    connect(connections, edge.b, edge.a);
  }
  const distances = (adjacency: Map<string, string[]>) => {
    const result = new Map([[reference, 0]]);
    const queue = [reference];
    for (let index = 0; index < queue.length; index++)
      for (const neighbor of adjacency.get(queue[index]) || []) {
        if (result.has(neighbor)) continue;
        result.set(neighbor, result.get(queue[index])! + 1);
        queue.push(neighbor);
      }
    return result;
  };
  const relatives = distances(lineage),
    connected = distances(connections);
  return new Map(
    graph.people.map((person) => {
      const distance = relatives.get(person.id);
      return [
        person.id,
        distance !== undefined
          ? Math.max(1, 64 >> Math.min(distance, 6))
          : (connected.get(person.id) ?? Infinity) <= 3
            ? 2
            : 1,
      ];
    }),
  );
}
