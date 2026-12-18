import type { CameraDefinition, CameraPose } from '../../../domain/cameras/cameraDefinition';
import { navigationFor, orbitPivot, orbitPose, panPose, pivotDistance, travellingPose, wheelPose } from '../../../domain/cameras/viewNavigation';
import type { ViewNavigation } from '../../../domain/cameras/viewNavigation';
import type { Position3 } from '../../../domain/cameras/cameraDefinition';
import type { ViewRect } from '../../../domain/rendering/previewSurface';
import { cameraPreviewModel, previewNavigationHint } from '../../../application/presentation/cameraPreviewModel';
import type { CameraPreviewState } from '../../../application/presentation/cameraPreviewModel';
import type { ProjectionMenuItem } from '../../../application/presentation/projectionMenuModel';
import { attachDraggablePanel } from '../attachDraggablePanel';

export const cameraPreviewStorageKey = 'virtual-concert-camera-preview';

export interface PreviewSurface { setCamera(id: number | null): void; track(rect: (() => ViewRect | null) | null): void }
/** Gesture transaction of the camera editor: Escape cancels it, the recorder and the locks see it. */
export interface PreviewNavigationEditor {
  selected(): CameraDefinition;
  beginNavigation(): void;
  preview(pose: CameraPose): void;
  finish(): void;
  cancel(): void;
  report(error: unknown): void;
  snapshot(): { readonly dragging: boolean };
}
export interface CameraPreviewDependencies {
  readonly surface: PreviewSurface;
  readonly editor: PreviewNavigationEditor;
  readonly state: () => CameraPreviewState;
  /** Every source of change of `state` (cameras, routes, projection, editor). */
  readonly subscribe: readonly ((listener: () => void) => () => void)[];
  readonly select: (id: number) => void;
  readonly broadcast: () => Promise<void>;
  readonly project: (item: ProjectionMenuItem) => void;
  readonly storage: () => Storage;
}

interface Gesture { readonly pointer: number; readonly mode: ViewNavigation; readonly start: CameraPose; readonly fov: number; readonly distance: number; readonly pivot: Position3; readonly x: number; readonly y: number; readonly height: number }

/**
 * Camera preview window (addition of 16 December 2026), opened from the header: the chosen camera's image, on air
 * or not, and Blender-like navigation through its view. Drag: orbit, Shift + drag: pan, Ctrl + drag: travelling,
 * wheel: forward/back. The window moves by its title bar (double click: back in place).
 */
export function attachCameraPreview(document: Document, dependencies: CameraPreviewDependencies): () => void {
  const { surface, editor } = dependencies;
  const toggle = document.getElementById('camera-preview-open') as HTMLButtonElement | null;
  const window = document.getElementById('camera-preview');
  if (!toggle || !window) return () => undefined;
  const part = <T extends HTMLElement>(name: string) => window.querySelector<T>(`[data-preview="${name}"]`)!;
  const title = part('title'), select = part<HTMLSelectElement>('camera'), status = part('status'), view = part('view');
  const close = part<HTMLButtonElement>('close'), broadcast = part<HTMLButtonElement>('broadcast'), project = part<HTMLButtonElement>('project'), message = part('message');
  view.title = previewNavigationHint;
  let open = false, gesture: Gesture | null = null, projectItem: ProjectionMenuItem | null = null, note: string | null = null;

  const render = () => {
    const state = dependencies.state(), model = cameraPreviewModel(state);
    title.textContent = model.title;
    const options = model.options.map((option) => `${option.id}`).join(',');
    if (select.dataset.options !== options) {
      select.replaceChildren(...model.options.map((option) => Object.assign(document.createElement('option'), { value: String(option.id), textContent: option.label })));
      select.dataset.options = options;
    }
    select.value = String(state.cameraId);
    status.textContent = model.status; status.dataset.live = String(model.live);
    broadcast.disabled = model.broadcast.disabled; broadcast.title = model.broadcast.reason;
    project.textContent = model.project.label; project.disabled = model.project.disabled; project.title = model.project.reason;
    projectItem = model.project.item;
    message.textContent = model.message || note || ''; message.dataset.state = model.error ? 'error' : 'ready';
    // Pose of the shown camera, to the centimetre: read by the end-to-end tests, never displayed.
    view.dataset.position = editor.selected().pose.position.map((value) => value.toFixed(2)).join(',');
    if (open) surface.setCamera(state.cameraId);
  };
  const rect = (): ViewRect | null => {
    if (!open) return null;
    const box = view.getBoundingClientRect();
    return box.width > 0 && box.height > 0 ? { left: box.left, top: box.top, width: box.width, height: box.height } : null;
  };
  const show = (next: boolean) => {
    open = next;
    window.hidden = !next;
    toggle.setAttribute('aria-expanded', String(next));
    if (!next) { endGesture(true); surface.track(null); surface.setCamera(null); return; }
    surface.track(rect);
    render();
  };

  const endGesture = (cancel: boolean) => {
    if (!gesture) return;
    const pointer = gesture.pointer;
    gesture = null; delete view.dataset.navigation;
    if (view.hasPointerCapture?.(pointer)) view.releasePointerCapture(pointer);
    if (cancel) editor.cancel(); else editor.finish();
  };
  const down = (event: PointerEvent) => {
    // Left or middle button (Blender orbits with the middle one); never moves the window.
    if (event.button !== 0 && event.button !== 1) return;
    event.preventDefault(); event.stopPropagation();
    if (gesture) return;
    note = null;
    const camera = editor.selected();
    try { editor.beginNavigation(); } catch (error) { editor.report(error); return; }
    if (!editor.snapshot().dragging) return;
    const distance = pivotDistance(camera.pose);
    gesture = { pointer: event.pointerId, mode: navigationFor(event), start: camera.pose, fov: camera.fovDegrees, distance, pivot: orbitPivot(camera.pose, distance), x: event.clientX, y: event.clientY, height: view.clientHeight || 1 };
    view.dataset.navigation = gesture.mode;
    try { view.setPointerCapture(event.pointerId); } catch { /* Pointer already released. */ }
  };
  const move = (event: PointerEvent) => {
    if (gesture?.pointer !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    const pose = gesture.mode === 'orbit' ? orbitPose(gesture.start, gesture.pivot, dx, dy)
      : gesture.mode === 'pan' ? panPose(gesture.start, dx, dy, gesture.fov, gesture.height, gesture.distance)
        : travellingPose(gesture.start, dy, gesture.distance);
    // A refused pose cancels the gesture in the editor, which explains why.
    try { editor.preview(pose); } catch { gesture = null; delete view.dataset.navigation; }
  };
  const up = (event: PointerEvent) => { if (gesture?.pointer === event.pointerId) endGesture(false); };
  const lost = (event: PointerEvent) => { if (gesture?.pointer === event.pointerId) endGesture(true); };
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    if (gesture || event.deltaY === 0) return;
    try {
      editor.beginNavigation();
      if (!editor.snapshot().dragging) return;
      editor.preview(wheelPose(editor.selected().pose, event.deltaY));
      editor.finish();
    } catch (error) { editor.report(error); }
  };
  // The middle button must not start the browser's auto-scroll.
  const auxiliary = (event: MouseEvent) => { if (event.button === 1) event.preventDefault(); };

  const flip = () => show(!open);
  const onClose = () => show(false);
  const onSelect = () => { const id = Number(select.value); if (Number.isInteger(id)) dependencies.select(id); };
  const onBroadcast = () => { note = null; void dependencies.broadcast().catch((error: unknown) => { note = error instanceof Error ? error.message : 'Diffusion impossible.'; render(); }); };
  const onProject = () => { if (projectItem) dependencies.project(projectItem); };
  toggle.addEventListener('click', flip);
  close.addEventListener('click', onClose);
  select.addEventListener('change', onSelect);
  broadcast.addEventListener('click', onBroadcast);
  project.addEventListener('click', onProject);
  view.addEventListener('pointerdown', down);
  view.addEventListener('pointermove', move);
  view.addEventListener('pointerup', up);
  view.addEventListener('pointercancel', lost);
  view.addEventListener('lostpointercapture', lost);
  view.addEventListener('wheel', wheel, { passive: false });
  view.addEventListener('mousedown', auxiliary);
  const unsubscribe = dependencies.subscribe.map((subscribe) => subscribe(() => { if (open) render(); }));
  const detachDrag = attachDraggablePanel(window, dependencies.storage, cameraPreviewStorageKey);
  show(false);
  return () => {
    show(false);
    unsubscribe.forEach((remove) => remove());
    detachDrag();
    toggle.removeEventListener('click', flip);
    close.removeEventListener('click', onClose);
    select.removeEventListener('change', onSelect);
    broadcast.removeEventListener('click', onBroadcast);
    project.removeEventListener('click', onProject);
    view.removeEventListener('pointerdown', down);
    view.removeEventListener('pointermove', move);
    view.removeEventListener('pointerup', up);
    view.removeEventListener('pointercancel', lost);
    view.removeEventListener('lostpointercapture', lost);
    view.removeEventListener('wheel', wheel);
    view.removeEventListener('mousedown', auxiliary);
  };
}
