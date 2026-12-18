import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {BoundingInfo} from '@babylonjs/core/Culling/boundingInfo';
import {Vector3} from '@babylonjs/core/Maths/math.vector';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';

export function createModelGroup(scene: Scene, name: string, meshRoot=false) {
  const root = meshRoot?new Mesh(name,scene):new TransformNode(name, scene);
  if(root instanceof Mesh){root.isPickable=false;root.setBoundingInfo(new BoundingInfo(Vector3.Zero(),Vector3.Zero()));}
  const materials: StandardMaterial[] = [];
  const textures: BaseTexture[] = [];
  let disposed = false;
  return {
    root,
    material(label: string, color: string, emissive = false) {
      const material = new StandardMaterial(`${name}-${label}`, scene);
      material.diffuseColor = Color3.FromHexString(color);
      material.specularColor.setAll(0.12);
      material.maxSimultaneousLights=6;
      if (emissive) {
        material.disableLighting = true;
        material.emissiveColor = material.diffuseColor;
        material.metadata={concertGlow:true};
      }
      materials.push(material);
      return material;
    },
    ownTexture<T extends BaseTexture>(texture: T): T { textures.push(texture); return texture; },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.dispose(false, false);
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
    },
  };
}
