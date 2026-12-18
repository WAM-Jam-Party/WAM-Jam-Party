import type { ProjectionSession } from '../../domain/projection/projectionSession';
import type { ProjectionSource } from '../../domain/projection/projectionSource';
import { projectCameraItem, stopProjectionItem } from './projectionMenuModel';

/**
 * Right-click menu of the 3D scene (additions of 14 December 2026): project what a camera sees (C1 excepted),
 * remove a camera, add a camera at the clicked place. A refused command stays greyed; its reason is only a tooltip.
 */
export type SceneMenuAction = 'project' | 'stop' | 'add-camera' | 'remove-camera';
export interface SceneMenuItem {
  readonly action: SceneMenuAction | null;
  readonly label: string;
  /** Reason of a refused command (tooltip). */
  readonly hint: string | null;
  readonly disabled: boolean;
  readonly target: ProjectionSource | null;
  readonly cameraId: number | null;
}
export interface SceneMenu { readonly items: readonly SceneMenuItem[] }
/** What lies under the pointer: camera cases (nearest first), then whether a camera can stand there. */
export interface ScenePointing {
  readonly cameras: readonly { readonly id: number }[];
  /** A camera can be added here (any surface of the concert, or the open sky); false behind the 3D panel. */
  readonly placeable: boolean;
}
export interface SceneMenuState {
  readonly session: ProjectionSession;
  readonly source: ProjectionSource;
  readonly additionRefusal: string | null;
  readonly removalRefusal: (id: number) => string | null;
}

const item = (action: SceneMenuAction | null, label: string, refusal: string | null = null, extra: Partial<SceneMenuItem> = {}): SceneMenuItem =>
  ({ action, label, hint: refusal, disabled: refusal !== null || action === null, target: null, cameraId: null, ...extra });

export function sceneMenu(pointing: ScenePointing, state: SceneMenuState): SceneMenu {
  const items: SceneMenuItem[] = [];
  for (const camera of pointing.cameras) {
    const project = projectCameraItem(camera.id, state);
    if (project) items.push({ action: project.action, label: project.label, hint: null, disabled: project.disabled, target: project.target, cameraId: camera.id });
    items.push(item('remove-camera', `Supprimer C${camera.id}`, state.removalRefusal(camera.id), { cameraId: camera.id }));
  }
  if (pointing.placeable) items.push(item('add-camera', 'Ajouter une caméra ici', state.additionRefusal));
  const stop = stopProjectionItem(state.session);
  if (stop) items.push(item('stop', stop.label));
  return Object.freeze({ items: Object.freeze(items) });
}
