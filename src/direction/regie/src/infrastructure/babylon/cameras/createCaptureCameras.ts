import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
import type { CameraDefinition, CameraId } from '../../../domain/cameras/cameraDefinition';
import type { CameraRegistry } from '../../../domain/cameras/cameraRegistry';
import { degreesToRadians } from '../../../domain/cameras/cameraEditing';
import { frustumSegments } from '../../../domain/cameras/frustumSegments';
import { createModelGroup } from '../models/modelGroup';
import { cameraLabel } from '../ui/cameraLabel';

export const concertLayer = 1;
export const cameraHelperLayer = 2;

export interface CaptureRig {
  root: TransformNode; camera: FreeCamera; body: Mesh; label: Mesh; texture: RawTexture; labelMaterial: StandardMaterial; selected: boolean;
}

/**
 * Owner of the capture cameras' rigs (camera, case and « Cn » label). Since 14 December 2026 the rigs follow the
 * registry: a camera added with a right click gets its rig, a removed one has its rig and label released. The
 * `rigs` map is shared with the renderer, which looks cameras up when it creates a feed.
 */
export function createCaptureCameras(scene: Scene, registry: CameraRegistry) {
  const group = createModelGroup(scene, 'capture-cameras');
  const shell = group.material('shell', '#477685');
  const selectedShell = group.material('selected', '#dc9b33', true);
  const lensMaterial = group.material('lens', '#10232f');
  const handleMaterial = group.material('handle', '#a8b7c2');
  const rigs = new Map<CameraId, CaptureRig>();

  const createRig = (definition: CameraDefinition): CaptureRig => {
    const { id } = definition;
    const root = new TransformNode(`camera-rig-${id}`, scene);
    root.parent = group.root;
    const camera = new FreeCamera(`capture-camera-${id}`, Vector3.Zero(), scene);
    camera.inputs.clear();
    camera.parent = root;
    camera.rotationQuaternion = Quaternion.Identity();
    camera.fovMode = Camera.FOVMODE_VERTICAL_FIXED;
    camera.layerMask = concertLayer;
    const body = CreateBox(`camera-${id}-body`, { width: 0.8, height: 0.55, depth: 0.9 }, scene);
    body.parent = root;
    body.material = shell;
    const lens = CreateCylinder(`camera-${id}-lens`, { diameter: 0.4, height: 0.45, tessellation: 16 }, scene);
    lens.parent = root;
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.62;
    lens.material = lensMaterial;
    const handle = CreateBox(`camera-${id}-handle`, { width: 0.12, height: 0.15, depth: 0.55 }, scene);
    handle.parent = root;
    handle.position.y = 0.35;
    handle.material = handleMaterial;
    const label = CreatePlane(`camera-${id}-label`, { width: 1.4, height: 0.7 }, scene);
    label.parent = group.root;
    label.billboardMode = Mesh.BILLBOARDMODE_ALL;
    // Owned by the rig, released with it (same settings as the group's emissive materials).
    const labelMaterial = new StandardMaterial(`capture-cameras-label-${id}`, scene);
    labelMaterial.disableLighting = true;
    labelMaterial.specularColor.setAll(0.12);
    labelMaterial.diffuseColor = Color3.Black();
    labelMaterial.emissiveColor = Color3.Black();
    labelMaterial.backFaceCulling = false;
    const texture = RawTexture.CreateRGBATexture(cameraLabel(id, false), 128, 64, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
    texture.name = `camera-${id}-label-texture`;
    labelMaterial.emissiveTexture = texture;
    label.material = labelMaterial;
    for (const mesh of [body, lens, handle, label]) {
      mesh.layerMask = cameraHelperLayer;
      mesh.metadata = { category: 'camera-helper', cameraId: id };
      mesh.isPickable = true;
    }
    return { root, camera, body, label, texture, labelMaterial, selected: false };
  };
  const releaseRig = (rig: CaptureRig) => {
    rig.label.dispose();
    rig.root.dispose(false, false);
    rig.labelMaterial.dispose();
    rig.texture.dispose();
  };

  let frustum: LinesMesh | undefined;
  const unsubscribe = registry.subscribe((snapshot) => {
    // The frustum may hang from a rig about to be released.
    frustum?.dispose(); frustum = undefined;
    const present = new Set(snapshot.cameras.map((definition) => definition.id));
    for (const [id, rig] of rigs) if (!present.has(id)) { rigs.delete(id); releaseRig(rig); }
    for (const definition of snapshot.cameras) {
      let rig = rigs.get(definition.id);
      if (!rig) { rig = createRig(definition); rigs.set(definition.id, rig); }
      rig.root.position.set(...definition.pose.position);
      rig.root.rotationQuaternion = Quaternion.FromArray(definition.pose.rotation);
      rig.root.computeWorldMatrix(true);
      rig.camera.fov = degreesToRadians(definition.fovDegrees);
      rig.camera.minZ = definition.near;
      rig.camera.maxZ = definition.far;
      rig.label.position.copyFrom(rig.root.position).addInPlaceFromFloats(0, 0.95, 0);
      const selected = definition.id === snapshot.selectedId;
      rig.body.material = selected ? selectedShell : shell;
      if (selected !== rig.selected) rig.texture.update(cameraLabel(definition.id, selected));
      rig.selected = selected;
    }
    const selected = snapshot.cameras.find((definition) => definition.id === snapshot.selectedId)!;
    frustum = CreateLineSystem('camera-selection-frustum', {
      lines: frustumSegments(selected.fovDegrees, selected.near).map((line) => line.map((point) => Vector3.FromArray(point))),
    }, scene);
    frustum.parent = rigs.get(snapshot.selectedId)!.root;
    frustum.color = Color3.FromHexString('#f2b64c');
    frustum.layerMask = cameraHelperLayer;
    frustum.isPickable = false;
    frustum.metadata = { category: 'camera-helper', cameraId: snapshot.selectedId };
    frustum.setEnabled(snapshot.aidsVisible);
  });
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    unsubscribe();
    scene.onDisposeObservable.remove(onDispose);
    for (const rig of rigs.values()) { rig.labelMaterial.dispose(); rig.texture.dispose(); }
    group.dispose();
  };
  const onDispose = scene.onDisposeObservable.add(dispose);
  return { root: group.root, rigs, dispose };
}
