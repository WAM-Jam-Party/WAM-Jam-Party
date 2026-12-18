import * as Y from 'yjs';
import type { CameraDefinition, CameraId, CameraPose, Position3 } from './regie/src/domain/cameras/cameraDefinition.ts';
import {
  addCamera, defaultDirection, moveCamera, readCamera, readDirection, readRouting, readScreen,
  removeCamera, routeScreens, updateCamera,
} from './domain/directionState.ts';
import type { DirectionSnapshot } from './domain/directionState.ts';

/**
 * The direction set up, shared by everyone in the session through the Yjs document, next to the instruments.
 *
 * Four top level maps, so that two participants never race to create a nested one:
 * - `direction`: `seeded` once the director has changed anything. Until then everyone shows the default set up,
 *   computed locally, so nothing has to be written for the screens to work.
 * - `direction.cameras` and `direction.screens`: one entry per id, a plain JSON definition.
 * - `direction.routing`: screen id to camera id, or null for black.
 *
 * Only the director may change it. Like every rule of a peer to peer session, this is enforced by each client,
 * not by a server; what is read from the document is validated, so a bad entry is ignored rather than shown.
 */
const STATE = 'direction';
const CAMERAS = 'direction.cameras';
const SCREENS = 'direction.screens';
const ROUTING = 'direction.routing';

interface DirectionMaps {
  state: Y.Map<unknown>;
  cameras: Y.Map<unknown>;
  screens: Y.Map<unknown>;
  routing: Y.Map<unknown>;
}

function mapsOf(doc: Y.Doc): DirectionMaps {
  return { state: doc.getMap(STATE), cameras: doc.getMap(CAMERAS), screens: doc.getMap(SCREENS), routing: doc.getMap(ROUTING) };
}

function isSeeded(maps: DirectionMaps): boolean {
  return maps.state.get('seeded') === true;
}

function readMaps(maps: DirectionMaps): DirectionSnapshot {
  if (!isSeeded(maps)) return defaultDirection();
  const cameras = [...maps.cameras.entries()]
    .map(([key, value]) => { const camera = readCamera(value); return camera && String(camera.id) === key ? camera : null; })
    .filter((camera): camera is CameraDefinition => camera !== null)
    .sort((a, b) => a.id - b.id);
  const screens = [...maps.screens.entries()]
    .map(([key, value]) => { const screen = readScreen(value); return screen && String(screen.id) === key ? screen : null; })
    .filter((screen): screen is NonNullable<typeof screen> => screen !== null)
    .sort((a, b) => a.id - b.id);
  // A seeded document stripped of every camera or screen is not something the director can do: fall back
  if (!cameras.length || !screens.length) return defaultDirection();
  return { cameras, screens, routing: readRouting(maps.routing.toJSON(), screens, cameras) };
}

/** Writes only what differs, so a change of one camera sends one camera. */
function syncMap(map: Y.Map<unknown>, entries: ReadonlyMap<string, unknown>): void {
  for (const key of [...map.keys()]) if (!entries.has(key)) map.delete(key);
  for (const [key, value] of entries) {
    if (JSON.stringify(map.get(key)) !== JSON.stringify(value)) map.set(key, value);
  }
}

function writeMaps(maps: DirectionMaps, snapshot: DirectionSnapshot): void {
  syncMap(maps.cameras, new Map(snapshot.cameras.map((camera) => [String(camera.id), camera])));
  syncMap(maps.screens, new Map(snapshot.screens.map((screen) => [String(screen.id), screen])));
  syncMap(maps.routing, new Map(Object.entries(snapshot.routing).map(([screen, camera]) => [screen, camera])));
  if (!isSeeded(maps)) maps.state.set('seeded', true);
}

/** The set up to save with the session, or null while nobody has directed. */
export function savedDirection(doc: Y.Doc): DirectionSnapshot | null {
  const maps = mapsOf(doc);
  return isSeeded(maps) ? readMaps(maps) : null;
}

/**
 * Puts back the set up saved with the session. Done by the first participant while the session loads, whatever
 * their role, as the instruments and the tempo are: it restores, it does not direct.
 * Returns whether something was restored.
 */
export function restoreDirection(doc: Y.Doc, saved: unknown): boolean {
  const snapshot = readDirection(saved);
  if (!snapshot) return false;
  doc.transact(() => writeMaps(mapsOf(doc), snapshot));
  return true;
}

export class DirectionNetwork {
  private readonly doc: Y.Doc;
  private readonly maps: DirectionMaps;
  /** Whether this participant directs, and so may change the set up. */
  readonly canDirect: boolean;

  constructor(doc: Y.Doc, canDirect: boolean) {
    this.doc = doc;
    this.maps = mapsOf(doc);
    this.canDirect = canDirect;
  }

  snapshot(): DirectionSnapshot {
    return readMaps(this.maps);
  }

  /**
   * Calls `listener` now, then after every change, whoever made it. Changes made in one transaction are
   * reported once. Returns the function that stops listening.
   */
  subscribe(listener: (snapshot: DirectionSnapshot) => void): () => void {
    const types = new Set<unknown>(Object.values(this.maps));
    const onTransaction = (transaction: Y.Transaction) => {
      for (const type of transaction.changed.keys()) {
        if (types.has(type)) { listener(this.snapshot()); return; }
      }
    };
    this.doc.on('afterTransaction', onTransaction);
    listener(this.snapshot());
    return () => this.doc.off('afterTransaction', onTransaction);
  }

  /** Shows `camera` on each of `screens`, or black when `camera` is null. */
  route(screens: readonly number[], camera: CameraId | null): void {
    this.change('route the screens', (snapshot) => routeScreens(snapshot, screens, camera));
  }

  moveCamera(id: CameraId, pose: CameraPose): void {
    this.change('move a camera', (snapshot) => moveCamera(snapshot, id, pose));
  }

  updateCamera(definition: CameraDefinition): void {
    this.change('change a camera', (snapshot) => updateCamera(snapshot, definition));
  }

  addCamera(position: Position3): CameraDefinition {
    let added!: CameraDefinition;
    this.change('add a camera', (snapshot) => {
      const result = addCamera(snapshot, position);
      added = result.camera;
      return result.snapshot;
    });
    return added;
  }

  removeCamera(id: CameraId): void {
    this.change('remove a camera', (snapshot) => removeCamera(snapshot, id));
  }

  /**
   * Publishes the director's cameras as they stand in the director's own registry: added, moved, removed.
   * A screen showing a camera that is gone turns black.
   */
  setCameras(cameras: readonly CameraDefinition[]): void {
    this.change('change the cameras', (snapshot) => {
      const read = cameras.map(readCamera);
      if (!read.length || read.some((camera) => camera === null)) throw new Error('Caméras invalides.');
      const valid = (read as CameraDefinition[]).sort((a, b) => a.id - b.id);
      return { cameras: valid, screens: snapshot.screens, routing: readRouting(snapshot.routing, snapshot.screens, valid) };
    });
  }

  /** Publishes the routing the director has just put on air, screen by screen. */
  setRouting(routing: Readonly<Record<number, CameraId | null>>): void {
    this.change('route the screens', (snapshot) => {
      const next = { ...snapshot.routing };
      for (const screen of snapshot.screens) if (screen.id in routing) next[screen.id] = routing[screen.id] ?? null;
      return { ...snapshot, routing: readRouting(next, snapshot.screens, snapshot.cameras) };
    });
  }

  private change(action: string, apply: (snapshot: DirectionSnapshot) => DirectionSnapshot): void {
    if (!this.canDirect) throw new Error(`Only the director may ${action}.`);
    const next = apply(this.snapshot());
    this.doc.transact(() => writeMaps(this.maps, next));
  }
}
