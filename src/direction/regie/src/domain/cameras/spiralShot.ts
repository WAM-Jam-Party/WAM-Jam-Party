import { lookAtRotation, validateCamera } from './cameraDefinition';
import type { CameraDefinition, Position3 } from './cameraDefinition';
import { segmentHitsObstacle, validateTravelObstacle } from './travelCollision';
import type { TravelObstacle } from './travelCollision';
import { createBandLayout } from '../concert/bandLayout';
import { stageLayout } from '../concert/concertLayout';
import { interpolateRotation, travelClearance } from './travelPath';
import type { TravelPath, TravelPose } from './travelPath';

/**
 * "Spirale aérienne": camera movement observed in the reference clip, adapted to this stage.
 * Three phases, with the clip's own proportions (1.9 s, 3.7 s and 2.7 s out of 8.3 s):
 * a full descending turn around the singer, a nearly still wide shot over the crowd, then a push-in
 * ending exactly on camera B. It starts on its own aerial view and never depends on camera A.
 */
export const spiralPhases = Object.freeze({ turnEnd: 0.23, holdEnd: 0.675 });
export const spiralDirectionDegrees = -361;

interface SpiralKey { readonly azimuth: number; readonly radius: number; readonly height: number; readonly aim: number; readonly fov: number }
/**
 * Azimuth 0 = audience side, negative = towards the left side screen first. The turn enters under the
 * roof through the open front (between the towers and the hanging speakers) and leaves the same way.
 */
const keys: readonly SpiralKey[] = [
  { azimuth: 0, radius: 19, height: 21, aim: 2.4, fov: 50 },
  { azimuth: -35, radius: 14, height: 14.5, aim: 2.6, fov: 51 },
  { azimuth: -60, radius: 9, height: 9.4, aim: 2.9, fov: 53 },
  { azimuth: -78, radius: 6.8, height: 7.6, aim: 3.2, fov: 55 },
  { azimuth: -130, radius: 5.4, height: 6.3, aim: 3.6, fov: 57 },
  { azimuth: -190, radius: 5.2, height: 5.8, aim: 3.8, fov: 58 },
  { azimuth: -240, radius: 5.6, height: 5.4, aim: 3.6, fov: 57 },
  { azimuth: -283, radius: 6.8, height: 5, aim: 3.2, fov: 55 },
  { azimuth: -300, radius: 8.6, height: 4.7, aim: 2.9, fov: 53 },
  { azimuth: -328, radius: 12.2, height: 4.2, aim: 2.2, fov: 50 },
  { azimuth: -351, radius: 15.4, height: 3.7, aim: 1.7, fov: 46 },
  { azimuth: -361, radius: 20.6, height: 3.4, aim: 1.6, fov: 42 },
];
/** Slow drift of the held wide shot. */
const drift = Object.freeze({ azimuth: 1, radius: -0.6 });
const smooth = (value: number) => value * value * (3 - 2 * value);
const singer = createBandLayout(stageLayout).find((musician) => musician.role === 'singer')!.position;

/** Monotone cubic interpolation (Fritsch–Carlson): continuous speed, no overshoot between keys. */
function interpolate(value: (key: SpiralKey) => number, azimuth: number): number {
  const x = keys.map((key) => -key.azimuth), y = keys.map(value), target = Math.max(x[0], Math.min(x.at(-1)!, -azimuth));
  const slopes = x.slice(1).map((end, i) => (y[i + 1] - y[i]) / (end - x[i]));
  const tangents = x.map((_, i) => i === 0 ? slopes[0] : i === x.length - 1 ? 0
    : slopes[i - 1] * slopes[i] <= 0 ? 0 : 2 / (1 / slopes[i - 1] + 1 / slopes[i]));
  let i = 0;
  while (i < x.length - 2 && target > x[i + 1]) i++;
  const width = x[i + 1] - x[i], t = (target - x[i]) / width, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * width * tangents[i] + (3 * t2 - 2 * t3) * y[i + 1] + (t3 - t2) * width * tangents[i + 1];
}

function orbitPose(azimuth: number, radiusOffset: number, azimuthOffset: number, near: number, far: number): TravelPose {
  const angle = (azimuth + azimuthOffset) * Math.PI / 180, radius = interpolate((key) => key.radius, azimuth) + radiusOffset;
  const position: Position3 = Object.freeze([singer[0] + Math.sin(angle) * radius, interpolate((key) => key.height, azimuth), singer[2] - Math.cos(angle) * radius] as const);
  return Object.freeze({ position, rotation: Object.freeze(lookAtRotation(position, [singer[0], interpolate((key) => key.aim, azimuth), singer[2]])),
    fovDegrees: interpolate((key) => key.fov, azimuth), near, far });
}

function wideEnd(near: number, far: number): TravelPose { return orbitPose(spiralDirectionDegrees, drift.radius, drift.azimuth, near, far); }

/** Pose at a normalized time; the last pose is camera B itself, without any jump. */
export function spiralPose(to: TravelPose, progress: number): TravelPose {
  if (!Number.isFinite(progress)) throw new Error('Progression de la spirale non finie.');
  if (progress >= 1) return to;
  const { turnEnd, holdEnd } = spiralPhases;
  if (progress <= turnEnd) {
    // The clip starts in motion and decelerates until the wide shot.
    const turn = 1 - (1 - Math.max(0, progress) / turnEnd) ** 1.6;
    return orbitPose(spiralDirectionDegrees * turn, 0, 0, to.near, to.far);
  }
  if (progress <= holdEnd) {
    const held = smooth((progress - turnEnd) / (holdEnd - turnEnd));
    return orbitPose(spiralDirectionDegrees, drift.radius * held, drift.azimuth * held, to.near, to.far);
  }
  const from = wideEnd(to.near, to.far), eased = smooth((progress - holdEnd) / (1 - holdEnd));
  const mix = (a: number, b: number) => a + (b - a) * eased;
  // Follow the central aisle between the régie boards first, then slide sideways towards B.
  const sideways = eased ** 2.4;
  return Object.freeze({ position: Object.freeze(from.position.map((value, axis) => axis === 0 ? value + (to.position[0] - value) * sideways : mix(value, to.position[axis]))) as unknown as Position3,
    rotation: interpolateRotation(from.rotation, to.rotation, eased), fovDegrees: mix(from.fovDegrees, to.fovDegrees), near: to.near, far: to.far });
}

const samples = 400;

/** Samples the real curve finely and sweeps every chord against the declared obstacles before any movement. */
export function createSpiralPath(destination: CameraDefinition, obstacles: readonly TravelObstacle[] = []): TravelPath {
  validateCamera(destination);
  obstacles.forEach(validateTravelObstacle);
  const to: TravelPose = Object.freeze({ position: Object.freeze([...destination.pose.position] as const) as Position3,
    rotation: Object.freeze([...destination.pose.rotation] as const) as TravelPose['rotation'], fovDegrees: destination.fovDegrees, near: destination.near, far: destination.far });
  const points = Array.from({ length: samples + 1 }, (_, i) => spiralPose(to, i / samples).position);
  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + Math.hypot(...points[i].map((value, axis) => value - points[i - 1][axis])));
  const tangent = Math.tan(Math.max(58, destination.fovDegrees) * Math.PI / 360);
  const radius = travelClearance + to.near * Math.sqrt(1 + tangent * tangent * (1 + (16 / 9) ** 2));
  for (let i = 1; i < points.length; i++) for (const obstacle of obstacles) {
    if (segmentHitsObstacle(points[i - 1], points[i], obstacle, radius)) {
      throw new Error(`Spirale bloquée : ${obstacle.label}. Choisir une autre caméra d’arrivée, une coupe ou un effet 2D.`);
    }
  }
  return Object.freeze({ kind: 'spiral', from: spiralPose(to, 0), to, points: Object.freeze(points), distances: Object.freeze(distances), length: distances.at(-1)!, radius });
}
