import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Scene } from '@babylonjs/core/scene';
import { getStageLayout } from './domain/decors/stagePresets';
import { createStage } from './infrastructure/babylon/models/stage/createStage';
import { createBand } from './infrastructure/babylon/models/musicians/createBand';
import { createDecorAudience } from './infrastructure/babylon/models/audience/createDecorAudience';
import { createDecorObject } from './infrastructure/babylon/models/decors/createDecorObject';
import { mergeStaticDecor } from './infrastructure/babylon/models/decors/mergeStaticDecor';
import { validateStageAsset } from './stageAsset';
import type { StageAsset } from './stageAsset';
import { createSurfaceTexture } from './infrastructure/babylon/models/decors/surfaceTexture';
import {HemisphericLight} from '@babylonjs/core/Lights/hemisphericLight';
import {DirectionalLight} from '@babylonjs/core/Lights/directionalLight';
import {Vector3} from '@babylonjs/core/Maths/math.vector';
import {environmentOf,environmentPalette} from './domain/decors/environmentDefinition';
import type { DecorObject } from './domain/decors/decorDocument';
import type { DecorDisplay } from './infrastructure/babylon/models/decors/displaySurface';

/** Builds meters, Y up, origin at the center of the deck on ground level.
 * Owns its meshes/materials/lights, never the host engine/camera/world floor. */
export function renderStageAsset(scene: Scene, value: StageAsset,options:{lighting?:boolean;retainBarriers?:boolean}={}) {
  const asset = validateStageAsset(value);
  const root = new TransformNode('wam-stage-' + asset.name, scene);
  const content = new TransformNode('stage-content', scene);
  content.parent = root;
  content.position.fromArray(asset.origin??[0,0,10]).scaleInPlace(-1);
  const owned: { dispose(): void }[] = [];
  let disposed = false;
  const displays: { object: DecorObject; display: DecorDisplay }[] = [];
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    owned.reverse().forEach(item => item.dispose());
    root.dispose();
  };
  try {
    const palette=environmentPalette(environmentOf(asset.content.environment).mode),brightness=environmentOf(asset.content.environment).brightness;
    const modelLights=[];
    if(options.lighting!==false){
      const fill=new HemisphericLight('stage-local-fill',Vector3.Up(),scene);fill.parent=root;
      fill.intensity=palette.hemisphere*brightness;fill.diffuse=Color3.FromHexString(palette.ambient);fill.groundColor=Color3.FromHexString(palette.bounce);
      const key=new DirectionalLight('stage-local-key',new Vector3(.3,-1,.3),scene);key.parent=root;key.intensity=palette.key*brightness;key.diffuse=Color3.FromHexString(palette.sun);
      owned.push(fill,key);modelLights.push(fill,key);
    }
    const layout = getStageLayout(asset.content.preset);
    if(asset.version===1||asset.include.stage) {
    const stage = createStage(scene, layout);
    owned.push(stage);
    for (const mesh of stage.root.getChildMeshes()) {
      if (mesh.name === 'festival-ground' || (!options.retainBarriers && mesh.name.startsWith('barrier-'))) mesh.dispose();
    }
    // Find through this root, not a global material name (several stages can coexist).
    for (const mesh of stage.root.getChildMeshes()) {
      if (mesh.material instanceof StandardMaterial && mesh.material.name === 'stage-deck') {
        mesh.material.diffuseColor = Color3.FromHexString(asset.content.floor === 'wood' ? '#8e6747' : '#3a424e');
        createSurfaceTexture(scene,mesh.material,id=>asset.content.textures?.find(t=>t.id===id),texture=>stage.ownTexture(texture))(asset.content.floorTextureId,[4,3]);
        break;
      }
    }
    mergeStaticDecor(stage.root);
    stage.root.parent = content;
    }
    if (asset.include.performers) {
      const band = createBand(scene, layout); owned.push(band);
      mergeStaticDecor(band.root); band.root.parent = content;
    }
    if (asset.include.audience) {
      const audience = createDecorAudience(scene,asset.content.audience,layout); owned.push(audience); audience.root.parent = content;
    }
    for (const definition of asset.content.objects) {
      const object = createDecorObject(scene, definition,asset.content.textures);
      owned.push(object); object.root.parent = content;
      if (object.display) displays.push({ object: definition, display: object.display });
    }
    root.computeWorldMatrix(true);
    const meshes = root.getChildMeshes().filter(mesh => !mesh.name.endsWith('-beam') && mesh.isVisible);
    meshes.forEach(mesh => mesh.computeWorldMatrix(true));
    modelLights.forEach(light=>{light.includedOnlyMeshes=meshes;});
    return { root, meshes, displays, dispose };
  } catch (error) { dispose(); throw error; }
}
