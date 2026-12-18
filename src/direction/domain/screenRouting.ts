// Copied from the VirtualCam director (src/domain/direction/screenRouting.ts, integration-regie-decors 00c1506).
// Keep it identical to the original so both sides stay compatible: change it there first.
import { assertCameraId } from './cameraDefinition.ts';
import type { CameraId } from './cameraDefinition.ts';
import { screenLimits } from './screenDefinition.ts';

/**
 * Screen numbers: 1 = gauche, 2 = droite, 3 = centre in the built-in concert. Screens added by other code
 * (16 December 2026) take the next free numbers; a routing table always lists exactly the screens present.
 */
export type ScreenId = number;
export type RoutingTable = Record<ScreenId, CameraId | null>;
/** Shared with the stage kit, which validates screen definitions. */
export { screenLimits };
/** The three screens of the built-in concert. */
export const defaultScreenIds: readonly ScreenId[] = Object.freeze([1, 2, 3]);
export const emptyRouting = (ids: readonly ScreenId[] = defaultScreenIds): RoutingTable => Object.fromEntries(ids.map((id) => [id, null]));

export function assertScreenId(id: number): asserts id is ScreenId {
  if (!Number.isInteger(id) || id < 1 || id > screenLimits.maxId) throw new Error(`Identifiant écran invalide : choisir 1 à ${screenLimits.maxId}.`);
}

/** Screens of a routing table, in ascending order. */
export function routedScreens(routes: RoutingTable): ScreenId[] {
  return Object.keys(routes).map(Number).sort((a, b) => a - b);
}

export function planRouting(current: RoutingTable, camera: number, targets: readonly number[]): RoutingTable {
  assertCameraId(camera);
  if (!targets.length) throw new Error('Choisir au moins un écran.');
  targets.forEach(assertScreenId);
  for (const id of targets) if (!(id in current)) throw new Error(`L’écran ${id} n’existe plus.`);
  const next = { ...current };
  for (const id of targets) next[id] = camera;
  return next;
}

export function sameRouting(a: RoutingTable, b: RoutingTable): boolean {
  const screens = routedScreens(a);
  return screens.length === routedScreens(b).length && screens.every((id) => id in b && a[id] === b[id]);
}

export function routingSources(routes: RoutingTable): CameraId[] {
  return [...new Set(routedScreens(routes).map((id) => routes[id]).filter((id): id is CameraId => id !== null))];
}

/** Adds a screen without signal; an existing screen keeps its source. */
export function withScreen(routes: RoutingTable, id: ScreenId): RoutingTable {
  assertScreenId(id);
  if (id in routes) return { ...routes };
  if (routedScreens(routes).length >= screenLimits.max) throw new Error(`${screenLimits.max} écrans au plus.`);
  return { ...routes, [id]: null };
}

export function withoutScreen(routes: RoutingTable, id: ScreenId): RoutingTable {
  const next = { ...routes };
  delete next[id];
  return next;
}
