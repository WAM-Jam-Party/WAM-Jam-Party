// Copied from the VirtualCam director (src/domain/cameras/cameraPlacement.ts, integration-regie-decors 00c1506).
// Keep it identical to the original so both sides stay compatible: change it there first.
import type { CameraDefinition, CameraId, Position3 } from './cameraDefinition.ts';
import { validateCamera } from './cameraDefinition.ts';

/**
 * Placement of a camera added with a right click (addition of 14 December 2026). The new camera stands a little
 * in front of the clicked surface (on the ground: at eye height), inside the camera space. Its orientation is left
 * to the director: it looks straight ahead along +Z (towards the stage), level, until ORIENTER or VISER LA SCÈNE.
 */
export const placementOffset = 1.5;
/** Without any surface under the pointer (sky), the camera is placed this far along the pointing ray. */
export const placementDistance = 12;
export const cameraSpace = Object.freeze({ min: [-35, 0.5, -35] as const, max: [35, 25, 25] as const });
export const addedCameraFov = 50;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function clampToCameraSpace(point: Position3): Position3 {
  return [0, 1, 2].map((axis) => clamp(point[axis], cameraSpace.min[axis], cameraSpace.max[axis])) as unknown as Position3;
}

/**
 * Position of the new camera. `hit` is the clicked point and its surface normal, `ray` the pointing direction from
 * the observer. The normal is turned towards the observer, so the camera never ends up behind the surface.
 */
export function placementPosition(ray: { readonly origin: Position3; readonly direction: Position3 }, hit?: { readonly point: Position3; readonly normal: Position3 } | null): Position3 {
  const values = [...ray.origin, ...ray.direction, ...(hit ? [...hit.point, ...hit.normal] : [])];
  if (!values.every(Number.isFinite)) throw new Error('Emplacement de caméra invalide.');
  const length = Math.hypot(...ray.direction);
  if (length < 1e-9) throw new Error('Emplacement de caméra invalide.');
  const direction = ray.direction.map((value) => value / length);
  if (!hit) return clampToCameraSpace(ray.origin.map((value, axis) => value + direction[axis] * placementDistance) as unknown as Position3);
  const normalLength = Math.hypot(...hit.normal);
  let normal = normalLength < 1e-9 ? direction.map((value) => -value) : hit.normal.map((value) => value / normalLength);
  if (normal.reduce((sum, value, axis) => sum + value * direction[axis], 0) > 0) normal = normal.map((value) => -value);
  return clampToCameraSpace(hit.point.map((value, axis) => value + normal[axis] * placementOffset) as unknown as Position3);
}

/** Definition of an added camera: neutral level orientation along +Z, standard optics. */
export function addedCamera(id: CameraId, position: Position3): CameraDefinition {
  const definition: CameraDefinition = {
    id, name: `Caméra ${id}`, pose: { position: clampToCameraSpace(position), rotation: [0, 0, 0, 1] }, fovDegrees: addedCameraFov, near: 0.1, far: 200,
  };
  validateCamera(definition);
  return definition;
}
