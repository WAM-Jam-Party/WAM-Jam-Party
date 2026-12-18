import { displayAvailability, displayDetectionError } from '../../domain/projection/projectionCapabilities';
import type { DisplayAvailability } from '../../domain/projection/projectionCapabilities';
import { isProjectionPending, isPublic } from '../../domain/projection/projectionSession';
import type { ProjectionDestinationKind, ProjectionSession } from '../../domain/projection/projectionSession';
import type { DisplayPort, ExternalScreen } from '../ports/projection';

export interface OutputOption { readonly id: string; readonly kind: ProjectionDestinationKind; readonly label: string }
export interface ProjectionOutputsSnapshot {
  readonly options: readonly OutputOption[];
  readonly selected: OutputOption;
  readonly availability: DisplayAvailability | null;
  readonly detecting: boolean;
}
export interface ProjectionStarter {
  project(destination: ProjectionDestinationKind, screen?: string): Promise<{ ok: boolean }>;
  stop(reason?: string): void;
  snapshot(): { session: ProjectionSession };
}

export const localWindow: OutputOption = Object.freeze({ id: 'local-window', kind: 'local-window', label: 'FENÊTRE LOCALE' });
/** Phone or other computer on the local network (T23); offered only when the browser can send video. */
export const receiverDevice: OutputOption = Object.freeze({ id: 'receiver', kind: 'receiver', label: 'APPAREIL RÉSEAU' });

/**
 * Output choice for PROJETER: the local window is always available (moved manually by the user);
 * external screens appear only once the browser really exposes them. Permission is requested only
 * from an explicit gesture (« SORTIE »), never in a loop or at load.
 */
export class ProjectionOutputs {
  private options: readonly OutputOption[];
  private selected: OutputOption = localWindow;
  private readonly fixed: readonly OutputOption[];
  private availability: DisplayAvailability | null = null;
  private detecting = false;
  private revision = 0;
  private readonly listeners = new Set<() => void>();

  /** `receiver`: the receiver mode is offered (WebRTC and canvas capture available); its service starts only on demand. */
  constructor(private readonly display: DisplayPort, private readonly projection: ProjectionStarter, receiver = false) {
    this.fixed = Object.freeze(receiver ? [localWindow, receiverDevice] : [localWindow]);
    this.options = this.fixed;
  }

  snapshot(): ProjectionOutputsSnapshot {
    return Object.freeze({ options: this.options, selected: this.selected, availability: this.availability, detecting: this.detecting });
  }

  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }

  /** Detection without prompting (load, screen changes). */
  refresh(): Promise<void> { return this.detect(false); }

  /** « SORTIE » button: asks for the permission when needed, otherwise cycles through the outputs. */
  async next(): Promise<void> {
    if (this.availability === null || this.availability.status === 'permission-needed') { await this.detect(true); return; }
    const index = this.options.findIndex((option) => option.id === this.selected.id);
    this.selected = this.options[(index + 1) % this.options.length];
    this.emit();
  }

  /** PROJETER / ARRÊTER LA PROJECTION. Synchronous up to the destination opening (user activation). */
  toggle(): Promise<{ ok: boolean }> {
    const { session } = this.projection.snapshot();
    if (isPublic(session) || isProjectionPending(session) || session.phase === 'interrupted') {
      this.projection.stop();
      return Promise.resolve({ ok: true });
    }
    const option = this.selected;
    return option.kind === 'external-screen' ? this.projection.project('external-screen', option.id) : this.projection.project(option.kind);
  }

  private async detect(prompt: boolean): Promise<void> {
    const revision = ++this.revision, abort = new AbortController();
    this.detecting = true; this.emit();
    try {
      const capabilities = prompt ? await this.display.requestPermission(abort.signal) : await this.display.capabilities(abort.signal);
      const screens: readonly ExternalScreen[] = capabilities.windowManagement === 'granted' ? await this.display.screens(abort.signal) : [];
      if (revision !== this.revision) return;
      this.availability = displayAvailability({ ...capabilities, externalScreens: capabilities.windowManagement === 'granted' ? screens.length : null });
      const external = screens.map((screen): OutputOption => ({ id: screen.id, kind: 'external-screen', label: `ÉCRAN : ${screen.label.toUpperCase()}` }));
      this.options = Object.freeze([...external, ...this.fixed]);
      // An explicit detection selects the first external screen found; otherwise keep the user's
      // choice while it still exists (a removed screen falls back to the first available output).
      const kept = this.options.find((option) => option.id === this.selected.id);
      this.selected = prompt && external.length ? this.options[0] : kept ?? this.options[0];
    } catch (error) {
      if (revision !== this.revision) return;
      this.availability = displayDetectionError(error instanceof Error ? error.message : 'erreur inconnue');
      this.options = this.fixed;
      this.selected = this.fixed.find((option) => option.id === this.selected.id) ?? localWindow;
    } finally {
      if (revision === this.revision) { this.detecting = false; this.emit(); }
    }
  }

  private emit(): void { for (const listener of [...this.listeners]) listener(); }
}
