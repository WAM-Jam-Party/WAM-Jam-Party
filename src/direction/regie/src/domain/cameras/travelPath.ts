import { validateCamera } from './cameraDefinition';
import type { CameraDefinition, Position3, Rotation4 } from './cameraDefinition';
import { segmentHitsObstacle, travelSpace, validateTravelObstacle, validateTravelPosition } from './travelCollision';
import type { TravelObstacle } from './travelCollision';

export interface TravelPose {
  readonly position: Position3;
  readonly rotation: Rotation4;
  readonly fovDegrees: number;
  readonly near: number;
  readonly far: number;
}
export interface TravelPath {
  /** A smooth curve through the waypoints by default; a spiral follows its own validated curve (spiralShot). */
  readonly kind?: 'spiral';
  readonly from: TravelPose;
  readonly to: TravelPose;
  /** Dense samples of the travelled curve, each chord validated against the obstacles. */
  readonly points: readonly Position3[];
  /** Cumulative geometric lengths along the samples, independent of easing. */
  readonly distances: readonly number[];
  readonly length: number;
  readonly radius: number;
  /** Start, waypoints and arrival, which the curve passes through (travel only). */
  readonly nodes?: readonly Position3[];
  /** Straight legs: the smooth curve would have touched an obstacle that the straight legs avoid. */
  readonly straight?: boolean;
}
export const travelClearance = 0.25;
export const maxTravelWaypoints = 3;
/** Samples per leg of the curve, for its length and its obstacle checks. */
export const travelSamplesPerLeg = 32;
/** Smootherstep: zero speed and zero acceleration at departure and arrival, no stop in between. */
export const travelEase = (value: number) => value * value * value * (value * (value * 6 - 15) + 10);
const positionCopy = (point: Position3): Position3 => Object.freeze([...point]) as Position3;
const poseCopy = (camera: CameraDefinition): TravelPose => Object.freeze({
  position: positionCopy(camera.pose.position), rotation: Object.freeze([...camera.pose.rotation]) as Rotation4,
  fovDegrees: camera.fovDegrees, near: camera.near, far: camera.far,
});
const gap = (a: Position3, b: Position3) => Math.hypot(...a.map((value, axis) => value - b[axis]));

export function travelWaypoints(points: readonly Position3[] = []): readonly Position3[] {
  if (points.length > maxTravelWaypoints) throw new Error('Choisir au plus trois points de passage.');
  return Object.freeze(points.map((point) => { validateTravelPosition(point); return positionCopy(point); }));
}

/** Shortest-arc SLERP; opposite quaternion signs describe the same orientation. */
export function interpolateRotation(from: Rotation4, to: Rotation4, progress: number): Rotation4 {
  const dot = from.reduce((sum, value, i) => sum + value * to[i], 0);
  const sign = dot < 0 ? -1 : 1, cosine = Math.min(1, Math.abs(dot));
  const angle = Math.acos(cosine), sine = Math.sin(angle);
  const a = cosine > 0.9995 ? 1 - progress : Math.sin((1 - progress) * angle) / sine;
  const b = cosine > 0.9995 ? progress : Math.sin(progress * angle) / sine;
  const values = from.map((value, i) => a * value + b * sign * to[i]);
  const norm = Math.hypot(...values);
  return Object.freeze(values.map((value) => value / norm)) as unknown as Rotation4;
}

/** Centripetal Catmull-Rom between p1 and p2: no cusp, no loop, passes through every node. */
function catmullRom(p0: Position3, p1: Position3, p2: Position3, p3: Position3, t: number): Position3 {
  if (t <= 0) return p1;
  if (t >= 1) return p2;
  const knot = (a: Position3, b: Position3) => Math.max(Math.sqrt(gap(a, b)), 1e-6);
  const t1 = knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3), u = t1 + (t2 - t1) * t;
  const lerp = (a: readonly number[], b: readonly number[], from: number, to: number) => a.map((value, axis) => value + (b[axis] - value) * ((u - from) / (to - from)));
  const a1 = lerp(p0, p1, 0, t1), a2 = lerp(p1, p2, t1, t2), a3 = lerp(p2, p3, t2, t3);
  return lerp(lerp(a1, a2, 0, t2), lerp(a2, a3, t1, t3), t1, t2) as unknown as Position3;
}

/** Point of the travel at a leg parameter (leg index + fraction); ends are extended by reflection. */
function curvePoint(nodes: readonly Position3[], parameter: number, straight: boolean): Position3 {
  if (nodes.length === 1) return nodes[0];
  const leg = Math.min(Math.max(Math.floor(parameter), 0), nodes.length - 2), t = parameter - leg;
  const p1 = nodes[leg], p2 = nodes[leg + 1];
  const point = straight ? p1.map((value, axis) => value + (p2[axis] - value) * t) as unknown as Position3
    : catmullRom(nodes[leg - 1] ?? p1.map((value, axis) => 2 * value - p2[axis]) as unknown as Position3, p1, p2,
      nodes[leg + 2] ?? p2.map((value, axis) => 2 * value - p1[axis]) as unknown as Position3, t);
  // A curve may bulge slightly past a waypoint set on a limit: it stays in the camera space.
  return Object.freeze(point.map((value, axis) => Math.min(travelSpace.max[axis], Math.max(travelSpace.min[axis], value)))) as unknown as Position3;
}

function sampleCurve(nodes: readonly Position3[], straight: boolean) {
  const count = (nodes.length - 1) * travelSamplesPerLeg;
  const points = Array.from({ length: count + 1 }, (_, i) => curvePoint(nodes, i / travelSamplesPerLeg, straight));
  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + gap(points[i], points[i - 1]));
  return { points, distances };
}

/**
 * Smooth travel through the waypoints. The straight legs are checked first (same refusal as before); the smooth
 * curve is then swept sample by sample, and falls back to the straight legs if it alone would touch an obstacle.
 */
export function createTravelPath(from: CameraDefinition, to: CameraDefinition, waypoints: readonly Position3[] = [], obstacles: readonly TravelObstacle[] = []): TravelPath {
  validateCamera(from); validateCamera(to);
  const middle = travelWaypoints(waypoints);
  const ids = new Set<string>();
  for (const obstacle of obstacles) {
    validateTravelObstacle(obstacle);
    if (ids.has(obstacle.id)) throw new Error('Identifiant obstacle dupliqué.');
    ids.add(obstacle.id);
  }
  const start = poseCopy(from), end = poseCopy(to);
  const all = [start.position, ...middle, end.position];
  const nodes = Object.freeze(all.filter((point, i) => i === 0 || point.some((value, axis) => value !== all[i - 1][axis])));
  // Sphere around the optical centre containing the 16:9 near plane at every orientation.
  const tangent = Math.tan(Math.max(from.fovDegrees, to.fovDegrees) * Math.PI / 360);
  const radius = travelClearance + Math.max(from.near, to.near) * Math.sqrt(1 + tangent * tangent * (1 + (16 / 9) ** 2));
  if (!Number.isFinite(radius)) throw new Error('Enveloppe de trajet non finie.');
  for (let i = 0; i < Math.max(1, nodes.length - 1); i++) {
    for (const obstacle of obstacles) {
      if (segmentHitsObstacle(nodes[i], nodes[i + 1] ?? nodes[i], obstacle, radius)) {
        throw new Error(`Trajet bloqué : ${obstacle.label} (segment ${i + 1}). Choisir des points de passage, une coupe ou un effet 2D.`);
      }
    }
  }
  let straight = false, curve = sampleCurve(nodes, false);
  if (curve.points.some((point, i) => i > 0 && obstacles.some((obstacle) => segmentHitsObstacle(curve.points[i - 1], point, obstacle, radius)))) {
    straight = true; curve = sampleCurve(nodes, true);
  }
  return Object.freeze({ from: start, to: end, points: Object.freeze(curve.points), distances: Object.freeze(curve.distances), length: curve.distances.at(-1)!, radius, nodes, straight });
}

/**
 * Normalized elapsed time. The camera covers the whole curve at a continuously varying speed: it starts and
 * arrives gently, and passes the waypoints without stopping. Orientation and optics follow the same easing.
 */
export function travelPose(path: TravelPath, progress: number): TravelPose {
  if (!Number.isFinite(progress)) throw new Error('Progression du trajet non finie.');
  if (progress <= 0) return path.from;
  if (progress >= 1) return path.to;
  const eased = travelEase(progress), distance = eased * path.length, { distances } = path;
  let low = 0, high = distances.length - 1;
  while (high - low > 1) { const middle = (low + high) >> 1; if (distances[middle] <= distance) low = middle; else high = middle; }
  const span = distances[high] - distances[low];
  const sample = low + (span > 0 ? (distance - distances[low]) / span : 0);
  const position = path.nodes ? curvePoint(path.nodes, sample / travelSamplesPerLeg, path.straight === true) : path.points[Math.round(sample)];
  const mix = (a: number, b: number) => a + (b - a) * eased;
  return Object.freeze({ position,
    rotation: interpolateRotation(path.from.rotation, path.to.rotation, eased),
    fovDegrees: mix(path.from.fovDegrees, path.to.fovDegrees), near: mix(path.from.near, path.to.near), far: mix(path.from.far, path.to.far) });
}
