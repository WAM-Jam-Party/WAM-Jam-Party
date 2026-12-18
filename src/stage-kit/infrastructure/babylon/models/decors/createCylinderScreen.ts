import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { markNavigation } from '../navigation';

/** Outdoor wraparound display. Dark inner lining and end frames reveal its thickness. */
export function createCylinderScreen(scene: Scene, root: TransformNode, primary: StandardMaterial, dark: StandardMaterial) {
  const cylinder = (suffix: string, diameter: number, height: number, material: StandardMaterial, sideOrientation = Mesh.FRONTSIDE, cap = 0) => {
    const mesh = CreateCylinder(root.name + '-' + suffix, { height, diameter, tessellation: 32, cap, sideOrientation }, scene);
    mesh.parent = root; mesh.material = material;
    return mesh;
  };
  const surface=cylinder('surface', 6, 4, primary);
  cylinder('inner-lining', 5.84, 4, dark, Mesh.BACKSIDE);
  for (const y of [-2, 2]) cylinder('rim-' + y, 6.12, .09, dark, Mesh.FRONTSIDE, Mesh.CAP_ALL).position.y = y;
  primary.disableLighting = false; primary.backFaceCulling = true;
  primary.specularColor.setAll(.18); primary.specularPower = 48;
  const collider = cylinder('collision', 6, 4, dark, Mesh.FRONTSIDE, Mesh.CAP_ALL);
  collider.visibility = 0; collider.isPickable = false; collider.metadata = { xrNavigationHelper: true };
  markNavigation(collider, 'obstacle');
  return surface;
}
