import { lookAtRotation } from './cameraDefinition';
import type { CameraPose, Position3, Rotation4 } from './cameraDefinition';

/**
 * Navigation through a capture camera's own view, as in Blender with the camera locked to the view (addition of
 * 16 December 2026): a drag orbits around a pivot in front of the camera, Shift + drag pans, Ctrl + drag travels
 * along the line of sight; the wheel also travels. The modifier is read when the drag starts.
 */
export type ViewNavigation = 'orbit' | 'pan' | 'travel';

export const viewNavigationLimits = Object.freeze({
  /** Degrees of orbit per pixel of drag. */
  orbitDegreesPerPixel: 0.3,
  /** The orbit never passes over the pivot: elevation kept within ±85°. */
  maxElevationDegrees: 85,
  /** Pivot distance in front of the camera, from the stage centre, kept within these bounds. */
  minPivot: 2,
  maxPivot: 40,
  /** Pivot distance when the stage centre is behind the camera. */
  defaultPivot: 10,
  /** Ctrl + drag: fraction of the pivot distance travelled per pixel. */
  travelPerPixel: 0.005,
  /** One wheel notch (deltaY 100): fraction of the pivot distance, at least `minWheelMeters`. */
  wheelFraction: 0.1,
  minWheelMeters: 0.25,
});

/** Same reference point as VISER LA SCÈNE: the musicians. */
export const stageCentre: Position3 = [0, 3, 10];

export function navigationFor(modifiers: { readonly shiftKey: boolean; readonly ctrlKey: boolean; readonly metaKey?: boolean }): ViewNavigation {
  if (modifiers.ctrlKey || modifiers.metaKey) return 'travel';
  return modifiers.shiftKey ? 'pan' : 'orbit';
}

/** Rotates `v` by the unit quaternion `q` (BabylonJS convention, [x, y, z, w]). */
export function rotateVector(q: Rotation4, v: Position3): Position3 {
  const [x, y, z, w] = q;
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])];
}

/** Line of sight, right and up axes of a camera (left-handed, +Z forward). */
export function viewAxes(rotation: Rotation4): { readonly forward: Position3; readonly right: Position3; readonly up: Position3 } {
  return { forward: rotateVector(rotation, [0, 0, 1]), right: rotateVector(rotation, [1, 0, 0]), up: rotateVector(rotation, [0, 1, 0]) };
}

const add = (a: Position3, b: Position3, scale = 1): Position3 => [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const finite = (...values: number[]) => values.every(Number.isFinite);

/** Distance of the orbit pivot: the stage centre seen along the line of sight, kept within the limits. */
export function pivotDistance(pose: CameraPose, target: Position3 = stageCentre): number {
  const { forward } = viewAxes(pose.rotation);
  const along = (target[0] - pose.position[0]) * forward[0] + (target[1] - pose.position[1]) * forward[1] + (target[2] - pose.position[2]) * forward[2];
  if (!Number.isFinite(along) || along <= 0) return viewNavigationLimits.defaultPivot;
  return clamp(along, viewNavigationLimits.minPivot, viewNavigationLimits.maxPivot);
}

export function orbitPivot(pose: CameraPose, distance = pivotDistance(pose)): Position3 {
  return add(pose.position, viewAxes(pose.rotation).forward, distance);
}

/**
 * Orbit around `pivot` from the pose at the start of the drag: dragging right turns the scene to the right (the
 * camera goes round to its left), dragging down shows it from higher up. The camera keeps looking at the pivot, level.
 */
export function orbitPose(start: CameraPose, pivot: Position3, dx: number, dy: number): CameraPose {
  if (!finite(dx, dy, ...pivot)) throw new Error('Geste de navigation non fini.');
  const offset: Position3 = [start.position[0] - pivot[0], start.position[1] - pivot[1], start.position[2] - pivot[2]];
  const radius = Math.hypot(...offset);
  if (radius < 1e-6) return { position: [...start.position], rotation: [...start.rotation] };
  const k = viewNavigationLimits.orbitDegreesPerPixel * Math.PI / 180, limit = viewNavigationLimits.maxElevationDegrees * Math.PI / 180;
  const azimuth = Math.atan2(offset[0], offset[2]) + dx * k;
  const elevation = clamp(Math.asin(clamp(offset[1] / radius, -1, 1)) + dy * k, -limit, limit);
  const position: Position3 = [pivot[0] + radius * Math.cos(elevation) * Math.sin(azimuth), pivot[1] + radius * Math.sin(elevation), pivot[2] + radius * Math.cos(elevation) * Math.cos(azimuth)];
  return { position, rotation: lookAtRotation(position, pivot) };
}

/**
 * Pan in the image plane: the scene follows the pointer. `viewHeight` is the preview height in pixels and
 * `distance` the pivot distance, so that a point at the pivot stays under the pointer.
 */
export function panPose(start: CameraPose, dx: number, dy: number, fovDegrees: number, viewHeight: number, distance = pivotDistance(start)): CameraPose {
  if (!finite(dx, dy, fovDegrees, viewHeight, distance) || viewHeight <= 0) throw new Error('Geste de navigation non fini.');
  const metres = 2 * distance * Math.tan(fovDegrees * Math.PI / 360) / viewHeight;
  const { right, up } = viewAxes(start.rotation);
  return { position: add(add(start.position, right, -dx * metres), up, dy * metres), rotation: [...start.rotation] };
}

/** Travelling along the line of sight: dragging up moves forward. */
export function travellingPose(start: CameraPose, dy: number, distance = pivotDistance(start)): CameraPose {
  if (!finite(dy, distance)) throw new Error('Geste de navigation non fini.');
  return { position: add(start.position, viewAxes(start.rotation).forward, -dy * distance * viewNavigationLimits.travelPerPixel), rotation: [...start.rotation] };
}

/** Wheel: forward when rolled away (negative deltaY), one notch per 100 units. */
export function wheelPose(start: CameraPose, deltaY: number, distance = pivotDistance(start)): CameraPose {
  if (!finite(deltaY, distance)) throw new Error('Geste de navigation non fini.');
  const step = Math.max(viewNavigationLimits.minWheelMeters, distance * viewNavigationLimits.wheelFraction);
  return { position: add(start.position, viewAxes(start.rotation).forward, -deltaY / 100 * step), rotation: [...start.rotation] };
}
