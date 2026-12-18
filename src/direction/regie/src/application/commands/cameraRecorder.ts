import type { CameraDefinition, CameraId } from '../../domain/cameras/cameraDefinition';
import type { CameraRegistry } from '../../domain/cameras/cameraRegistry';
import { createMovement, movementLimits, movementSample, movementView, nextMovementName, parseMovements, sameView, serializeMovements } from '../../domain/cameras/cameraMovement';
import type { CameraMovement, MovementSample } from '../../domain/cameras/cameraMovement';
import type { CameraEditor } from './cameraEditor';

export interface MovementStorage { load(): string | null; save(text: string): void }
export interface RecorderSnapshot {
  /** Camera whose recording is proposed (DÉPLACER or ORIENTER was pressed). */
  readonly prompt: CameraId | null;
  readonly recording: CameraId | null;
  readonly playing: { readonly name: string; readonly camera: CameraId } | null;
  readonly movements: readonly CameraMovement[];
  readonly selectedId: CameraId;
  readonly notice: string | null;
  readonly error: boolean;
}
export interface RecorderOptions {
  readonly cameras: CameraRegistry;
  readonly editor: CameraEditor;
  readonly storage: MovementStorage;
  readonly now: () => number;
  /** Camera taking part in a passage: its pose cannot change. */
  readonly isLocked: (id: CameraId) => boolean;
  /** DIFFUSER for the selected camera, with its attached effect. */
  readonly broadcast: () => Promise<void>;
}
type View = Pick<CameraDefinition, 'pose' | 'fovDegrees'>;
interface Take { readonly camera: CameraId; readonly samples: MovementSample[]; accepted: boolean; gesture: number | null; /** Last change since the answer; null before the first one. */ changedAt: number | null }

/** Proposes, records, stores and replays camera movements. Samples are taken from the proposal on, so nothing is lost while answering. */
export class CameraRecorder {
  private take: Take | null = null;
  private playing: { movement: CameraMovement; camera: CameraId; base: View; elapsed: number; last: number | null } | null = null;
  /** View of a camera before its replays, kept while nobody else moves it: replays never add up. */
  private readonly origins = new Map<CameraId, { origin: View; left: MovementSample }>();
  private movements: CameraMovement[];
  private notice: string | null = null;
  private error = false;
  private busy = false;
  private disposed = false;
  private selectedId: CameraId;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: Array<() => void>;

  constructor(private readonly options: RecorderOptions) {
    let stored: string | null = null;
    try { stored = options.storage.load(); } catch { /* Private browsing: recordings stay in memory. */ }
    this.movements = parseMovements(stored);
    this.selectedId = options.cameras.snapshot().selectedId;
    this.unsubscribe = [
      options.editor.subscribeTool(() => this.propose()),
      options.editor.subscribe((state) => {
        if (!this.take) return;
        if (state.dragging && this.take.gesture === null) this.take.gesture = this.take.samples.length;
        if (!state.dragging && this.take.gesture !== null) this.endGesture(this.take);
        if (state.mode === null) this.stopRecording();
      }),
      options.cameras.subscribe((state) => {
        const changed = state.selectedId !== this.selectedId;
        this.selectedId = state.selectedId;
        if (changed) {
          this.stopRecording();
          if (this.options.editor.snapshot().mode) this.propose(); else this.emit();
        } else this.sample(state.cameras);
      }),
    ];
  }

  snapshot(): RecorderSnapshot {
    return Object.freeze({ prompt: this.take && !this.take.accepted ? this.take.camera : null, recording: this.take?.accepted ? this.take.camera : null,
      playing: this.playing ? { name: this.playing.movement.name, camera: this.playing.camera } : null, movements: [...this.movements], selectedId: this.selectedId, notice: this.notice, error: this.error });
  }
  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  /** The camera being replayed cannot be edited by hand. */
  isPlaying(id: CameraId): boolean { return this.playing?.camera === id; }

  /** Answer to « Enregistrer le mouvement ? ». */
  accept(): void {
    if (!this.take || this.take.accepted) return;
    this.take.accepted = true; this.say(`Enregistrement de C${this.take.camera} : il s’arrêtera seul à la fin du mouvement.`);
  }
  refuse(): void {
    if (!this.take || this.take.accepted) return;
    this.take = null; this.say(null);
  }
  /** Ends the recording and stores it as movement_N; an unanswered proposal is dropped. */
  stopRecording(): void {
    const take = this.take;
    if (!take) return;
    this.take = null;
    if (!take.accepted) { this.emit(); return; }
    if (take.gesture !== null) this.endGesture(take);
    const movement = createMovement(nextMovementName(this.movements), take.camera, take.samples);
    if (!movement) { this.say(`Aucun mouvement de C${take.camera} à enregistrer.`); return; }
    if (this.movements.length >= movementLimits.maxMovements) { this.say(`Liste pleine : ${movementLimits.maxMovements} mouvements au maximum.`, true); return; }
    this.movements = [...this.movements, movement];
    this.say(`${movement.name} enregistré.`); this.store();
  }

  /**
   * Replays on the selected camera, always from the same start: the recorded view on the recorded camera,
   * the camera's own view (before any replay) on another one.
   */
  apply(name: string): void {
    const movement = this.find(name);
    this.assertFree();
    const camera = this.selectedId;
    if (this.options.isLocked(camera)) throw new Error(`C${camera} participe à un passage : attendre sa fin.`);
    if (this.options.editor.snapshot().mode) this.options.editor.setMode(null);
    const base = this.start(movement, camera);
    this.playing = { movement, camera, base, elapsed: 0, last: null };
    this.place(camera, movementView(movement, base, 0));
    this.say(`${name} joué sur C${camera}.`);
  }
  /** Sends the selected camera to the target screens (with its effect), then plays the movement on air. */
  async broadcast(name: string): Promise<void> {
    const movement = this.find(name); this.assertFree();
    const camera = this.selectedId;
    if (this.options.isLocked(camera)) throw new Error(`C${camera} participe à un passage : attendre sa fin.`);
    if (this.options.editor.snapshot().mode) this.options.editor.setMode(null);
    const before = this.current(camera), known = this.origins.get(camera);
    this.busy = true;
    try {
      // The audience discovers the camera on the first view of the movement.
      this.place(camera, movementView(movement, this.start(movement, camera), 0));
      await this.options.broadcast();
    } catch (error) {
      if (!this.disposed) { this.options.cameras.updateCamera(before); if (known) this.origins.set(camera, known); else this.origins.delete(camera); }
      throw error;
    } finally { this.busy = false; }
    if (this.disposed) return;
    if (camera !== this.selectedId) throw new Error('Sélection modifiée pendant la diffusion : mouvement non joué.');
    this.apply(name);
  }
  stopPlayback(): void { if (this.playing) { const { movement } = this.playing; this.playing = null; this.say(`${movement.name} arrêté.`); } }
  remove(name: string): void {
    this.find(name);
    if (this.playing?.movement.name === name) this.playing = null;
    this.movements = this.movements.filter((movement) => movement.name !== name);
    this.say(`${name} supprimé.`); this.store();
  }
  /** Reports a refused command without throwing in the interface. */
  report(error: unknown): void { this.say(error instanceof Error ? error.message : 'Commande impossible.', true); }

  /** Once per rendered frame, monotonic milliseconds; a hidden tab never catches up. */
  tick(now: number): void {
    if (this.disposed) return;
    if (this.take?.accepted && this.take.samples.length && now - this.take.samples[0].timeMs > movementLimits.maxDurationMs) { this.stopRecording(); return; }
    // The movement is over: no drag, and nothing changed for a moment after the first change.
    const take = this.take;
    if (take?.accepted && take.gesture === null && take.changedAt !== null && now - take.changedAt >= movementLimits.autoStopMs) {
      this.stopRecording();
      // The tool ends with its recording: one press starts (and asks) again.
      this.options.editor.setMode(null);
      return;
    }
    const playing = this.playing;
    if (!playing) return;
    if (this.options.isLocked(playing.camera)) { this.playing = null; this.say(`${playing.movement.name} arrêté : C${playing.camera} participe à un passage.`); return; }
    if (playing.last !== null) playing.elapsed += Math.max(0, Math.min(100, now - playing.last));
    playing.last = now;
    const done = playing.elapsed >= playing.movement.durationMs;
    const view = movementView(playing.movement, playing.base, playing.elapsed);
    if (done) this.playing = null;
    this.place(playing.camera, view);
    if (done) this.say(`${playing.movement.name} terminé sur C${playing.camera}.`);
  }
  dispose(): void { if (this.disposed) return; this.disposed = true; this.take = null; this.playing = null; this.unsubscribe.forEach((remove) => remove()); this.listeners.clear(); }

  private current(camera: CameraId): CameraDefinition { return this.options.cameras.snapshot().cameras.find((entry) => entry.id === camera)!; }
  private start(movement: CameraMovement, camera: CameraId): View {
    const current = this.current(camera), known = this.origins.get(camera);
    const origin = known && sameView(known.left, movementSample(0, current)) ? known.origin : { pose: current.pose, fovDegrees: current.fovDegrees };
    this.origins.set(camera, { origin, left: movementSample(0, current) });
    if (camera !== movement.camera) return origin;
    const first = movement.samples[0];
    return { pose: { position: first.position, rotation: first.rotation }, fovDegrees: first.fovDegrees };
  }
  private place(camera: CameraId, view: View): void {
    this.options.cameras.updateCamera({ ...this.current(camera), ...view });
    const known = this.origins.get(camera);
    if (known) this.origins.set(camera, { origin: known.origin, left: movementSample(0, this.current(camera)) });
  }
  private propose(): void {
    if (this.disposed || this.take) return;
    const camera = this.options.cameras.snapshot().selectedId;
    if (this.playing?.camera === camera || this.options.isLocked(camera)) { this.say(`C${camera} est occupée : enregistrement possible à la fin du ${this.playing ? 'mouvement' : 'passage'}.`, true); return; }
    this.take = { camera, samples: [], accepted: false, gesture: null, changedAt: null };
    this.sample(this.options.cameras.snapshot().cameras);
    this.say(null);
  }
  private sample(cameras: readonly CameraDefinition[]): void {
    const take = this.take;
    if (!take) return;
    const sample = movementSample(this.options.now(), cameras.find((camera) => camera.id === take.camera)!);
    const last = take.samples.at(-1);
    if (last && sameView(last, sample)) return;
    take.samples.push(sample);
    if (take.accepted) take.changedAt = sample.timeMs;
  }
  /** A cancelled gesture (Escape, focus loss) leaves no trace in the recording. */
  private endGesture(take: Take): void {
    const start = take.gesture!; take.gesture = null;
    const before = take.samples[start - 1], last = take.samples.at(-1);
    if (before && last && take.samples.length > start && sameView(before, last)) {
      take.samples.length = start;
      if (start === 1) take.changedAt = null;
    }
    // Releasing the handle starts the delay: a still, held handle is not the end of the movement.
    if (take.changedAt !== null) take.changedAt = this.options.now();
  }
  private find(name: string): CameraMovement {
    const movement = this.movements.find((entry) => entry.name === name);
    if (!movement) throw new Error('Mouvement introuvable.');
    return movement;
  }
  private assertFree(): void {
    if (this.take?.accepted) throw new Error('Arrêter l’enregistrement en cours.');
    if (this.playing || this.busy) throw new Error('Un mouvement est déjà en cours.');
    if (this.options.editor.snapshot().dragging) throw new Error('Terminer le geste en cours.');
    this.take = null;
  }
  private store(): void {
    try { this.options.storage.save(serializeMovements(this.movements)); }
    catch { this.say('Mouvement gardé jusqu’au rechargement : stockage du navigateur indisponible ou plein.', true); }
  }
  private say(notice: string | null, error = false): void { this.notice = notice; this.error = error; this.emit(); }
  private emit(): void { if (!this.disposed) for (const listener of [...this.listeners]) listener(); }
}
