import { addedCamera } from '../regie/src/domain/cameras/cameraPlacement.ts';
import { cloneCamera, maxCameraCount, validateCamera } from '../regie/src/domain/cameras/cameraDefinition.ts';
import type { CameraDefinition, CameraId, CameraPose, Position3 } from '../regie/src/domain/cameras/cameraDefinition.ts';
import { createCameraPresets } from '../regie/src/domain/cameras/cameraPresets.ts';
import { screenLayout } from '../regie/packages/stage-kit/src/domain/concert/concertLayout.ts';
import { validateScreens } from '../regie/packages/stage-kit/src/domain/screens/screenDefinition.ts';
import type { ScreenDefinition } from '../regie/packages/stage-kit/src/domain/screens/screenDefinition.ts';
import { assertScreenId } from '../regie/src/domain/direction/screenRouting.ts';
import type { RoutingTable, ScreenId } from '../regie/src/domain/direction/screenRouting.ts';

/**
 * What the director has set up, and what everyone in the session sees of it: the capture cameras, the
 * screens, and which camera each screen shows. Positions are in the coordinates of the VirtualCam director
 * (ground at y = 0, stage centred on z = 10, audience towards -z); the view places that frame in the world.
 *
 * Pure data and pure functions: no BabylonJS, no Yjs, so it can be tested and shared as is.
 */
export interface DirectionSnapshot {
  /** In ascending id. */
  cameras: CameraDefinition[];
  /** In ascending id. */
  screens: ScreenDefinition[];
  /** Exactly the screens present; null is a black screen. */
  routing: RoutingTable;
}

const byId = (a: { id: number }, b: { id: number }) => a.id - b.id;

export function cloneScreen(screen: ScreenDefinition): ScreenDefinition {
  return { ...screen, position: { ...screen.position } };
}

export function cloneDirection(snapshot: DirectionSnapshot): DirectionSnapshot {
  return { cameras: snapshot.cameras.map(cloneCamera), screens: snapshot.screens.map(cloneScreen), routing: { ...snapshot.routing } };
}

/**
 * The set up of a session where nobody has directed yet: the nine cameras of the director and the three
 * screens of its concert. Screen n starts on camera n, so the screens show something
 * from the start.
 */
export function defaultDirection(): DirectionSnapshot {
  const cameras = createCameraPresets();
  const screens = screenLayout.map(cloneScreen).sort(byId);
  const routing: RoutingTable = Object.fromEntries(screens.map((screen, index) => [screen.id, cameras[index]?.id ?? null]));
  return { cameras, screens, routing };
}

/** A camera received from another participant, or null when it is not a valid one: peers are not trusted. */
export function readCamera(value: unknown): CameraDefinition | null {
  try {
    const camera = value as CameraDefinition;
    if (!camera || typeof camera !== 'object' || typeof camera.name !== 'string' || camera.name.length > 80) return null;
    if (!camera.pose || !Array.isArray(camera.pose.position) || !Array.isArray(camera.pose.rotation)) return null;
    // JSON and the network have a single zero: -0 is read as 0, so every participant holds the same numbers
    const zero = (value: number) => value || 0;
    const { position: [x, y, z], rotation: [qx, qy, qz, qw] } = cloneCamera(camera).pose;
    const pose = { position: [x, y, z].map(zero) as unknown as Position3, rotation: [qx, qy, qz, qw].map(zero) as unknown as CameraPose['rotation'] };
    const read: CameraDefinition = { id: camera.id, name: camera.name, pose, fovDegrees: camera.fovDegrees, near: camera.near, far: camera.far };
    validateCamera(read);
    return read;
  } catch {
    return null;
  }
}

/** A screen received from another participant, or null when it is not a valid one. */
export function readScreen(value: unknown): ScreenDefinition | null {
  try {
    const screen = value as ScreenDefinition;
    if (!screen || typeof screen !== 'object' || typeof screen.name !== 'string' || screen.name.length > 80) return null;
    if (!screen.position || typeof screen.position !== 'object') return null;
    const { x, y, z } = screen.position;
    const read: ScreenDefinition = { id: screen.id, name: screen.name, width: screen.width, height: screen.height, position: { x, y, z } };
    validateScreens([read]);
    return read;
  } catch {
    return null;
  }
}

/**
 * The routing of `screens`, read from `entries` (screen id to camera id): a screen without a valid entry, or
 * showing a camera that does not exist, is black.
 */
export function readRouting(entries: Readonly<Record<string, unknown>>, screens: readonly ScreenDefinition[], cameras: readonly CameraDefinition[]): RoutingTable {
  const known = new Set(cameras.map((camera) => camera.id));
  return Object.fromEntries(screens.map((screen) => {
    const camera = entries[String(screen.id)];
    return [screen.id, typeof camera === 'number' && known.has(camera) ? camera : null];
  }));
}

/** A whole set up, as saved with a session, or null when it cannot be used. */
export function readDirection(value: unknown): DirectionSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as { cameras?: unknown; screens?: unknown; routing?: unknown };
  if (!Array.isArray(data.cameras) || !Array.isArray(data.screens)) return null;
  const cameras = unique(data.cameras.map(readCamera)).sort(byId);
  const screens = unique(data.screens.map(readScreen)).sort(byId);
  if (!cameras.length || !screens.length) return null;
  const routing = readRouting((data.routing && typeof data.routing === 'object' ? data.routing : {}) as Record<string, unknown>, screens, cameras);
  return { cameras, screens, routing };
}

/** Valid entries only, the first of each id. */
function unique<T extends { id: number }>(values: readonly (T | null)[]): T[] {
  const seen = new Set<number>();
  return values.filter((value): value is T => value !== null && !seen.has(value.id) && !!seen.add(value.id));
}

// ---- Changes the director may make. Each returns a new snapshot, or throws with the reason. ----

function assertCamera(snapshot: DirectionSnapshot, id: number): void {
  if (!snapshot.cameras.some((camera) => camera.id === id)) throw new Error(`Caméra C${id} inexistante.`);
}

/** Shows `camera` on each of `screens`, or black when `camera` is null. */
export function routeScreens(snapshot: DirectionSnapshot, screens: readonly number[], camera: CameraId | null): DirectionSnapshot {
  if (!screens.length) throw new Error('Choisir au moins un écran.');
  if (camera !== null) assertCamera(snapshot, camera);
  const routing = { ...snapshot.routing };
  for (const id of screens) {
    assertScreenId(id);
    if (!(id in routing)) throw new Error(`L’écran ${id} n’existe plus.`);
    routing[id as ScreenId] = camera;
  }
  return { ...cloneDirection(snapshot), routing };
}

export function moveCamera(snapshot: DirectionSnapshot, id: CameraId, pose: CameraPose): DirectionSnapshot {
  assertCamera(snapshot, id);
  const next = cloneDirection(snapshot);
  next.cameras = next.cameras.map((camera) => {
    if (camera.id !== id) return camera;
    const moved = { ...camera, pose: { position: [...pose.position] as unknown as Position3, rotation: [...pose.rotation] as unknown as CameraPose['rotation'] } };
    validateCamera(moved);
    return moved;
  });
  return next;
}

/** Replaces a camera's name, pose and optics. */
export function updateCamera(snapshot: DirectionSnapshot, definition: CameraDefinition): DirectionSnapshot {
  assertCamera(snapshot, definition.id);
  validateCamera(definition);
  const next = cloneDirection(snapshot);
  next.cameras = next.cameras.map((camera) => camera.id === definition.id ? cloneCamera(definition) : camera);
  return next;
}

/** Adds a camera at `position` under the smallest free number, as the director does with a right click. */
export function addCamera(snapshot: DirectionSnapshot, position: Position3): { snapshot: DirectionSnapshot; camera: CameraDefinition } {
  const used = new Set(snapshot.cameras.map((camera) => camera.id));
  let id = 1;
  while (used.has(id)) id++;
  if (id > maxCameraCount) throw new Error(`${maxCameraCount} caméras au maximum.`);
  const camera = addedCamera(id, position);
  const next = cloneDirection(snapshot);
  next.cameras = [...next.cameras, camera].sort(byId);
  return { snapshot: next, camera: cloneCamera(camera) };
}

/** Removes a camera, as long as one remains; the screens that showed it go black. */
export function removeCamera(snapshot: DirectionSnapshot, id: CameraId): DirectionSnapshot {
  assertCamera(snapshot, id);
  if (snapshot.cameras.length === 1) throw new Error('Garder au moins une caméra.');
  const next = cloneDirection(snapshot);
  next.cameras = next.cameras.filter((camera) => camera.id !== id);
  for (const screen of Object.keys(next.routing)) if (next.routing[Number(screen)] === id) next.routing[Number(screen)] = null;
  return next;
}
