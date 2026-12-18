import type { ShowClock } from '../../domain/concert/concertMotion';
import type { CameraRegistry } from '../../domain/cameras/cameraRegistry';
import type { PanelButtonId } from '../../domain/direction/panelLayout';
import type { RoutingDirector } from './routingDirector';
import type { CameraEditor } from './cameraEditor';
import { directorPanelModel } from '../presentation/directorPanelModel';
import type { DirectorPanelModel } from '../presentation/directorPanelModel';
import { availableTransitionModes, transitionNames, wipeDirections } from '../../domain/direction/basicTransitions';
import { isAvailableTransitionMode } from '../../domain/direction/transitionCatalog';
import type { AvailableTransitionMode } from '../../domain/direction/transitionCatalog';
import { gridPresets, isGridTransition } from '../../domain/direction/gridTransitions';
import { hasGraphicSettings } from '../../domain/direction/graphicTransitions';
import type { PreviewActions } from '../ports/preview';
import { boundedPose } from '../../domain/cameras/cameraEditing';
import type { Position3 } from '../../domain/cameras/cameraDefinition';
import { nextScreenOrder } from '../../domain/direction/screenSequence';
import { routedScreens } from '../../domain/direction/screenRouting';
import { durationRange, isTravelMode } from '../../domain/direction/transitionDefinition';
import type { TransitionOrder, TransitionSettings } from '../../domain/direction/transitionDefinition';
import type { CameraId } from '../../domain/cameras/cameraDefinition';
import type { ProjectionSnapshot } from './projectionController';
import { isProjectionCommand, runProjectionCommand } from '../../domain/projection/projectionCommands';
import type { ProjectionFramingActions } from '../../domain/projection/projectionCommands';
import type { ProjectionOutputsSnapshot } from './projectionOutputs';
import type { ReceiverLinkActions } from './receiverDestination';
import { sliderValue } from '../../domain/direction/panelSlider';
import type { PanelSliderId } from '../../domain/direction/panelSlider';
/** PROJETER / SORTIE commands; distinct from DIFFUSER and never touching the routes. */
export interface ProjectionOutputActions { snapshot(): ProjectionOutputsSnapshot; next(): Promise<void>; toggle(): Promise<{ ok: boolean }>; subscribe(listener: () => void): () => void }
export interface DirectorPanelView { render(model: DirectorPanelModel): void }
/** Projection commands reachable from the panel; distinct from DIFFUSER and from the T16 preview. */
export interface ProjectionPanelActions extends ProjectionFramingActions { snapshot(): ProjectionSnapshot; zoomTo(fovDegrees: number): void; openPreview(): Promise<void>; closePreview(): void; subscribe(listener: () => void): () => void }

interface AttachedEffect { mode: AvailableTransitionMode; durationMs: number; parameters: TransitionSettings['parameters'] }
/** Settings that belong to the attached effect of the selected camera. */
const attachedSettings: ReadonlySet<PanelButtonId> = new Set<PanelButtonId>(['duration-minus', 'duration-plus', 'wipe-direction', 'grid-size', 'grid-strength', 'seed-minus', 'seed-plus']);

export class DirectorPanel {
  private helpVisible = false;
  private transitionPage = false;
  private parametersPage = false;
  private sequencePage = false;
  private projectionPage = false;
  private orderBeforeTravel: TransitionOrder = 'simultaneous';
  private travelPoint = 0;
  private travelAxis = 0;
  private commandError: string | null = null;
  /** Outcome of a scene command (right-click menu), shown until the next panel command. */
  private announcement: string | null = null;
  /** Effect chosen for each camera in the gallery; a camera without one is reached by a direct cut. */
  private readonly cameraEffects = new Map<CameraId, AttachedEffect>();
  private effectCamera: CameraId;
  private disposed = false;
  private readonly unsubscribe: Array<() => void>;
  constructor(private readonly cameras: CameraRegistry, private readonly director: RoutingDirector, private readonly editor: CameraEditor, private readonly view: DirectorPanelView, private readonly goHome: () => void, private readonly show?: ShowClock, private readonly preview?: PreviewActions, private readonly projection?: ProjectionPanelActions, private readonly outputs?: ProjectionOutputActions, private readonly receiver?: ReceiverLinkActions, private readonly sideBoards = true) {
    this.effectCamera = cameras.snapshot().selectedId;
    this.unsubscribe = [cameras.subscribe(() => { this.followSelection(); this.refresh(); }), director.subscribe(() => this.refresh()), editor.subscribe(() => this.refresh())];
    if (preview) this.unsubscribe.push(preview.subscribe(() => this.refresh()));
    if (projection) this.unsubscribe.push(projection.subscribe(() => this.refresh()));
    if (outputs) this.unsubscribe.push(outputs.subscribe(() => this.refresh()));
    if (receiver) this.unsubscribe.push(receiver.subscribe(() => this.refresh()));
  }
  model(): DirectorPanelModel {
    const base = this.baseModel();
    return { ...base, ...(this.announcement && !base.error ? { message: this.announcement } : {}), effectChosen: this.selectedEffect() !== null, cameraEffects: [...this.cameraEffects].sort(([a], [b]) => a - b).map(([camera, effect]) => ({ camera, name: transitionNames[effect.mode] ?? effect.mode })) };
  }
  private baseModel(): DirectorPanelModel { return directorPanelModel(this.cameras.snapshot(), this.director.snapshot(), this.editor.snapshot(), this.helpVisible, this.commandError, this.show?.paused, this.transitionPage, this.parametersPage, this.preview?.snapshot(), { point: this.travelPoint, axis: this.travelAxis }, this.sequencePage, this.projection?.snapshot(), this.projectionPage, this.outputs?.snapshot(), this.receiver?.snapshot(), this.sideBoards, this.selectedEffect() !== null); }
  async activate(id: PanelButtonId): Promise<void> {
    if (this.disposed) return;
    const button = this.model().buttons.find((entry) => entry.id === id);
    if (!button || !button.visible) return;
    this.announcement = null;
    if (!button.enabled) {
      // The pending notice already tracks the active cut and disappears when it settles.
      if (id === 'broadcast' && this.director.snapshot().pending !== null) return;
      this.commandError = button.reason;
      this.refresh();
      return;
    }
    this.commandError = null;
    try {
      if (id.startsWith('camera-')) this.cameras.select(Number(id.slice(7)));
      else if (id.startsWith('screen-')) this.director.toggleTarget(Number(id.slice(7)));
      else if (id === 'projection-output') await this.outputs?.next();
      // A failed projection reports its reason through the session; DIFFUSER and routes are untouched.
      else if (id === 'projection-start') await this.outputs?.toggle();
      // Director's approval of the device that entered the code, or a new code (first or replacement device).
      else if (id === 'projection-receiver') { if (this.receiver?.snapshot().candidate) this.receiver.approve(); else this.receiver?.newCode(); }
      else if (id === 'projection-reject') this.receiver?.reject();
      else if (id === 'projection-page') this.projectionPage = !this.projectionPage;
      else if (id.startsWith('projection-') && isProjectionCommand(id.slice(11))) { if (this.projection) runProjectionCommand(this.projection, id.slice(11) as Parameters<typeof runProjectionCommand>[1]); }
      else switch (id) {
        case 'preview-toggle': if (this.preview?.snapshot().enabled) await this.preview.deactivate(); else await this.preview?.activate(); break;
        case 'preview-test': await this.preview?.test(); break;
        case 'preview-cancel': await this.preview?.stopTest(); break;
        case 'projection-preview': if (this.projection?.snapshot().session.preview) this.projection.closePreview(); else await this.projection?.openPreview(); break;
        case 'all': this.director.selectAllTargets(); break;
        case 'broadcast':
          await this.director.broadcast();
          break;
        // Second press on the active tool: no tool any more.
        case 'move':
        case 'rotate': this.editor.setMode(this.editor.snapshot().mode === id ? null : id); break;
        case 'aim': this.editor.aim(); break;
        case 'reset': this.editor.reset(); break;
        case 'aids': this.cameras.setAidsVisible(!this.cameras.snapshot().aidsVisible); break;
        case 'home': this.editor.cancel(); this.goHome(); break;
        case 'pause': this.show?.toggle(); break;
        case 'help': this.helpVisible = !this.helpVisible; break;
        // Opens or closes the HTML effect gallery; the 3D panel keeps its editing or projection page.
        case 'transition-page': this.transitionPage = !this.transitionPage; this.parametersPage = false; this.sequencePage = false; break;
        case 'sequence-page': this.sequencePage = !this.sequencePage; this.parametersPage = false; break;
        case 'sequence-mode': {
          const current = this.director.transitionSettings();
          this.director.configureTransition({ ...current, order: current.order === 'simultaneous' ? 'staggered' : 'simultaneous' }); break;
        }
        case 'sequence-order': {
          const current = this.director.transitionSettings(); this.director.configureTransition({ ...current, screenOrder: nextScreenOrder(current.screenOrder, routedScreens(this.director.snapshot().routes)) }); break;
        }
        case 'delay-minus':
        case 'delay-plus': {
          const current = this.director.transitionSettings(); this.director.configureTransition({ ...current, delayMs: current.delayMs + (id === 'delay-plus' ? 100 : -100) }); break;
        }
        case 'transition-prev':
        case 'transition-next': {
          const index = availableTransitionModes.findIndex((mode) => mode === this.director.transitionSettings().mode);
          this.applyTransitionMode(availableTransitionModes[(index + (id === 'transition-next' ? 1 : -1) + availableTransitionModes.length) % availableTransitionModes.length]);
          this.attachEffect(); break;
        }
        case 'duration-minus':
        case 'duration-plus': {
          const current = this.director.transitionSettings();
          this.director.configureTransition({ ...current, durationMs: current.durationMs + (id === 'duration-plus' ? 1 : -1) * durationRange(current.mode).step }); break;
        }
        case 'wipe-direction': {
          const current = this.director.transitionSettings();
          if (current.mode === 'virtual-travel' || isGridTransition(current.mode) || hasGraphicSettings(current.mode)) { this.parametersPage = !this.parametersPage; break; }
          this.director.configureTransition({ ...current, parameters: { ...current.parameters, direction: wipeDirections[(wipeDirections.indexOf(current.parameters.direction) + 1) % wipeDirections.length] } }); break;
        }
        case 'grid-size':
        case 'grid-strength':
        case 'seed-minus':
        case 'seed-plus': {
          const current = this.director.transitionSettings();
          const p = current.parameters;
          const preset = gridPresets[(gridPresets.findIndex(([columns, rows]) => columns === p.columns && rows === p.rows) + 1) % gridPresets.length];
          this.director.configureTransition({ ...current, parameters: { ...p,
            ...(id === 'grid-size' ? { columns: preset[0], rows: preset[1] } : {}),
            ...(id === 'grid-strength' ? { strength: p.strength >= 1 ? 0 : Math.min(1, Math.round((p.strength + 0.1) * 10) / 10) } : {}),
            ...(id.startsWith('seed-') ? { seed: p.seed + (id === 'seed-plus' ? 1 : -1) } : {}),
          } }); break;
        }
        case 'travel-back': this.parametersPage = false; break;
        case 'travel-point': this.travelPoint = (this.travelPoint + 1) % this.director.transitionSettings().waypoints.length; break;
        case 'travel-axis': this.travelAxis = (this.travelAxis + 1) % 3; break;
        case 'travel-add':
        case 'travel-remove':
        case 'travel-minus':
        case 'travel-plus': {
          const current = this.director.transitionSettings(), points = current.waypoints.map((point) => [...point] as [number, number, number]);
          this.travelPoint = Math.min(this.travelPoint, Math.max(0, points.length - 1));
          if (id === 'travel-add') {
            const state = this.director.snapshot(), cameras = this.cameras.snapshot().cameras;
            const to = cameras.find((camera) => camera.id === state.selectedId)!;
            const reference = state.targets[0], from = cameras.find((camera) => reference !== undefined && camera.id === state.routes[reference]) ?? to;
            points.push((points.at(-1) ?? to.pose.position.map((value, axis) => (value + from.pose.position[axis]) / 2)).slice() as [number, number, number]);
            this.travelPoint = points.length - 1;
          } else if (id === 'travel-remove') { points.splice(this.travelPoint, 1); this.travelPoint = Math.max(0, this.travelPoint - 1); }
          else if (points[this.travelPoint]) {
            const point = points[this.travelPoint]; point[this.travelAxis] = Math.round((point[this.travelAxis] + (id === 'travel-plus' ? 0.5 : -0.5)) * 100) / 100;
            points[this.travelPoint] = [...boundedPose({ position: point as Position3, rotation: [0, 0, 0, 1] }).position];
          }
          this.director.configureTransition({ ...current, waypoints: points }); break;
        }
        case 'sequence-cancel':
        case 'travel-cancel':
        case 'cancel-transition': this.director.cancelTransition(); break;
      }
      // Duration and effect settings belong to the selected camera's chosen effect.
      if (attachedSettings.has(id) && this.cameraEffects.has(this.effectCamera)) this.attachEffect();
    } catch (error) {
      // Routing failures already have a readable, source-specific projection.
      this.commandError = id === 'broadcast' && this.director.transitionSnapshot().phase === 'cancelled' ? null
        : (id === 'broadcast' ? this.director.snapshot().error : null) ?? (error instanceof Error ? error.message : 'Commande impossible.');
    }
    this.refresh();
  }
  /**
   * Drag on a slider key (FOV, ZOOM): sets the value under the pointer. A refused slider explains its reason,
   * like a refused key.
   */
  slide(id: PanelSliderId, fraction: number): void {
    if (this.disposed) return;
    const button = this.model().buttons.find((entry) => entry.id === id);
    if (!button || !button.visible) return;
    this.announcement = null;
    if (!button.enabled) { this.commandError = button.reason; this.refresh(); return; }
    const before = this.commandError;
    this.commandError = null;
    try {
      const value = sliderValue(id, fraction);
      if (id === 'fov-slider') this.editor.setFov(value); else this.projection?.zoomTo(value);
    } catch (error) { this.commandError = error instanceof Error ? error.message : 'Commande impossible.'; }
    if (before !== this.commandError) this.refresh();
  }
  /** Prepared passage (the cut when no effect is chosen). */
  transitionMode(): AvailableTransitionMode { return this.director.transitionSettings().mode as AvailableTransitionMode; }
  /** Effect chosen for the selected camera; null by default: it is reached by a direct cut. */
  selectedEffect(): AvailableTransitionMode | null { return this.cameraEffects.get(this.effectCamera)?.mode ?? null; }
  /** Camera whose effect the gallery shows and edits: the selected camera. */
  effectCameraId(): CameraId { return this.effectCamera; }
  /** First click on a gallery card: chooses this effect for the selected camera. */
  selectTransition(mode: AvailableTransitionMode): void {
    if (this.disposed) return;
    this.commandError = null;
    try {
      if (!isAvailableTransitionMode(mode)) throw new Error('Effet de transition inconnu.');
      this.applyTransitionMode(mode);
      this.attachEffect();
    } catch (error) { this.commandError = error instanceof Error ? error.message : 'Commande impossible.'; }
    this.refresh();
  }
  /** Second click on the chosen card: the selected camera has no chosen effect any more (direct cut). */
  clearTransition(): void {
    if (this.disposed) return;
    this.commandError = null;
    this.cameraEffects.delete(this.effectCamera);
    try { this.applyTransitionMode('cut'); } catch (error) { this.commandError = error instanceof Error ? error.message : 'Commande impossible.'; }
    this.refresh();
  }
  /** A removed camera takes its attached effect with it: a later camera reusing its number starts without one. */
  forgetCamera(id: CameraId): void {
    if (this.disposed || !this.cameraEffects.delete(id)) return;
    this.refresh();
  }
  /** Reports a scene command (added or removed camera) in the régie message, as a refusal when `error`. */
  announce(message: string, error = false): void {
    if (this.disposed) return;
    this.commandError = error ? message : null;
    this.announcement = error ? null : message;
    this.refresh();
  }
  dispose(): void { if (this.disposed) return; this.disposed = true; this.unsubscribe.forEach((remove) => remove()); }
  /** Entering a 3D passage keeps the previous order and takes its own duration; leaving restores 600 ms and the order. */
  private applyTransitionMode(mode: AvailableTransitionMode): void {
    const current = this.director.transitionSettings();
    if (mode === current.mode) return;
    const travel = isTravelMode(mode), wasTravel = isTravelMode(current.mode);
    if (travel && !wasTravel) this.orderBeforeTravel = current.order;
    this.director.configureTransition({ ...current, mode, order: !travel && wasTravel ? this.orderBeforeTravel : current.order,
      durationMs: travel || wasTravel || mode === 'cut' || current.mode === 'cut' ? durationRange(mode).initial : current.durationMs });
  }
  /** Stores the prepared passage as the selected camera's effect, an explicitly chosen cut included. */
  private attachEffect(): void {
    const { mode, durationMs, parameters } = this.director.transitionSettings();
    this.cameraEffects.set(this.effectCamera, { mode: mode as AvailableTransitionMode, durationMs, parameters });
  }
  /** A new selection prepares its own effect (a direct cut without one); sequence and travel points stay shared. */
  private followSelection(): void {
    const id = this.cameras.snapshot().selectedId;
    if (id === this.effectCamera || this.disposed) return;
    this.effectCamera = id;
    const effect = this.cameraEffects.get(id);
    try {
      this.applyTransitionMode(effect?.mode ?? 'cut');
      if (effect) this.director.configureTransition({ ...this.director.transitionSettings(), durationMs: effect.durationMs, parameters: effect.parameters });
    } catch (error) { this.commandError = error instanceof Error ? error.message : 'Commande impossible.'; }
  }
  private refresh(): void { if (!this.disposed) this.view.render(this.model()); }
}
