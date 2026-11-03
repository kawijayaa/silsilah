import {
  routedLanes,
  routingConnections,
  CONNECTION_LANE_GAP,
  CONNECTION_MARGIN,
} from './graph-lanes';
import type { GraphResult } from './types';
import { CARD_WIDTH, CARD_HEIGHT, type Point } from './graph-layout';

/** An orthogonal path with softened corners; repeated and collinear points are dropped. */
export function roundedPath(points: Point[], radius = 4) {
  const distinct = points.filter(
    (point, index) => !index || point.x !== points[index - 1].x || point.y !== points[index - 1].y,
  );
  const corners = distinct.filter((point, index) => {
    const before = distinct[index - 1],
      after = distinct[index + 1];
    return (
      !before ||
      !after ||
      !(
        (before.x === point.x && after.x === point.x) ||
        (before.y === point.y && after.y === point.y)
      )
    );
  });
  let path = `M ${corners[0].x} ${corners[0].y}`;
  corners.slice(1).forEach((point, index) => {
    const before = corners[index],
      after = corners[index + 2];
    if (!after) {
      path += ` L ${point.x} ${point.y}`;
      return;
    }
    const toward = (other: Point, length: number) => ({
      x: point.x + Math.sign(other.x - point.x) * length,
      y: point.y + Math.sign(other.y - point.y) * length,
    });
    const length = (other: Point) => Math.abs(other.x - point.x) + Math.abs(other.y - point.y);
    const r = Math.min(radius, length(before) / 2, length(after) / 2);
    const start = toward(before, r),
      end = toward(after, r);
    path += ` L ${start.x} ${start.y} Q ${point.x} ${point.y} ${end.x} ${end.y}`;
  });
  return path;
}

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
