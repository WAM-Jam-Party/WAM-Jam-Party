// Copied from the VirtualCam director (src/domain/cameras/cameraDefinition.ts, integration-regie-decors 00c1506).
// Keep it identical to the original so both sides stay compatible: change it there first.
/**
 * Capture camera number: C1…C9 always exist (presets); since 14 December 2026 the director may add cameras
 * C10…C18 with a right click in the scene, and remove them. The observation, projection and temporary cameras
 * stay outside this numbering.
 */
export type CameraId = number;
export const defaultCameraCount = 9;
export const maxCameraCount = 18;
export type Position3 = readonly [number, number, number];
export type Rotation4 = readonly [number, number, number, number];
export interface CameraPose { position: Position3; rotation: Rotation4 }
export interface CameraDefinition {
  id: CameraId;
  name: string;
  pose: CameraPose;
  fovDegrees: number;
  near: number;
  far: number;
}

export function assertCameraId(id: number): asserts id is CameraId {
  if (!Number.isInteger(id) || id < 1 || id > maxCameraCount) throw new Error(`Identifiant caméra invalide : choisir 1 à ${maxCameraCount}.`);
}

/** C1…C9: the preset cameras of the concert, never removed. */
export function isDefaultCamera(id: number): boolean {
  return Number.isInteger(id) && id >= 1 && id <= defaultCameraCount;
}

export function validateCamera(definition: CameraDefinition): void {
  assertCameraId(definition.id);
  if (!definition.name.trim()) throw new Error('Paramètres de caméra invalides.');
  validateCameraView(definition);
}

/** Shared optical/pose constraints, also applicable outside the numbered registry. */
export function validateCameraView(definition: Pick<CameraDefinition, 'pose' | 'fovDegrees' | 'near' | 'far'>): void {
  if (definition.pose.position.length !== 3 || definition.pose.rotation.length !== 4) throw new Error('Pose caméra incomplète.');
  const { position: [x, y, z], rotation } = definition.pose;
  if (![x, y, z, ...rotation, definition.fovDegrees, definition.near, definition.far].every(Number.isFinite)) throw new Error('Paramètres de caméra invalides.');
  if (x < -35 || x > 35 || y < 0.5 || y > 25 || z < -35 || z > 25) throw new Error('Position caméra hors limites.');
  if (rotation.length !== 4 || Math.abs(Math.hypot(...rotation) - 1) > 1e-5) throw new Error('Rotation caméra invalide.');
  if (definition.fovDegrees < 20 || definition.fovDegrees > 90 || definition.near <= 0 || definition.far <= definition.near) throw new Error('Objectif caméra invalide.');
}

export function lookAtRotation(position: Position3, target: Position3): Rotation4 {
  const [dx, dy, dz] = target.map((value, index) => value - position[index]);
  if (![dx, dy, dz].every(Number.isFinite) || Math.hypot(dx, dy, dz) < 1e-6) throw new Error('Cible de visée invalide.');
  const yaw = Math.atan2(dx, dz) / 2;
  const pitch = -Math.atan2(dy, Math.hypot(dx, dz)) / 2;
  return [Math.cos(yaw) * Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch), -Math.sin(yaw) * Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
}

export function cloneCamera(definition: CameraDefinition): CameraDefinition {
  return { ...definition, pose: { position: [...definition.pose.position], rotation: [...definition.pose.rotation] } };
}
