import {
  connectionLanes,
  routingConnections,
  CONNECTION_LANE_GAP,
  CONNECTION_MARGIN,
} from './graph-lanes';
import type { GraphResult } from './types';
import { CARD_WIDTH, CARD_HEIGHT, type Point } from './graph-layout';

/** Separate overlapping family buses; siblings with the same parents share a bus. */
export function parentRoutes(
  graph: Pick<GraphResult, 'parents'> & Partial<Pick<GraphResult, 'partners'>>,
  positions: Map<string, Point>,
) {
  const routingGraph = { ...graph, parents: routingConnections(graph, positions) };
  const result = new Map<string, { centerY: number; detourX?: number; departureY?: number }>();
  const edges = new Map(routingGraph.parents.map((edge) => [edge.id, edge]));
  const obstacleCache = new Map<string, [number, number][]>();
  const lanes = connectionLanes(routingGraph, positions, CARD_WIDTH);
  const detourColumns: { x: number; owner: string; top: number; bottom: number }[] = [];
  for (const [id, lanePlan] of lanes.edges) {
    const familyId = lanes.familyIds.get(id)!;
    const edge = edges.get(id)!,
      source = positions.get(edge.parent)!,
      target = positions.get(edge.child)!;
    let detourX: number | undefined;
    if (lanes.rowIndex.get(target.y)! > lanes.rowIndex.get(source.y)! + 1) {
      const key = `${source.y}:${target.y}`;
      let blocked = obstacleCache.get(key);
      if (!blocked) {
        const intervals = [...positions.values()]
          .filter((point) => point.y > source.y && point.y < target.y)
          .map((point) => [point.x - 8, point.x + CARD_WIDTH + 8] as [number, number])
          .sort((a, b) => a[0] - b[0]);
        blocked = [];
        for (const interval of intervals) {
          const previous = blocked.at(-1);
          if (previous && previous[1] >= interval[0])
            previous[1] = Math.max(previous[1], interval[1]);
          else blocked.push([...interval]);
        }
        obstacleCache.set(key, blocked);
      }
      const sx = source.x + CARD_WIDTH / 2,
        tx = target.x + CARD_WIDTH / 2;
      const free = (x: number) => !blocked!.some(([left, right]) => x >= left && x <= right);
      if (!free(sx))
        detourX = [tx, ...blocked.flatMap(([left, right]) => [left - 4, right + 4])]
          .filter(free)
          .sort(
            (a, b) =>
              Math.abs(a - sx) + Math.abs(a - tx) - Math.abs(b - sx) - Math.abs(b - tx) ||
              Math.abs(a - sx) - Math.abs(b - sx) ||
              a - b,
          )[0];
    }
    if (detourX !== undefined) {
      const available = (x: number) =>
        !detourColumns.some(
          (column) =>
            column.owner !== familyId &&
            Math.abs(column.x - x) < 4 &&
            column.top < target.y &&
            column.bottom > source.y + CARD_HEIGHT,
        );
      // Keep unrelated vertical trunks apart, even when they choose the same gap.
      const blocked = obstacleCache.get(`${source.y}:${target.y}`)!;
      const free = (x: number) => !blocked.some(([left, right]) => x >= left && x <= right);
      if (!available(detourX)) {
        const candidates: number[] = [];
        // Only occupied detour columns can force us away from a free boundary.
        // Find its first available lane instead of allocating every possible
        // lane for every obstacle and sorting hundreds of thousands of points.
        for (const [left, right] of blocked)
          for (const direction of [-1, 1]) {
            const boundary = direction === -1 ? left : right;
            for (let step = 1; step <= detourColumns.length * 2 + 1; step++) {
              const x = boundary + direction * 4 * step;
              if (free(x) && available(x)) {
                candidates.push(x);
                break;
              }
            }
          }
        detourX =
          candidates.sort((a, b) => {
            const sx = source.x + CARD_WIDTH / 2,
              tx = target.x + CARD_WIDTH / 2;
            return (
              Math.abs(a - sx) + Math.abs(a - tx) - Math.abs(b - sx) - Math.abs(b - tx) ||
              Math.abs(a - sx) - Math.abs(b - sx) ||
              a - b
            );
          })[0] ?? detourX;
      }
      detourColumns.push({
        x: detourX,
        owner: familyId,
        top: source.y + CARD_HEIGHT,
        bottom: target.y,
      });
    }
    result.set(id, {
      centerY:
        target.y -
        CONNECTION_MARGIN -
        (lanePlan.lane + (lanes.partnerships.laneCounts.get(target.y) || 0)) * CONNECTION_LANE_GAP,
      detourX,
      departureY:
        lanePlan?.departureLane !== undefined
          ? source.y +
            CARD_HEIGHT +
            CONNECTION_MARGIN +
            lanePlan.departureLane * CONNECTION_LANE_GAP
          : undefined,
    });
  }
  return result;
}
