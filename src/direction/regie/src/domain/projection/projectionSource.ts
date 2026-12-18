import { assertCameraId } from '../cameras/cameraDefinition';
import type { CameraDefinition, CameraId } from '../cameras/cameraDefinition';
import type { TravelPose } from '../cameras/travelPath';

/**
 * What the projection camera shows (additions of 14 December 2026): its own framed general view, or what one capture
 * camera sees, C1 excepted (on the user's request). In both cases the image is rendered by the single general pass,
 * the projection camera taking the pose and optics of the chosen camera at every frame: no second pass, and the
 * projection still never feeds screens 1…3.
 */
export type ProjectionSource = { readonly kind: 'general' } | { readonly kind: 'camera'; readonly id: CameraId };

export const generalSource: ProjectionSource = Object.freeze({ kind: 'general' });

/** C1 is never offered to the projection. */
export function isProjectableCamera(id: CameraId): boolean { return id !== 1; }

export function cameraSource(id: number): ProjectionSource {
  assertCameraId(id);
  if (!isProjectableCamera(id)) throw new Error('C1 n’est pas proposée pour la projection : choisir une autre caméra.');
  return Object.freeze({ kind: 'camera', id });
}

/** Stable value: `general` or `camera-2`…`camera-18`. */
export function sourceKey(source: ProjectionSource): string {
  return source.kind === 'general' ? 'general' : `camera-${source.id}`;
}

export function parseProjectionSource(value: string): ProjectionSource {
  if (value === 'general') return generalSource;
  const camera = /^camera-(\d{1,2})$/.exec(value);
  if (camera) return cameraSource(Number(camera[1]));
  throw new Error('Source de projection invalide : choisir la vue générale ou une caméra.');
}

export function sameSource(a: ProjectionSource, b: ProjectionSource): boolean {
  return sourceKey(a) === sourceKey(b);
}

/** Short label, e.g. « Vue générale » or « C5 ». */
export function sourceLabel(source: ProjectionSource): string {
  return source.kind === 'general' ? 'Vue générale' : `C${source.id}`;
}

/** Framing commands move only the general camera; a projected camera keeps its own pose. */
export function framingRefusal(source: ProjectionSource): string | null {
  if (source.kind === 'general') return null;
  return `Cadrage indisponible : la projection montre C${source.id}. Choisir « Vue générale » pour cadrer.`;
}

/** Pose of the projection camera showing a capture camera: same position, orientation, vertical FOV and planes. */
export function cameraProjectionPose(camera: CameraDefinition): TravelPose {
  return Object.freeze({
    position: Object.freeze([...camera.pose.position]) as unknown as TravelPose['position'],
    rotation: Object.freeze([...camera.pose.rotation]) as unknown as TravelPose['rotation'],
    fovDegrees: camera.fovDegrees, near: camera.near, far: camera.far,
  });
}
