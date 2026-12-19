import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Scene } from '@babylonjs/core/scene';
import { createWamCameraFeed } from '../DirectionScreens.ts';
import { previewSurfacePlacement } from '../regie/src/domain/rendering/previewSurface.ts';
import type { ViewRect } from '../regie/src/domain/rendering/previewSurface.ts';

export const cameraPreviewSize = Object.freeze({ width: 960, height: 540 });
/** Drawn after the scene and the director panel (group 1), its depth cleared. */
export const cameraPreviewGroup = 2;

/**
 * WAM's copy of the VirtualCam director's `createCameraPreview`, changed in two places (marked WAM): the preview
 * films the world of WAM, as the screens do, where the director's own version films only its concert's meshes; and
 * it stands in front of whichever camera the director looks through (the régie view or the player's), read anew at
 * every frame, where the director has only one.
 *
 * Camera preview (addition of 16 December 2026): one off-air feed of the chosen capture camera, shown on a plane in
 * front of the observer exactly behind the HTML window's video area. Rendered only while the window is open.
 */
export function createCameraPreview(scene: Scene, viewer: () => Camera, cameraOf: (id: number) => Camera | undefined) {
  const engine = scene.getEngine();
  let observer = viewer(); // WAM
  let id: number | null = null, rectOf: (() => ViewRect | null) | null = null, disposed = false;
  const first = cameraOf(1) ?? observer;
  const feed = createWamCameraFeed(scene, first, cameraPreviewSize); // WAM
  feed.setRenderingEnabled(false);
  // Shown only once opened: a closed preview never waits for its first image.
  void feed.ready.catch(() => undefined);
  const surface = CreatePlane('camera-preview-surface', { size: 1 }, scene);
  surface.parent = observer; surface.isPickable = false; surface.layerMask = 2; surface.renderingGroupId = cameraPreviewGroup;
  // Never filmed by the capture cameras, the screens or the projection.
  surface.metadata = { category: 'camera-preview' };
  const material = new StandardMaterial('camera-preview-material', scene);
  material.disableLighting = true; material.diffuseColor = Color3.Black(); material.emissiveColor = Color3.Black(); material.emissiveTexture = feed.texture;
  surface.material = material;
  surface.setEnabled(false);
  const update = () => {
    observer = viewer(); if (surface.parent !== observer) surface.parent = observer; // WAM
    const camera = id === null ? undefined : cameraOf(id), rect = rectOf?.() ?? null;
    const shown = !!rect && !!camera;
    if (camera && feed.texture.activeCamera !== camera) feed.texture.activeCamera = camera;
    feed.setRenderingEnabled(shown); surface.setEnabled(shown);
    if (!shown) return;
    const box = engine.getRenderingCanvas()?.getBoundingClientRect();
    const canvas = box ? { left: box.left, top: box.top, width: box.width, height: box.height } : { left: 0, top: 0, width: engine.getRenderWidth(), height: engine.getRenderHeight() };
    const placed = previewSurfacePlacement(rect, canvas, observer.fov);
    if (!placed) { surface.setEnabled(false); return; }
    surface.position.set(...placed.position); surface.scaling.set(placed.width, placed.height, 1);
  };
  const frame = scene.onBeforeRenderObservable.add(update);
  return {
    texture: feed.texture,
    /** Camera shown; null hides the preview. */
    setCamera(next: number | null) { if (!disposed) { id = next; update(); } },
    /** Screen rectangle of the HTML video area (CSS pixels, viewport origin), read every frame; null hides the preview. */
    track(next: (() => ViewRect | null) | null) { if (!disposed) { rectOf = next; update(); } },
    visible: () => surface.isEnabled(),
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.onBeforeRenderObservable.remove(frame);
      material.emissiveTexture = null;
      surface.dispose(); material.dispose(); feed.dispose();
    },
  };
}
