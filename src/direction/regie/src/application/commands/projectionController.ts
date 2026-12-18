import type { TravelObstacle } from '../../domain/cameras/travelCollision';
import { checkFramingPath, generalFraming, projectionLimits, projectionPose, shortestAzimuthDelta, validateFraming } from '../../domain/projection/projectionFraming';
import type { FramingCheck, ProjectionFraming, ProjectionLimits } from '../../domain/projection/projectionFraming';
import {
  assertDestinationKind, initialProjectionSession, isProjectionPending, isPublic, projectionStep, projectionTimeouts, projectionWitness, validateProjectionTimeouts,
} from '../../domain/projection/projectionSession';
import type { ProjectionDestinationKind, ProjectionEvent, ProjectionSession, ProjectionTimeouts, ProjectionWitness } from '../../domain/projection/projectionSession';
import { projectionProfiles } from '../../domain/rendering/projectionBudget';
import type { ProjectionProfile } from '../../domain/rendering/projectionBudget';
import {
  healthySource, isSourcePaused, pauseSource, planProfileChange, profileLabel, recoveryNotices, resumeSource, sourceNotices, sourceReason,
} from '../../domain/projection/projectionRecovery';
import type { SourceHealth, SourcePause } from '../../domain/projection/projectionRecovery';
import { initialMeasures, measure } from '../../domain/rendering/projectionMeasures';
import type { ProjectionMeasures } from '../../domain/rendering/projectionMeasures';
import type { DestinationEvent, DestinationHandle, DestinationPort, GeneralViewLease, GeneralViewPort, ProjectionClock, ReconfigureResult } from '../ports/projection';
import { cameraProjectionPose, framingRefusal, generalSource, isProjectableCamera, sameSource } from '../../domain/projection/projectionSource';
import type { CameraDefinition, CameraId } from '../../domain/cameras/cameraDefinition';
import type { TravelPose } from '../../domain/cameras/travelPath';
import type { ProjectionSource } from '../../domain/projection/projectionSource';
import { abortable } from './abortable';
import { createMotion, isMoving, nudgeGoal, startPath, stepMotion, stopMotion } from '../../domain/projection/projectionMotion';
import type { FramingDelta, ProjectionMotion } from '../../domain/projection/projectionMotion';

export interface ProjectionControllerOptions<T> {
  readonly view: GeneralViewPort<T>;
  readonly destinations: readonly DestinationPort<T>[];
  readonly clock: ProjectionClock;
  readonly obstacles: readonly TravelObstacle[];
  readonly limits?: ProjectionLimits;
  readonly timeouts?: ProjectionTimeouts;
  readonly profile?: ProjectionProfile;
  readonly general?: ProjectionFraming;
  /** Capture cameras, to project what one of them sees (C1 excepted); without it only the general view is shown. */
  readonly cameras?: { camera(id: CameraId): CameraDefinition | null };
}
export interface ProjectionSnapshot {
  readonly session: ProjectionSession;
  readonly witness: ProjectionWitness;
  readonly framing: ProjectionFraming;
  /** Vertical FOV the general camera is heading to (ZOOM slider); the framing follows it smoothly. */
  readonly goalFovDegrees?: number;
  /** Azimuth and elevation the general camera is heading to (ORBITE and HAUTEUR sliders of the projection circle). */
  readonly goalAzimuthDegrees?: number;
  readonly goalElevationDegrees?: number;
  /** True once the dedicated preview holds a valid first general image. */
  readonly previewReady: boolean;
  /** Last framing refusal or destination notice, in French; null when none. */
  readonly notice: string | null;
  readonly moving: boolean;
  readonly slow: boolean;
  /** A pointer gesture on the dedicated preview is in progress. */
  readonly gesture: boolean;
  /** Projection profile of the general image, independent of the concert screens' quality. */
  readonly profile: ProjectionProfile;
  /** The general image itself is paused (GPU loss, hidden tab, profile change). */
  readonly sourcePaused: boolean;
  readonly profileChanging: boolean;
  /** Projected image: the framed general view, or one concert screen full frame. */
  readonly source: ProjectionSource;
}
export type ProjectionResult = { readonly ok: true } | { readonly ok: false; readonly reason: string };

class ProjectionTimeoutError extends Error {
  constructor(message: string) { super(message); this.name = 'ProjectionTimeoutError'; }
}
interface ActiveDestination<T> { readonly handle: DestinationHandle; readonly lease: GeneralViewLease<T>; readonly unsubscribe: () => void }
interface PendingRequest { readonly revision: number; readonly abort: AbortController; handle: DestinationHandle | null; paired: boolean; onPaired: (() => void) | null; onClosed: ((reason: string) => void) | null }

const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Erreur de projection.';

/**
 * Owns the projection session and requests. It has no access to the routes of screens 1…3 nor to the
 * FeedRouter, nor to C1…C9: framing, source and projection commands are distinct and never change the live concert.
 */
export class ProjectionController<T> {
  private session: ProjectionSession = initialProjectionSession;
  private motion: ProjectionMotion;
  private slow = false;
  private gestureStart: ProjectionFraming | null = null;
  private lastTick: number | null = null;
  private signature = '';
  private readonly general: ProjectionFraming;
  private readonly limits: ProjectionLimits;
  private readonly timeouts: ProjectionTimeouts;
  private profile: ProjectionProfile;
  private health: SourceHealth = healthySource;
  /** Interruption reported by the active destination itself (network, screen removed). */
  private destinationIssue: string | null = null;
  private changing: AbortController | null = null;
  private recovery: AbortController | null = null;
  private measures: ProjectionMeasures = initialMeasures;
  private notice: string | null = null;
  private preview: GeneralViewLease<T> | null = null;
  private previewReady = false;
  private active: ActiveDestination<T> | null = null;
  private pending: PendingRequest | null = null;
  private source: ProjectionSource = generalSource;
  private readonly listeners = new Set<() => void>();
  private disposed = false;

  constructor(private readonly options: ProjectionControllerOptions<T>) {
    this.limits = options.limits ?? projectionLimits;
    this.timeouts = options.timeouts ?? projectionTimeouts;
    validateProjectionTimeouts(this.timeouts);
    this.profile = options.profile ?? projectionProfiles.standard;
    this.general = validateFraming(options.general ?? generalFraming(undefined, this.limits), this.limits);
    const start = checkFramingPath(this.general, this.general, options.obstacles, this.limits);
    if (!start.ok) throw new Error(`Vue générale invalide : ${start.reason}`);
    this.motion = createMotion(this.general, this.limits);
    options.view.setPose(projectionPose(this.current, this.limits));
  }

  private get current(): ProjectionFraming { return this.motion.current; }

  snapshot(): ProjectionSnapshot {
    return Object.freeze({ session: this.session, witness: projectionWitness(this.session), framing: this.current, goalFovDegrees: this.motion.goal.fovDegrees, goalAzimuthDegrees: this.motion.goal.azimuthDegrees, goalElevationDegrees: this.motion.goal.elevationDegrees, previewReady: this.previewReady, notice: this.notice,
      moving: isMoving(this.motion), slow: this.slow, gesture: this.gestureStart !== null, profile: this.profile, sourcePaused: isSourcePaused(this.health), profileChanging: this.changing !== null, source: this.source });
  }

  /** Durations and counts of the projection cycle, for the T25 acceptance. */
  measurements(): ProjectionMeasures { return this.measures; }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /* ---------- Framing commands: only the general camera moves. ---------- */

  /** Instant validated move (tests and adapters); a blocked move stops at the last safe framing with an explanation. */
  frame(candidate: ProjectionFraming): FramingCheck {
    this.assertUsable();
    const refused = this.refuseFraming();
    if (refused) return { ok: false, safe: this.current, progress: 0, reason: refused };
    const target = validateFraming(candidate, this.limits);
    const check = checkFramingPath(this.current, target, this.options.obstacles, this.limits);
    this.apply(check.ok ? target : check.safe, check.ok ? null : check.reason);
    return check;
  }

  /** Relative, bounded change of the goal; the camera follows with damped, speed-limited motion. */
  nudge(delta: FramingDelta): void {
    this.assertUsable();
    if (this.refuseFraming()) return;
    this.motion = nudgeGoal(this.motion, delta, this.limits);
    this.notice = null;
    this.emit();
  }

  /** ZOOM slider: absolute, bounded FOV goal; the camera follows at its zoom speed. */
  zoomTo(fovDegrees: number): void {
    if (!Number.isFinite(fovDegrees)) throw new Error('Commande de cadrage non finie.');
    this.assertUsable();
    if (this.refuseFraming()) return;
    const base = this.motion.path ? this.motion.current : this.motion.goal;
    if (Math.abs(base.fovDegrees - fovDegrees) < 1e-6) return;
    this.nudge({ fov: fovDegrees - base.fovDegrees });
  }

  /** ORBITE slider: absolute azimuth goal, reached the shortest way round. */
  orbitTo(azimuthDegrees: number): void {
    if (!Number.isFinite(azimuthDegrees)) throw new Error('Commande de cadrage non finie.');
    this.assertUsable();
    if (this.refuseFraming()) return;
    const base = this.motion.path ? this.motion.current : this.motion.goal, delta = shortestAzimuthDelta(base.azimuthDegrees, azimuthDegrees);
    if (Math.abs(delta) < 1e-6) return;
    this.nudge({ azimuth: delta });
  }

  /** HAUTEUR slider: absolute, bounded elevation goal. */
  elevateTo(elevationDegrees: number): void {
    if (!Number.isFinite(elevationDegrees)) throw new Error('Commande de cadrage non finie.');
    this.assertUsable();
    if (this.refuseFraming()) return;
    const base = this.motion.path ? this.motion.current : this.motion.goal;
    if (Math.abs(base.elevationDegrees - elevationDegrees) < 1e-6) return;
    this.nudge({ elevation: elevationDegrees - base.elevationDegrees });
  }

  setSlow(slow: boolean): void {
    this.assertUsable();
    if (this.slow === slow) return;
    this.slow = slow;
    this.emit();
  }

  /** A drag starts on the focused preview: remember its starting framing for Escape. */
  beginGesture(): void {
    this.assertUsable();
    if (this.refuseFraming()) return;
    this.gestureStart = this.current;
    this.emit();
  }

  /** Release: continuous input stops, the planned damping finishes towards the goal. */
  endGesture(): void {
    if (!this.gestureStart) return;
    this.gestureStart = null;
    this.emit();
  }

  /** Escape during a gesture: bounded, validated return to the gesture's initial framing. */
  cancelGesture(): FramingCheck {
    this.assertUsable();
    const start = this.gestureStart;
    this.gestureStart = null;
    if (!start) { this.emit(); return { ok: true }; }
    return this.travelTo(start, 'Retour au cadrage initial du geste refusé');
  }

  /** Focus loss, pointercancel or hidden tab: stop input and inertia immediately at the last safe framing. */
  interrupt(reason: string | null = null): void {
    if (this.disposed) return;
    const changed = isMoving(this.motion) || this.gestureStart !== null;
    this.motion = stopMotion(this.motion);
    this.gestureStart = null;
    this.lastTick = null;
    if (changed && reason) this.notice = reason;
    if (changed) this.emit();
  }

  /**
   * VUE GÉNÉRALE: smooth return along a validated path; a blocked path keeps the framing and explains the refusal.
   * While a camera is projected, it first gives the image back to the general camera, at its last framing.
   */
  returnToGeneral(): FramingCheck {
    this.assertUsable();
    if (this.source.kind !== 'general') { this.setSource(generalSource); return { ok: true }; }
    return this.travelTo(this.general, 'Retour à la vue générale refusé');
  }

  /** Explicit instant reset, allowed only when nothing is shown to the public. */
  resetGeneralInstantly(): void {
    this.assertUsable();
    if (isPublic(this.session) || isProjectionPending(this.session)) throw new Error('Arrêter la projection avant une réinitialisation instantanée.');
    this.apply(this.general, null);
  }

  /** Frame callback with a monotonic time in ms; independent of the frame rate, never catches up hidden time. */
  tick(nowMs: number): void {
    if (this.disposed) return;
    if (!Number.isFinite(nowMs)) throw new Error('Horloge de projection invalide.');
    const previous = this.lastTick;
    this.lastTick = nowMs;
    // A projected camera is followed at every frame: moved, oriented, zoomed or replaying a movement.
    if (this.source.kind === 'camera') this.followCamera();
    if (previous === null || nowMs <= previous || !isMoving(this.motion)) return;
    const step = stepMotion(this.motion, (nowMs - previous) / 1000, { limits: this.limits, obstacles: this.options.obstacles, slow: this.slow });
    this.motion = step.motion;
    if (step.moved && this.source.kind === 'general') this.options.view.setPose(projectionPose(this.current, this.limits));
    if (step.blocked) this.notice = step.blocked;
    if (step.blocked || !isMoving(this.motion)) this.emit();
    else this.emitIfVisibleChange();
  }

  private travelTo(target: ProjectionFraming, refusal: string): FramingCheck {
    const started = startPath(this.motion, target, { limits: this.limits, obstacles: this.options.obstacles, slow: this.slow });
    this.motion = started.motion;
    this.notice = started.refused ? `${refusal} : ${started.refused}` : null;
    this.emit();
    return started.refused ? { ok: false, safe: this.current, progress: 0, reason: started.refused } : { ok: true };
  }

  /* ---------- Projected source: general view or a capture camera, changeable while projecting. ---------- */

  /**
   * Chooses what the projection shows: the general view or what a capture camera sees (C1 excepted). Allowed at
   * any time, including while projecting: the public sees a direct cut, on the same image and destination (no new
   * pass, no new pairing). The routes of screens 1…3 and the selected camera are never changed.
   */
  setSource(source: ProjectionSource): ProjectionResult {
    this.assertUsable();
    if (sameSource(source, this.source)) return { ok: true };
    if (source.kind === 'camera' && (!isProjectableCamera(source.id) || !this.sourcePose(source))) {
      const reason = isProjectableCamera(source.id) ? `C${source.id} indisponible pour la projection.` : 'C1 n’est pas proposée pour la projection.';
      this.notice = reason; this.emit();
      return { ok: false, reason };
    }
    // The general framing stops where it is and is found again when the general view comes back.
    this.motion = stopMotion(this.motion);
    this.gestureStart = null;
    this.source = source;
    // The label names the projected source; the witness « En projection » stays visible.
    this.notice = null;
    this.showSource();
    this.emit();
    return { ok: true };
  }

  private showSource(): void {
    const source = this.source;
    if (source.kind === 'general') { this.cameraPoseKey = null; this.options.view.setPose(projectionPose(this.current, this.limits)); return; }
    const pose = this.sourcePose(source);
    if (pose) this.showCameraPose(pose);
  }

  /** Last pose given for a projected camera: the view is only touched when the camera actually moved. */
  private cameraPoseKey: string | null = null;
  private showCameraPose(pose: TravelPose): void {
    const key = JSON.stringify(pose);
    if (key === this.cameraPoseKey) return;
    this.cameraPoseKey = key;
    this.options.view.setPose(pose);
  }

  /** The projection camera takes the pose and optics of the projected camera. */
  private sourcePose(source: ProjectionSource): TravelPose | null {
    if (source.kind !== 'camera') return null;
    const camera = this.options.cameras?.camera(source.id) ?? null;
    return camera ? cameraProjectionPose(camera) : null;
  }

  /** Follows the projected camera; if it disappeared, the image goes back to the general view. */
  private followCamera(): void {
    const source = this.source;
    const pose = this.sourcePose(source);
    if (pose) { this.showCameraPose(pose); return; }
    this.source = generalSource;
    this.showSource();
    this.notice = `C${source.kind === 'camera' ? source.id : ''} indisponible : retour à la vue générale.`;
    this.emit();
  }

  /** Framing moves only the general camera: refused, with an explanation, while a camera is projected. */
  private refuseFraming(): string | null {
    const reason = framingRefusal(this.source);
    if (reason) { this.notice = reason; this.emit(); }
    return reason;
  }

  /* ---------- Dedicated preview: a consumer of the same general image. ---------- */

  async openPreview(signal?: AbortSignal): Promise<void> {
    this.assertUsable();
    if (this.preview) return;
    const abort = new AbortController();
    const onAbort = () => abort.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const lease = this.options.view.retain('projection-preview', this.profile, abort.signal);
    this.preview = lease;
    this.dispatch({ type: 'open-preview' });
    try {
      await this.within(lease.ready, this.timeouts.firstImageMs, 'Première image générale non prête.', abort.signal);
      if (this.preview === lease) { this.previewReady = true; this.emit(); }
    } catch (error) {
      if (this.preview === lease) this.closePreview();
      throw error;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  closePreview(): void {
    const lease = this.preview;
    this.preview = null;
    this.previewReady = false;
    lease?.dispose();
    if (this.session.preview) this.dispatch({ type: 'close-preview' });
  }

  /* ---------- Projection commands: distinct from DIFFUSER. ---------- */

  async project(destination: ProjectionDestinationKind, screen?: string): Promise<ProjectionResult> {
    this.assertUsable();
    assertDestinationKind(destination);
    const port = this.options.destinations.find((entry) => entry.kind === destination);
    if (!port) return { ok: false, reason: 'Destination de projection indisponible dans ce navigateur.' };
    // Never start a destination on a paused image: it would present a frozen or blank image as live.
    if (isSourcePaused(this.health)) {
      this.notice = `${recoveryNotices.paused} (${sourceReason(this.health)})`; this.emit();
      return { ok: false, reason: this.notice };
    }
    const requestedAt = this.options.clock.now();
    this.dispatch({ type: 'request', destination });
    const revision = this.session.revision;
    const abort = new AbortController();
    const request: PendingRequest = { revision, abort, handle: null, paired: false, onPaired: null, onClosed: null };
    this.pending = request;
    this.notice = null;
    let lease: GeneralViewLease<T> | null = null, handle: DestinationHandle | null = null, unsubscribe: (() => void) | null = null;
    let early: DestinationHandle | null = null;
    try {
      lease = this.options.view.retain(`projection-destination-${revision}`, this.profile, abort.signal);
      // Opened synchronously, within the user's activation (window.open, permissions), before any wait.
      const opening = port.open({ source: lease, profile: this.profile, ...(screen === undefined ? {} : { screen }) }, abort.signal);
      void opening.then((opened) => { early = opened; if (abort.signal.aborted) opened.close(); }, () => undefined);
      await this.within(lease.ready, this.timeouts.firstImageMs, 'Première image générale non prête.', abort.signal);
      // A handle resolving after a failure or cancellation is closed by the `opening` observer above.
      handle = await this.within(opening, this.timeouts.openDestinationMs, 'Ouverture de la destination trop longue.', abort.signal);
      request.handle = handle;
      const opened = handle;
      unsubscribe = handle.subscribe((event) => this.onDestinationEvent(opened, event));
      const closed = new Promise<never>((_, reject) => { request.onClosed = (reason) => reject(new Error(reason)); });
      closed.catch(() => undefined);
      this.dispatch({ type: 'prepared', revision, pairing: destination === 'receiver' });
      if (destination === 'receiver' && !request.paired) {
        const paired = new Promise<void>((resolve) => { request.onPaired = resolve; });
        await this.within(Promise.race([paired, closed]), this.timeouts.pairingMs, 'Aucun récepteur autorisé avant l’expiration.', abort.signal);
      }
      await this.within(Promise.race([handle.firstFrame(abort.signal), closed]), this.timeouts.firstFrameMs, 'La destination n’a présenté aucune image.', abort.signal);
      this.pending = null;
      this.dispatch({ type: 'first-frame', revision });
      this.releaseActive();
      this.active = { handle, lease, unsubscribe };
      this.destinationIssue = null;
      this.measures = measure(this.measures, { type: 'prepared', ms: Math.max(0, this.options.clock.now() - requestedAt) });
      this.emit();
      return { ok: true };
    } catch (error) {
      const opened = early as DestinationHandle | null;
      unsubscribe?.(); handle?.close(); if (opened !== handle) opened?.close(); lease?.dispose();
      abort.abort();
      if (this.pending === request) this.pending = null;
      if (this.session.revision !== revision || !isProjectionPending(this.session)) return { ok: false, reason: 'Projection annulée.' };
      const reason = errorMessage(error);
      this.measures = measure(this.measures, { type: 'preparation-failed' });
      this.dispatch({ type: 'failed', revision, reason });
      // An interrupted destination is not kept by a failed replacement.
      if (this.session.phase === 'error') this.releaseActive();
      return { ok: false, reason };
    }
  }

  /** Idempotent: cancels pending preparation and pairing, closes the destination; the preview may remain. */
  stop(reason?: string): void {
    const pending = this.pending;
    this.pending = null;
    pending?.abort.abort();
    this.releaseActive();
    if ((this.session.phase !== 'inactive' && this.session.phase !== 'local') || this.session.reason !== (reason ?? null)) {
      this.dispatch({ type: 'stop', ...(reason === undefined ? {} : { reason }) });
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.recovery?.abort(); this.recovery = null;
    this.changing?.abort(); this.changing = null;
    this.stop();
    this.closePreview();
    this.disposed = true;
    this.listeners.clear();
  }

  /* ---------- Pauses of the general image itself (T24). ---------- */

  /**
   * GPU context lost, régie tab hidden or profile being rebuilt: the public no longer receives live
   * images, so the destination is told and the witness says « Projection interrompue ». Idempotent.
   */
  pauseSource(cause: SourcePause): void {
    if (this.disposed) return;
    const health = pauseSource(this.health, cause);
    if (health === this.health) return;
    this.health = health;
    this.recovery?.abort(); this.recovery = null;
    this.explainPause();
  }

  /**
   * Lifts one pause. The projection resumes only once the renderer has produced a valid image again;
   * without one within the bounded delay, the destination is stopped with an explicit reason.
   */
  async resumeSource(cause: SourcePause): Promise<void> {
    if (this.disposed) return;
    const health = resumeSource(this.health, cause);
    if (health === this.health) return;
    this.health = health;
    if (isSourcePaused(health)) { this.explainPause(); return; }
    await this.recover();
  }

  private explainPause(): void {
    const reason = sourceReason(this.health);
    if (!reason) return;
    this.active?.handle.pause?.(reason);
    if (this.active && (this.session.phase === 'projecting' || this.session.phase === 'interrupted')) {
      this.notice = null;
      this.dispatch({ type: 'interrupted', revision: this.session.revision, reason });
    } else { this.notice = reason; this.emit(); }
  }

  private async recover(): Promise<void> {
    const abort = new AbortController();
    this.recovery = abort;
    const started = this.options.clock.now();
    const inUse = this.preview !== null || this.active !== null;
    try {
      if (inUse) await this.within(this.options.view.nextImage(abort.signal), this.timeouts.firstImageMs, recoveryNotices.noImage, abort.signal);
    } catch (error) {
      if (this.recovery !== abort) return;
      this.recovery = null;
      if (this.active || this.pending) this.stop(recoveryNotices.noImage);
      else { this.notice = error instanceof ProjectionTimeoutError ? recoveryNotices.noImage : null; this.emit(); }
      return;
    }
    if (this.recovery !== abort) return;
    this.recovery = null;
    if (inUse) this.measures = measure(this.measures, { type: 'recovered', ms: Math.max(0, this.options.clock.now() - started) });
    if (this.notice !== null && Object.values(sourceNotices).includes(this.notice)) this.notice = null;
    this.active?.handle.resume?.();
    if (this.active && this.session.phase === 'interrupted') {
      // Still interrupted by the destination itself (network, screen removed): explain that instead.
      if (this.destinationIssue === null) this.dispatch({ type: 'resumed', revision: this.session.revision });
      else this.dispatch({ type: 'interrupted', revision: this.session.revision, reason: this.destinationIssue });
    } else this.emit();
  }

  /* ---------- Projection profile (T24): standard or reduced, never changed silently. ---------- */

  /**
   * Applies a projection profile. Without consumer it applies to the next one; otherwise the single
   * general pass is rebuilt while the destination shows an explicit interruption, and the previous
   * profile is restored on failure or timeout. The concert screens' quality is never touched.
   */
  async setProfile(name: string): Promise<ProjectionResult> {
    this.assertUsable();
    const plan = planProfileChange(name, { current: this.profile, inUse: this.preview !== null || this.active !== null, requestPending: this.pending !== null, changing: this.changing !== null, health: this.health });
    switch (plan.kind) {
      case 'unchanged':
        return { ok: true };
      case 'refused':
        this.notice = plan.reason; this.emit();
        return { ok: false, reason: plan.reason };
      case 'immediate':
        this.profile = plan.profile;
        this.notice = `Profil de projection : ${profileLabel(plan.profile)}.`;
        this.emit();
        return { ok: true };
    }
    const abort = new AbortController();
    this.changing = abort;
    const started = this.options.clock.now();
    this.pauseSource('profile');
    const limit = this.timeouts.firstImageMs;
    const timers = new AbortController();
    let timedOut = false;
    void this.options.clock.delay(limit, timers.signal).then(() => { timedOut = true; abort.abort(); }, () => undefined);
    // The view always settles after rolling back; this second bound only protects against a stuck renderer.
    const stuck = new Promise<ReconfigureResult>((resolve) => {
      void this.options.clock.delay(limit * 2, timers.signal).then(() => resolve({ ok: false, reason: 'moteur de rendu sans réponse', restored: false }), () => undefined);
    });
    const attempt = this.options.view.reconfigure(plan.profile, abort.signal).catch((error: unknown): ReconfigureResult => ({ ok: false, reason: errorMessage(error), restored: false }));
    const result = await Promise.race([attempt, stuck]);
    timers.abort();
    if (this.changing !== abort) return { ok: false, reason: 'Changement de profil annulé.' };
    this.changing = null;
    if (result.ok) {
      this.profile = plan.profile;
      this.measures = measure(this.measures, { type: 'profile-changed', ms: Math.max(0, this.options.clock.now() - started) });
    } else this.measures = measure(this.measures, { type: 'profile-failed' });
    const cause = result.ok ? '' : timedOut ? 'nouveau profil non prêt dans le délai' : result.reason;
    if (!result.ok && !result.restored) {
      this.health = resumeSource(this.health, 'profile');
      const reason = `Changement de profil impossible et profil ${profileLabel(plan.previous)} non rétabli : projection arrêtée (${cause}).`;
      this.stop(reason);
      this.closePreview();
      this.notice = reason; this.emit();
      return { ok: false, reason };
    }
    await this.resumeSource('profile');
    if (this.disposed) return { ok: false, reason: 'Contrôleur de projection détruit.' };
    const notice = result.ok ? `Profil de projection : ${profileLabel(plan.profile)}.` : `Changement de profil impossible : profil ${profileLabel(plan.previous)} conservé (${cause}).`;
    // A failed recovery (no valid image) has already stopped with its own explanation. While projecting, a
    // success keeps the witness « En projection » visible: the profile stays shown on the preview and button.
    if (this.notice !== recoveryNotices.noImage && this.session.reason !== recoveryNotices.noImage) {
      this.notice = result.ok && isPublic(this.session) ? null : notice;
      this.emit();
    }
    return result.ok ? { ok: true } : { ok: false, reason: notice };
  }

  private onDestinationEvent(handle: DestinationHandle, event: DestinationEvent): void {
    const pending = this.pending?.handle === handle ? this.pending : null;
    const active = this.active?.handle === handle ? this.active : null;
    if (!pending && !active) return;
    switch (event.type) {
      case 'awaiting-pairing':
        return;
      case 'paired':
        if (pending && this.session.phase === 'awaiting-pairing') {
          pending.paired = true;
          this.dispatch({ type: 'paired', revision: pending.revision });
          pending.onPaired?.();
        }
        return;
      case 'fullscreen-exited':
        this.notice = 'Plein écran quitté : la projection continue dans sa fenêtre.';
        this.emit();
        return;
      case 'interrupted':
        if (!active) return;
        this.destinationIssue = event.reason;
        // A paused general image remains the main explanation; the destination issue is remembered.
        if (this.session.phase === 'interrupted' && isSourcePaused(this.health)) return;
        this.onActiveLost(event.reason, false);
        return;
      case 'resumed':
        if (!active) return;
        this.destinationIssue = null;
        if (this.session.phase !== 'interrupted') return;
        // A paused general image keeps the projection interrupted: the destination alone cannot resume it.
        if (isSourcePaused(this.health)) { this.dispatch({ type: 'interrupted', revision: this.session.revision, reason: sourceReason(this.health)! }); return; }
        this.notice = null;
        this.dispatch({ type: 'resumed', revision: this.session.revision });
        return;
      case 'closed':
        if (pending) pending.onClosed?.(event.reason);
        else if (active) this.onActiveLost(event.reason, true);
        return;
    }
  }

  private onActiveLost(reason: string, closed: boolean): void {
    // The real state of the destination prevails over any older notice (e.g. fullscreen exited).
    this.notice = null;
    if (isProjectionPending(this.session)) {
      // The destination kept during a replacement is lost: release it rather than claim it live.
      this.releaseActive();
      this.dispatch({ type: 'previous-lost', reason });
      return;
    }
    if (closed) {
      this.releaseActive();
      this.dispatch({ type: 'closed', revision: this.session.revision, reason });
    } else {
      this.dispatch({ type: 'interrupted', revision: this.session.revision, reason });
    }
  }

  private releaseActive(): void {
    const active = this.active;
    this.active = null;
    this.destinationIssue = null;
    if (!active) return;
    active.unsubscribe(); active.handle.close(); active.lease.dispose();
  }

  private within<V>(operation: Promise<V>, ms: number, message: string, signal: AbortSignal, abandoned?: (value: V) => void): Promise<V> {
    const local = new AbortController();
    const forward = () => local.abort();
    if (signal.aborted) local.abort(); else signal.addEventListener('abort', forward, { once: true });
    let timedOut = false;
    const timer = this.options.clock.delay(ms, local.signal).then(() => { timedOut = true; local.abort(); }, () => undefined);
    return abortable(operation, local.signal, abandoned).then(
      (value) => value,
      (error: unknown) => { throw timedOut ? new ProjectionTimeoutError(message) : error; },
    ).finally(() => { signal.removeEventListener('abort', forward); local.abort(); void timer; });
  }

  private apply(framing: ProjectionFraming, notice: string | null): void {
    this.motion = createMotion(framing, this.limits);
    this.notice = notice;
    if (this.source.kind === 'general') this.options.view.setPose(projectionPose(framing, this.limits));
    this.emit();
  }

  private dispatch(event: ProjectionEvent): void {
    const step = projectionStep(this.session, event);
    if (!step.accepted) return;
    if (this.session.phase === 'projecting' && step.session.phase === 'interrupted') this.measures = measure(this.measures, { type: 'interrupted' });
    this.session = step.session;
    this.emit();
  }

  /** While moving, only re-render subscribers when a displayed value changes (rounded FOV). */
  private emitIfVisibleChange(): void {
    if (`${Math.round(this.current.fovDegrees)}` !== this.signature) this.emit();
  }

  private emit(): void {
    this.signature = `${Math.round(this.current.fovDegrees)}`;
    for (const listener of [...this.listeners]) listener();
  }

  private assertUsable(): void {
    if (this.disposed) throw new Error('Contrôleur de projection détruit.');
  }
}
