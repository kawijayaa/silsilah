import {
  routedLanes,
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
  const lanes = routedLanes(routingGraph, positions, CARD_WIDTH, CARD_HEIGHT);
  for (const [id, lanePlan] of lanes.edges) {
    const edge = edges.get(id)!,
      source = positions.get(edge.parent)!,
      target = positions.get(edge.child)!;
    result.set(id, {
      centerY:
        target.y -
        CONNECTION_MARGIN -
        (lanePlan.lane + (lanes.partnerships.laneCounts.get(target.y) || 0)) * CONNECTION_LANE_GAP,
      detourX: lanes.detours.get(id),
      departureY:
        lanePlan.departureLane !== undefined
          ? source.y +
            CARD_HEIGHT +
            CONNECTION_MARGIN +
            lanePlan.departureLane * CONNECTION_LANE_GAP
          : undefined,
    });
  }
  return result;
}
