import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Scene } from '@babylonjs/core/scene';
import type { GeneralViewLease, GeneralViewPort } from '../../../application/ports/projection';
import type { TravelPose } from '../../../domain/cameras/travelPath';
import { degreesToRadians } from '../../../domain/cameras/cameraEditing';
import { isProjectable } from '../../../domain/rendering/cameraFeed';
import { validateProjectionCounters } from '../../../domain/rendering/projectionBudget';
import type { ProjectionProfile } from '../../../domain/rendering/projectionBudget';
import { cadence } from '../../../domain/rendering/projectionMeasures';
import { concertLayer } from '../cameras/createCaptureCameras';
import { createCameraFeed } from './createCameraFeed';
import '@babylonjs/core/Engines/Extensions/engine.readTexture';

/** One CPU copy of the general image, bottom-up RGBA rows as read from the GPU. Valid during the callback only. */
export interface GeneralFrame { readonly data: Uint8Array; readonly width: number; readonly height: number; readonly sequence: number }
export interface PresentationStats {
  readonly readers: number; readonly framesCopied: number; readonly lastCopyMs: number; readonly maxCopyMs: number;
  /** Copies per second over the last two seconds, null before two copies. */
  readonly copiesPerSecond: number | null;
}
/** General render targets created and released since start (T24 leak check: `live` returns to 0). */
export interface GeneralAllocations { readonly created: number; readonly released: number; readonly live: number; readonly profile: ProjectionProfile | null }

export interface GeneralView extends GeneralViewPort<BaseTexture> {
  readonly camera: FreeCamera;
  /** Current shared image, or null while no consumer holds a lease. */
  texture(): BaseTexture | null;
  /** Notified when the shared image appears, is replaced or is released. */
  subscribe(listener: (texture: BaseTexture | null) => void): () => void;
  /**
   * Presentation bridge for another window: a single GPU→CPU copy per presented frame, shared by every
   * reader and throttled to the highest requested rate. No second scene pass, no régie canvas capture.
   */
  readFrames(listener: (frame: GeneralFrame) => void, framesPerSecond: number): () => void;
  presentationStats(): PresentationStats;
  allocations(): GeneralAllocations;
  dispose(): void;
}

/**
 * Owner of the general projection camera and its single RTT. The camera is outside the C1…C9 registry,
 * has no rig, label or helper, and its pass is terminal: it films the concert and the three video
 * surfaces after every capture/effect target of the frame, and nothing reads it back into a screen.
 */
export function createGeneralView(scene: Scene, initial: TravelPose, createFeed = createCameraFeed): GeneralView {
  const camera = new FreeCamera('projection-camera', Vector3.Zero(), scene, false);
  camera.inputs.clear();
  camera.fovMode = Camera.FOVMODE_VERTICAL_FIXED;
  camera.layerMask = concertLayer;
  camera.rotationQuaternion = Quaternion.Identity();
  let feed: ReturnType<typeof createCameraFeed> | null = null;
  let profile: ProjectionProfile | null = null;
  let disposed = false;
  const leases = new Set<string>();
  const listeners = new Set<(texture: BaseTexture | null) => void>();
  const notify = () => { for (const listener of [...listeners]) listener(feed?.texture ?? null); };
  const readers = new Map<(frame: GeneralFrame) => void, number>();
  let buffer: Uint8Array | null = null, lastCopy = -Infinity, sequence = 0, framesCopied = 0, lastCopyMs = 0, maxCopyMs = 0, copying = false;
  let created = 0, freed = 0;
  const copyTimes: number[] = [];
  const now = () => (globalThis.performance ?? Date).now();
  /** Creates the single general pass; throws without leaving a half-built target. */
  const allocate = (requested: ProjectionProfile) => {
    const next = createFeed(scene, camera, { width: requested.width, height: requested.height }, isProjectable);
    created++;
    feed = next; profile = requested;
    void next.ready.catch(() => undefined);
    notify();
    return next;
  };
  const free = () => {
    const current = feed;
    if (!current) return;
    feed = null; profile = null;
    current.dispose();
    freed++;
    notify();
  };
  const settle = (target: ReturnType<typeof createCameraFeed>, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
    const aborted = () => reject(new Error('Changement de profil annulé.'));
    if (signal.aborted) { aborted(); return; }
    signal.addEventListener('abort', aborted, { once: true });
    target.ready.then(() => { signal.removeEventListener('abort', aborted); resolve(); }, (error: unknown) => {
      signal.removeEventListener('abort', aborted);
      reject(error instanceof Error ? error : new Error('Vue générale indisponible.'));
    });
  });
  const copy = () => {
    const texture = feed?.texture;
    if (!texture || copying || !readers.size || !texture.isReadyForRendering()) return;
    const interval = 1000 / Math.max(...readers.values()), start = now();
    // Small tolerance so a 60 Hz loop reliably yields 30 copies per second.
    if (start - lastCopy < interval - 4) return;
    const { width, height } = texture.getSize();
    if (buffer?.length !== width * height * 4) buffer = new Uint8Array(width * height * 4);
    const pending = texture.readPixels(0, 0, buffer, true);
    if (!pending) return;
    copying = true; lastCopy = start;
    lastCopyMs = now() - start; maxCopyMs = Math.max(maxCopyMs, lastCopyMs);
    const target = buffer;
    void pending.then(() => {
      copying = false;
      if (feed?.texture !== texture) return;
      framesCopied++;
      copyTimes.push(now());
      if (copyTimes.length > 120) copyTimes.splice(0, copyTimes.length - 120);
      const frame = Object.freeze({ data: target, width, height, sequence: ++sequence });
      for (const listener of [...readers.keys()]) listener(frame);
    }, () => { copying = false; });
  };
  let copier: ReturnType<typeof scene.onAfterRenderObservable.add> = null;
  const updateCopier = () => {
    if (readers.size && !copier) copier = scene.onAfterRenderObservable.add(copy);
    if (!readers.size && copier) { scene.onAfterRenderObservable.remove(copier); copier = null; buffer = null; }
  };

  const setPose = (pose: TravelPose) => {
    if (disposed) throw new Error('Vue générale arrêtée.');
    if (![...pose.position, ...pose.rotation, pose.fovDegrees, pose.near, pose.far].every(Number.isFinite)) throw new Error('Pose de projection non finie.');
    camera.position.set(...pose.position);
    camera.rotationQuaternion!.copyFromFloats(...pose.rotation);
    camera.fov = degreesToRadians(pose.fovDegrees); camera.minZ = pose.near; camera.maxZ = pose.far;
    camera.computeWorldMatrix();
  };
  setPose(initial);

  // Terminal ordering: captures may re-register later (setRenderingEnabled), so move the general
  // target last right before BabylonJS renders `customRenderTargets` in array order.
  const order = scene.onBeforeRenderTargetsRenderObservable.add(() => {
    if (!feed) return;
    const targets = scene.customRenderTargets, index = targets.indexOf(feed.texture);
    if (index !== -1 && index !== targets.length - 1) { targets.splice(index, 1); targets.push(feed.texture); }
  });

  const release = (owner: string) => {
    if (!leases.delete(owner) || leases.size) return;
    free();
  };

  const view: GeneralView = {
    camera,
    texture: () => feed?.texture ?? null,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setPose,
    retain(owner: string, requested: ProjectionProfile, signal: AbortSignal): GeneralViewLease<BaseTexture> {
      if (disposed) throw new Error('Vue générale arrêtée.');
      if (!owner || leases.has(owner)) throw new Error('Consommateur de projection invalide ou dupliqué.');
      if (profile && (profile.width !== requested.width || profile.height !== requested.height)) throw new Error('Un seul profil de projection à la fois.');
      const current = feed ?? allocate(requested);
      leases.add(owner);
      let released = false;
      const dispose = () => { if (released) return; released = true; signal.removeEventListener('abort', dispose); release(owner); };
      signal.addEventListener('abort', dispose, { once: true });
      const ready = new Promise<void>((resolve, reject) => {
        const aborted = () => reject(new Error('Préparation de la vue générale annulée.'));
        if (signal.aborted) { aborted(); dispose(); return; }
        signal.addEventListener('abort', aborted, { once: true });
        current.ready.then(() => { signal.removeEventListener('abort', aborted); if (released) aborted(); else resolve(); },
          (error: unknown) => { signal.removeEventListener('abort', aborted); reject(error instanceof Error ? error : new Error('Vue générale indisponible.')); });
      });
      void ready.catch(() => undefined);
      // The texture follows a profile rebuild (T24).
      return { owner, ready, get texture() { return released ? null : feed?.texture ?? null; }, dispose };
    },
    async reconfigure(requested, signal) {
      if (disposed) throw new Error('Vue générale arrêtée.');
      const previous = profile;
      // Nothing holds the image: the next lease will use the requested profile.
      if (!feed || !previous) return { ok: true };
      if (previous.width === requested.width && previous.height === requested.height) { profile = requested; return { ok: true }; }
      // Break before make: one general pass at most, so the capture budget is never exceeded.
      free();
      let reason: string;
      try {
        const attempt = allocate(requested);
        await settle(attempt, signal);
        if (feed === attempt) return { ok: true };
        reason = 'Vue générale remplacée pendant le changement de profil.';
      } catch (error) {
        reason = error instanceof Error ? error.message : 'Nouveau profil indisponible.';
      }
      if (disposed) return { ok: false, reason, restored: false };
      free();
      if (!leases.size) return { ok: false, reason, restored: false };
      try {
        const restoring = allocate(previous);
        await restoring.ready;
        return { ok: false, reason, restored: feed === restoring };
      } catch {
        free();
        return { ok: false, reason, restored: false };
      }
    },
    nextImage(signal) {
      if (disposed) return Promise.reject(new Error('Vue générale arrêtée.'));
      return new Promise<void>((resolve, reject) => {
        if (signal.aborted) { reject(new Error('Attente de l’image générale annulée.')); return; }
        // Two complete frames rendering the general target: the first one may have started before the event.
        let frames = 0;
        const observer = scene.onAfterRenderObservable.add(() => {
          const texture = feed?.texture;
          if (!texture || !scene.customRenderTargets.includes(texture) || !texture.isReadyForRendering()) return;
          if (++frames < 2) return;
          cleanup(); resolve();
        });
        const aborted = () => { cleanup(); reject(new Error('Attente de l’image générale annulée.')); };
        const cleanup = () => { scene.onAfterRenderObservable.remove(observer); signal.removeEventListener('abort', aborted); };
        signal.addEventListener('abort', aborted, { once: true });
      });
    },
    allocations: () => Object.freeze({ created, released: freed, live: created - freed, profile }),
    readFrames(listener, framesPerSecond) {
      if (disposed) throw new Error('Vue générale arrêtée.');
      if (!Number.isFinite(framesPerSecond) || framesPerSecond <= 0 || framesPerSecond > 60) throw new Error('Cadence de présentation invalide.');
      readers.set(listener, framesPerSecond);
      updateCopier();
      return () => { readers.delete(listener); updateCopier(); };
    },
    presentationStats: () => Object.freeze({ readers: readers.size, framesCopied, lastCopyMs, maxCopyMs, copiesPerSecond: cadence(copyTimes, 2000, now()) }),
    counters() {
      const counters = { scenePasses: feed && scene.customRenderTargets.includes(feed.texture) ? 1 : 0, copies: readers.size && feed ? 1 : 0, presentationDraws: feed ? readers.size : 0, captures: 0, encoders: 0, tracks: 0 };
      validateProjectionCounters(counters);
      return counters;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.onBeforeRenderTargetsRenderObservable.remove(order);
      readers.clear(); updateCopier();
      scene.onDisposeObservable.remove(stopped);
      leases.clear();
      free();
      listeners.clear();
      camera.dispose();
    },
  };
  const stopped = scene.onDisposeObservable.add(() => view.dispose());
  return view;
}
