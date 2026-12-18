import type { TravelPose } from '../../domain/cameras/travelPath';
import type { DisplayCapabilities, ReceiverCapabilities } from '../../domain/projection/projectionCapabilities';
import type { ProjectionDestinationKind } from '../../domain/projection/projectionSession';
import type { ProjectionCounters, ProjectionProfile } from '../../domain/rendering/projectionBudget';

/**
 * Contracts of the projection phase (T19). Implemented at T20…T24; no DOM or BabylonJS type here.
 * The general view is outside the C1…C9 registry and is never accepted by routing, effects or the T16 monitor.
 */

/** One clean general image owned by the renderer; every lease shares the same scene pass. */
export interface GeneralViewLease<T> {
  readonly owner: string;
  /** Resolves after the first valid image; rejects and releases on abort or failure. */
  readonly ready: Promise<void>;
  /** Current shared image; it changes when the profile is rebuilt (T24). */
  readonly texture: T | null;
  dispose(): void;
}
export interface GeneralViewPort<T> {
  retain(owner: string, profile: ProjectionProfile, signal: AbortSignal): GeneralViewLease<T>;
  /** Applies a validated pose; never moves the observer nor C1…C9. */
  setPose(pose: TravelPose): void;
  counters(): ProjectionCounters;
  /**
   * Rebuilds the single general pass at another profile, existing leases following it (T24). Never two
   * passes at once. On failure or abort the previous profile is rebuilt before resolving; `restored`
   * tells whether it produced a valid image again.
   */
  reconfigure(profile: ProjectionProfile, signal: AbortSignal): Promise<ReconfigureResult>;
  /** Resolves once a valid general image has been rendered again (after a GPU loss or a hidden tab). */
  nextImage(signal: AbortSignal): Promise<void>;
}
export type ReconfigureResult = { readonly ok: true } | { readonly ok: false; readonly reason: string; readonly restored: boolean };

export type DestinationEvent =
  | { readonly type: 'awaiting-pairing' }
  | { readonly type: 'paired' }
  | { readonly type: 'interrupted'; readonly reason: string }
  | { readonly type: 'resumed' }
  | { readonly type: 'fullscreen-exited' }
  | { readonly type: 'closed'; readonly reason: string };

/** Owned by its adapter: window and listeners, or tracks, peer connection and signalling. */
export interface DestinationHandle {
  readonly kind: ProjectionDestinationKind;
  /** Resolves once the destination has presented its first image of the general view. */
  firstFrame(signal: AbortSignal): Promise<void>;
  subscribe(listener: (event: DestinationEvent) => void): () => void;
  /** Idempotent; also stops tracks and invalidates pending pairing. */
  close(): void;
  /**
   * The general image is paused (GPU loss, hidden régie tab, profile change): the destination shows an
   * explicit interruption instead of a frozen image claimed live. `resume` follows a valid new image.
   */
  pause?(reason: string): void;
  resume?(): void;
}
export interface DestinationRequest<T> {
  readonly source: GeneralViewLease<T>;
  readonly profile: ProjectionProfile;
  /** Opaque screen id chosen from DisplayPort.screens, for the external-screen mode. */
  readonly screen?: string;
}
export interface DestinationPort<T> {
  readonly kind: ProjectionDestinationKind;
  /** Must be called from the user gesture when the browser requires activation. */
  open(request: DestinationRequest<T>, signal: AbortSignal): Promise<DestinationHandle>;
}

export interface ExternalScreen { readonly id: string; readonly label: string; readonly primary: boolean }
/** Browser adapter of Window Management; reports what it really knows. */
export interface DisplayPort {
  capabilities(signal: AbortSignal): Promise<DisplayCapabilities>;
  requestPermission(signal: AbortSignal): Promise<DisplayCapabilities>;
  screens(signal: AbortSignal): Promise<readonly ExternalScreen[]>;
}
export interface ReceiverPort {
  capabilities(signal: AbortSignal): Promise<ReceiverCapabilities>;
}

/** Monotonic time and bounded delays, injectable for tests. */
export interface ProjectionClock {
  now(): number;
  delay(ms: number, signal: AbortSignal): Promise<void>;
}
