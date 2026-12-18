import { assertCameraId, cloneCamera, defaultCameraCount, isDefaultCamera, maxCameraCount, validateCamera } from './cameraDefinition';
import type { CameraDefinition, CameraId, CameraPose, Position3 } from './cameraDefinition';
import { addedCamera } from './cameraPlacement';

export interface CameraSnapshot {
  selectedId: CameraId;
  aidsVisible: boolean;
  /** Existing cameras, in increasing number. */
  cameras: CameraDefinition[];
}

export class CameraRegistry {
  private readonly presets = new Map<CameraId, CameraDefinition>();
  private readonly cameras = new Map<CameraId, CameraDefinition>();
  private readonly listeners = new Set<(snapshot: CameraSnapshot) => void>();
  private selectedId: CameraId = 1;
  private aidsVisible = true;

  constructor(definitions: readonly CameraDefinition[]) {
    if (definitions.length !== defaultCameraCount) throw new Error('Neuf caméras sont requises.');
    for (const definition of definitions) {
      validateCamera(definition);
      if (!isDefaultCamera(definition.id)) throw new Error('Les caméras de départ sont numérotées de 1 à 9.');
      if (this.cameras.has(definition.id)) throw new Error('Identifiant caméra dupliqué.');
      this.presets.set(definition.id, cloneCamera(definition));
      this.cameras.set(definition.id, cloneCamera(definition));
    }
  }

  snapshot(): CameraSnapshot {
    const cameras = [...this.cameras.values()].sort((a, b) => a.id - b.id).map(cloneCamera);
    return { selectedId: this.selectedId, aidsVisible: this.aidsVisible, cameras };
  }

  has(id: number): boolean { return this.cameras.has(id); }

  /** One camera, as a copy, or null when it does not exist (cheaper than a snapshot, e.g. at every frame). */
  camera(id: number): CameraDefinition | null {
    const definition = this.cameras.get(id);
    return definition ? cloneCamera(definition) : null;
  }

  select(id: number): void {
    this.assertKnown(id);
    if (id === this.selectedId) return;
    this.selectedId = id;
    this.emit();
  }

  /**
   * Click on a camera in the scene (16 December 2026): another camera is selected with its frame shown; a second
   * click on the selected camera hides or shows its frame again, without the AIDES key.
   */
  pick(id: number): void {
    this.assertKnown(id);
    if (id === this.selectedId) { this.setAidsVisible(!this.aidsVisible); return; }
    this.selectedId = id;
    this.aidsVisible = true;
    this.emit();
  }

  setAidsVisible(visible: boolean): void {
    if (visible === this.aidsVisible) return;
    this.aidsVisible = visible;
    this.emit();
  }

  updatePose(id: number, pose: CameraPose): void {
    this.assertKnown(id);
    const definition = { ...this.cameras.get(id)!, pose };
    validateCamera(definition);
    this.cameras.set(id, cloneCamera(definition));
    this.emit();
  }

  updateCamera(definition: CameraDefinition): void {
    validateCamera(definition);
    this.assertKnown(definition.id);
    this.cameras.set(definition.id, cloneCamera(definition));
    this.emit();
  }

  resetSelected(): void {
    this.cameras.set(this.selectedId, cloneCamera(this.presets.get(this.selectedId)!));
    this.emit();
  }

  /** Smallest free number (1…18) for the next added camera, or null when the maximum is reached. */
  nextFreeId(): CameraId | null {
    for (let id = 1; id <= maxCameraCount; id++) if (!this.cameras.has(id)) return id;
    return null;
  }

  /**
   * Adds a camera at `position` with a neutral orientation, and selects it so that it can be framed at once.
   * Its starting view becomes its RÉINITIALISER preset.
   */
  addCamera(position: Position3): CameraDefinition {
    const id = this.nextFreeId();
    if (id === null) throw new Error(`${maxCameraCount} caméras au maximum.`);
    const definition = addedCamera(id, position);
    this.presets.set(id, cloneCamera(definition));
    this.cameras.set(id, cloneCamera(definition));
    this.selectedId = id;
    this.emit();
    return cloneCamera(definition);
  }

  /**
   * Removes any camera, as long as one remains. A selected camera first hands the selection to the smallest other
   * number (one notification), so that its aids leave the camera before it disappears (second notification).
   */
  removeCamera(id: number): void {
    this.assertKnown(id);
    if (this.cameras.size === 1) throw new Error('Garder au moins une caméra.');
    if (this.selectedId === id) { this.selectedId = [...this.cameras.keys()].filter((other) => other !== id).sort((a, b) => a - b)[0]; this.emit(); }
    this.cameras.delete(id);
    this.presets.delete(id);
    this.emit();
  }

  subscribe(listener: (snapshot: CameraSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => { this.listeners.delete(listener); };
  }

  private assertKnown(id: number): void {
    assertCameraId(id);
    if (!this.cameras.has(id)) throw new Error(`Caméra C${id} inexistante.`);
  }

  private emit(): void { this.listeners.forEach((listener) => listener(this.snapshot())); }
}
