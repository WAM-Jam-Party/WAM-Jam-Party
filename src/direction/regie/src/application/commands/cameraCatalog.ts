import { maxCameraCount } from '../../domain/cameras/cameraDefinition';
import type { CameraId, Position3 } from '../../domain/cameras/cameraDefinition';
import type { CameraRegistry } from '../../domain/cameras/cameraRegistry';

export interface CameraCatalogOptions {
  readonly cameras: CameraRegistry;
  /** Concert screens currently showing the camera (validated routes). */
  readonly screensShowing: (id: CameraId) => readonly number[];
  /** Why the camera cannot leave now (passage, test, recording, gesture, preparation), or null. */
  readonly busy: (id: CameraId) => string | null;
  /** Forgets what belonged to a removed camera (its attached effect…). */
  readonly onRemoved?: (id: CameraId) => void;
}
export type CatalogResult = { readonly ok: true; readonly id: CameraId } | { readonly ok: false; readonly reason: string };

/**
 * Adds and removes capture cameras with a right click in the scene (addition of 14 December 2026). Any camera can
 * be removed, C1…C9 included, but never while it is on air or in use, and one camera always remains. Adding selects
 * the new camera; the director then frames it with DÉPLACER, ORIENTER, FOV or VISER LA SCÈNE.
 */
export class CameraCatalog {
  constructor(private readonly options: CameraCatalogOptions) {}

  /** Null when a camera can be added, otherwise the reason (maximum reached). */
  additionRefusal(): string | null {
    return this.options.cameras.nextFreeId() === null ? `${maxCameraCount} caméras au maximum.` : null;
  }

  add(position: Position3): CatalogResult {
    const refusal = this.additionRefusal();
    if (refusal) return { ok: false, reason: refusal };
    try {
      return { ok: true, id: this.options.cameras.addCamera(position).id };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : 'Ajout de caméra impossible.' };
    }
  }

  /** Null when the camera can be removed now, otherwise the reason, in French. */
  removalRefusal(id: CameraId): string | null {
    if (!this.options.cameras.has(id)) return `Caméra C${id} inexistante.`;
    if (this.options.cameras.snapshot().cameras.length === 1) return 'Garder au moins une caméra.';
    if (this.options.screensShowing(id).length) return `C${id} est à l’antenne.`;
    return this.options.busy(id);
  }

  remove(id: CameraId): CatalogResult {
    const refusal = this.removalRefusal(id);
    if (refusal) return { ok: false, reason: refusal };
    this.options.cameras.removeCamera(id);
    this.options.onRemoved?.(id);
    return { ok: true, id };
  }
}
