import * as Y from 'yjs';
import type { CameraDefinition, CameraId, CameraPose, Position3 } from './regie/src/domain/cameras/cameraDefinition.ts';
import {
  addCamera, defaultDirection, moveCamera, readCamera, readDirection, readRouting, readScreen,
  removeCamera, routeScreens, updateCamera,
} from './domain/directionState.ts';
import type { DirectionSnapshot } from './domain/directionState.ts';
import type { TransitionPlan } from './regie/src/domain/direction/transitionPlan.ts';
import type { FeedQuality } from './regie/src/domain/rendering/feedQuality.ts';
import { validateStageAsset } from './regie/packages/stage-kit/src/stageAsset.ts';
import type { StageAsset } from './regie/packages/stage-kit/src/stageAsset.ts';
import { prepareConcertSource } from './regie/src/domain/concert/concertSource.ts';
import { MAX_ASSET_BYTES } from './regie/packages/stage-kit/src/domain/decors/textureDefinition.ts';

/**
 * A passage put on air by the director: the plan of the VirtualCam director, as it captured it (sources,
 * effect, sequence, travel path), so that everyone plays the same passage on their own screens.
 * `running` while it plays, then `done` (the routing is the plan's) or `cancelled` (the routing is unchanged).
 */
export interface Passage {
  readonly id: string;
  readonly plan: TransitionPlan;
  readonly state: 'running' | 'done' | 'cancelled';
}

/** Longest passage accepted from the document: the director's own limits stay far below. */
const MAX_PASSAGE_MS = 120_000;

function readPassage(value: unknown): Passage | null {
  if (typeof value !== 'string') return null;
  try {
    const passage = JSON.parse(value) as Passage;
    const plan = passage?.plan;
    if (typeof passage.id !== 'string' || !['running', 'done', 'cancelled'].includes(passage.state)) return null;
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.steps) || typeof plan.after !== 'object' || typeof plan.settings?.mode !== 'string') return null;
    if (!Number.isFinite(plan.totalMs) || plan.totalMs < 0 || plan.totalMs > MAX_PASSAGE_MS) return null;
    return passage;
  } catch { return null; }
}

/**
 * The direction set up, shared by everyone in the session through the Yjs document, next to the instruments.
 *
 * Four top level maps, so that two participants never race to create a nested one:
 * - `direction`: `seeded` once the director has changed anything. Until then everyone shows the default set up,
 *   computed locally, so nothing has to be written for the screens to work.
 * - `direction.cameras` and `direction.screens`: one entry per id, a plain JSON definition.
 * - `direction.routing`: screen id to camera id, or null for black.
 * - `direction` also holds the decor of the stage (`decor`), the text of a `wam-stage` document.
 *
 * Only the director may change it. Like every rule of a peer to peer session, this is enforced by each client,
 * not by a server; what is read from the document is validated, so a bad entry is ignored rather than shown.
 */
const STATE = 'direction';
const CAMERAS = 'direction.cameras';
const SCREENS = 'direction.screens';
const ROUTING = 'direction.routing';
/** Live keys of the `direction` map, never saved with the session. */
const PASSAGE = 'passage';
const QUALITY = 'quality';
/** The set of the concert, as the director's decor workshop exports it (a `wam-stage` document), saved with the session. */
const DECOR = 'decor';

/** The decor written in the document, or null when there is none or it cannot be used: peers are not trusted. */
export function readDecor(value: unknown): StageAsset | null {
  if (typeof value !== 'string' || value.length > MAX_ASSET_BYTES) return null;
  try { return prepareConcertSource(validateStageAsset(JSON.parse(value))); } catch { return null; }
}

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
  // A seeded document stripped of every screen is not something the director can do: fall back. Having no
  // camera is: a session starts without any, and the director may remove them all
  if (!screens.length) return defaultDirection();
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

/** The set up saved with a session: the cameras, screens and routing, and the decor, as its document text. */
export type SavedDirection = DirectionSnapshot & { decor?: string };

/** The set up to save with the session, or null while nobody has directed. */
export function savedDirection(doc: Y.Doc): SavedDirection | null {
  const maps = mapsOf(doc);
  if (!isSeeded(maps)) return null;
  const decor = maps.state.get(DECOR);
  return { ...readMaps(maps), ...(readDecor(decor) ? { decor: decor as string } : {}) };
}

/**
 * Puts back the set up saved with the session. Done by the first participant while the session loads, whatever
 * their role, as the instruments and the tempo are: it restores, it does not direct.
 * Returns whether something was restored.
 */
export function restoreDirection(doc: Y.Doc, saved: unknown): boolean {
  const snapshot = readDirection(saved);
  if (!snapshot) return false;
  const decor = (saved as { decor?: unknown }).decor;
  doc.transact(() => {
    const maps = mapsOf(doc);
    writeMaps(maps, snapshot);
    if (readDecor(decor)) maps.state.set(DECOR, decor);
  });
  return true;
}

function withRouting(snapshot: DirectionSnapshot, routing: Readonly<Record<number, CameraId | null>>): DirectionSnapshot {
  const next = { ...snapshot.routing };
  for (const screen of snapshot.screens) if (screen.id in routing) next[screen.id] = routing[screen.id] ?? null;
  return { ...snapshot, routing: readRouting(next, snapshot.screens, snapshot.cameras) };
}

export class DirectionNetwork {
  private readonly doc: Y.Doc;
  private readonly maps: DirectionMaps;
  /** Whether this participant directs, and so may change the set up. */
  readonly canDirect: boolean;
  /** The decor last read, kept while its text does not change: reading it means validating a whole document. */
  private decorText: unknown = undefined;
  private decorRead: StageAsset | null = null;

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
      if (read.some((camera) => camera === null)) throw new Error('Caméras invalides.');
      const valid = (read as CameraDefinition[]).sort((a, b) => a.id - b.id);
      return { cameras: valid, screens: snapshot.screens, routing: readRouting(snapshot.routing, snapshot.screens, valid) };
    });
  }

  /** Publishes the routing the director has just put on air, screen by screen. */
  setRouting(routing: Readonly<Record<number, CameraId | null>>): void {
    this.change('route the screens', (snapshot) => withRouting(snapshot, routing));
  }

  /** The passage on air, or the last one played; null when there was none or it cannot be read. */
  passage(): Passage | null {
    return readPassage(this.maps.state.get(PASSAGE));
  }

  /** Starts a passage for everyone: each participant plays `plan` on their own screens. */
  startPassage(id: string, plan: TransitionPlan): void {
    if (!this.canDirect) throw new Error('Only the director may start a passage.');
    this.maps.state.set(PASSAGE, JSON.stringify({ id, plan, state: 'running' } satisfies Passage));
  }

  /**
   * Ends the passage `id`: `done` puts its routing on air in the same change, so that nobody sees the routing
   * before the end of the passage; `cancelled` leaves the routing as it was.
   */
  endPassage(id: string, state: 'done' | 'cancelled'): void {
    if (!this.canDirect) throw new Error('Only the director may end a passage.');
    const passage = this.passage();
    if (!passage || passage.id !== id || passage.state !== 'running') return;
    this.doc.transact(() => {
      if (state === 'done') writeMaps(this.maps, withRouting(this.snapshot(), passage.plan.after));
      this.maps.state.set(PASSAGE, JSON.stringify({ ...passage, state } satisfies Passage));
    });
  }

  /** The set of the concert, the same for everyone; null while the director has chosen none. */
  decor(): StageAsset | null {
    const text = this.maps.state.get(DECOR);
    if (text !== this.decorText) { this.decorText = text; this.decorRead = readDecor(text); }
    return this.decorRead;
  }

  /** The text of the decor, to tell one decor from another without comparing documents. */
  decorKey(): string {
    const text = this.maps.state.get(DECOR);
    return typeof text === 'string' && this.decor() ? text : '';
  }

  /** Puts `decor` on the stage for everyone, or takes the decor away (null). Saved with the session. */
  setDecor(decor: StageAsset | null): void {
    if (!this.canDirect) throw new Error('Only the director may change the decor.');
    const text = decor ? JSON.stringify(validateStageAsset(decor)) : null;
    if (text && text.length > MAX_ASSET_BYTES) throw new Error('Décor trop volumineux.');
    this.doc.transact(() => {
      // The decor is part of the set up: it makes the set up one to save, as any change of the director does
      writeMaps(this.maps, this.snapshot());
      if (text) this.maps.state.set(DECOR, text); else this.maps.state.delete(DECOR);
    });
  }

  /** Quality of the screens' images, the same for everyone (« Qualité vidéo » of the director). */
  quality(): FeedQuality {
    return this.maps.state.get(QUALITY) === 'reduced' ? 'reduced' : 'standard';
  }

  setQuality(quality: FeedQuality): void {
    if (!this.canDirect) throw new Error('Only the director may change the video quality.');
    if (this.quality() !== quality) this.maps.state.set(QUALITY, quality);
  }

  private change(action: string, apply: (snapshot: DirectionSnapshot) => DirectionSnapshot): void {
    if (!this.canDirect) throw new Error(`Only the director may ${action}.`);
    const next = apply(this.snapshot());
    this.doc.transact(() => writeMaps(this.maps, next));
  }
}
