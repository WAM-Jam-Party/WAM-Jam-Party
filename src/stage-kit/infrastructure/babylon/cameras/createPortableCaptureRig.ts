import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { Material } from '@babylonjs/core/Materials/material';
import type { CameraDefinition } from '../../../domain/cameras/cameraDefinition';
import { cameraLabel } from '../ui/cameraLabel';

export interface CaptureRig {
  root: TransformNode; camera: FreeCamera; body: Mesh; label: Mesh;
  texture: RawTexture; labelMaterial: StandardMaterial; selected: boolean;
}

/** Camera cases/labels of the existing director, shared with the WAM loader. */
export function createPortableCaptureRig(scene: Scene, parent: TransformNode, definition: CameraDefinition,
  materials: { shell: Material; lens: Material; handle: Material },
  layers = { concert: 1, helper: 2 }): CaptureRig {
  const { id } = definition;
  const root = new TransformNode(`camera-rig-${id}`, scene); root.parent = parent;
  root.position.set(...definition.pose.position); root.rotationQuaternion = Quaternion.FromArray(definition.pose.rotation);
  const camera = new FreeCamera(`capture-camera-${id}`, Vector3.Zero(), scene);
  camera.inputs.clear(); camera.parent = root; camera.rotationQuaternion = Quaternion.Identity();
  camera.fovMode = Camera.FOVMODE_VERTICAL_FIXED; camera.layerMask = layers.concert;
  camera.fov = definition.fovDegrees * Math.PI / 180; camera.minZ = definition.near; camera.maxZ = definition.far;
  const body = CreateBox(`camera-${id}-body`, { width: .8, height: .55, depth: .9 }, scene);
  body.parent = root; body.material = materials.shell;
  const lens = CreateCylinder(`camera-${id}-lens`, { diameter: .4, height: .45, tessellation: 16 }, scene);
  lens.parent = root; lens.rotation.x = Math.PI / 2; lens.position.z = .62; lens.material = materials.lens;
  const handle = CreateBox(`camera-${id}-handle`, { width: .12, height: .15, depth: .55 }, scene);
  handle.parent = root; handle.position.y = .35; handle.material = materials.handle;
  const label = CreatePlane(`camera-${id}-label`, { width: 1.4, height: .7 }, scene);
  label.parent = parent; label.billboardMode = Mesh.BILLBOARDMODE_ALL;
  label.position.copyFrom(root.position).addInPlaceFromFloats(0, .95, 0);
  const labelMaterial = new StandardMaterial(`capture-cameras-label-${id}`, scene);
  labelMaterial.disableLighting = true; labelMaterial.specularColor.setAll(.12);
  labelMaterial.diffuseColor = Color3.Black(); labelMaterial.emissiveColor = Color3.Black(); labelMaterial.backFaceCulling = false;
  const texture = RawTexture.CreateRGBATexture(cameraLabel(id, false), 128, 64, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
  texture.name = `camera-${id}-label-texture`; labelMaterial.emissiveTexture = texture; label.material = labelMaterial;
  for (const mesh of [body, lens, handle, label]) {
    mesh.layerMask = layers.helper; mesh.metadata = { category: 'camera-helper', cameraId: id }; mesh.isPickable = true;
  }
  return { root, camera, body, label, texture, labelMaterial, selected: false };
}

export function disposePortableCaptureRig(rig: CaptureRig): void {
  rig.camera.dispose(); rig.label.dispose(); rig.root.dispose(false, false);
  rig.labelMaterial.dispose(); rig.texture.dispose();
}
