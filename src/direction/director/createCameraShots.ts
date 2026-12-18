import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { CameraDefinition } from '../regie/src/domain/cameras/cameraDefinition.ts';
import { concertLayer } from '../regie/src/infrastructure/babylon/cameras/createCaptureCameras.ts';
import type { Scene } from '@babylonjs/core/scene';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { isFilmedInWam } from '../DirectionView.ts';

/** Size of the still used by the effect gallery thumbnails (16:9, light JPEG). */
export const shotSize = { width: 256, height: 144 } as const;
/** Frames to wait for the materials of the still before giving up. */
const readyFrames = 120;

/**
 * WAM's copy of the VirtualCam director's `createCameraShots`, changed in two places only (marked WAM): a still
 * films the world of WAM, as the screens do, and the camera of the movement stills stands in the director's
 * stage, which WAM turns and moves. The director's own version films only its concert's meshes.
 *
 * Still images of the numbered cameras for the effect gallery. Each request owns one temporary render target
 * with the same filmable list as the live feeds (no panel, aids or video surfaces), rendered once after the
 * current frame, read back, then released. Unlike BabylonJS screenshot tools, it never re-runs scene.render(),
 * so the frame observers (feeds, transitions, projection) are not triggered twice. Nothing runs between requests.
 */
export function createCameraShots(scene: Scene, cameraOf: (id: number) => Camera | undefined, stage: TransformNode) {
  const afterFrame = () => new Promise<void>((resolve) => { scene.onAfterRenderObservable.addOnce(() => resolve()); });
  const shoot = async (camera: Camera, name: string): Promise<string> => {
      const texture = new RenderTargetTexture(`gallery-shot-${name}`, { ...shotSize }, scene, { generateMipMaps: false, generateDepthBuffer: true });
      try {
        texture.activeCamera = camera;
        texture.renderParticles = false;
        texture.renderSprites = false;
        texture.clearColor = scene.clearColor.clone();
        texture.renderList = scene.meshes.filter((mesh) => isFilmedInWam(mesh.metadata)); // WAM
        let rendered = false;
        for (let frame = 0; frame < readyFrames && !rendered; frame++) {
          await afterFrame();
          if (texture.isReadyForRendering()) { texture.render(); rendered = true; }
        }
        if (!rendered) throw new Error(`Image de ${name} non prête.`);
        const pixels = await texture.readPixels();
        if (!pixels) throw new Error(`Lecture de l’image de ${name} impossible.`);
        return toJpeg(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
      } finally { texture.dispose(); }
  };
  return {
    async capture(id: number): Promise<string> {
      const camera = cameraOf(id);
      if (!camera) throw new Error(`Caméra C${id} indisponible.`);
      return shoot(camera, `C${id}`);
    },
    /**
     * Stills of views that no capture camera holds (recorded movement previews): one temporary camera, moved from
     * view to view, released at the end. The capture cameras themselves never move.
     */
    async captureViews(views: readonly Pick<CameraDefinition, 'pose' | 'fovDegrees'>[], range: { near: number; far: number } = { near: 0.1, far: 200 }): Promise<string[]> {
      const camera = new FreeCamera('movement-preview-camera', Vector3.Zero(), scene, false);
      camera.inputs.clear(); camera.fovMode = Camera.FOVMODE_VERTICAL_FIXED; camera.layerMask = concertLayer;
      camera.minZ = range.near; camera.maxZ = range.far;
      camera.parent = stage; // WAM
      try {
        const stills: string[] = [];
        for (const [index, view] of views.entries()) {
          camera.position.set(...view.pose.position);
          camera.rotationQuaternion = Quaternion.FromArray(view.pose.rotation);
          camera.fov = view.fovDegrees * Math.PI / 180;
          stills.push(await shoot(camera, `mouvement-${index + 1}`));
        }
        return stills;
      } finally { camera.dispose(); }
    },
  };
}

/** RGBA rows read bottom-up from WebGL, written top-down into a small JPEG data URL. */
function toJpeg(rgba: Uint8Array): string {
  const { width, height } = shotSize;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D indisponible.');
  const image = context.createImageData(width, height), row = width * 4;
  for (let y = 0; y < height; y++) image.data.set(rgba.subarray((height - 1 - y) * row, (height - y) * row), y * row);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.8);
}
