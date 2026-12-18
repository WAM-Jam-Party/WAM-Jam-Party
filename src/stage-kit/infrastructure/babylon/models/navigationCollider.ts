import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Scene } from '@babylonjs/core/scene';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Point3 } from '../../../domain/concert/bandLayout';
import { markNavigation } from './navigation';

/** Closed, invisible volume: landing inside a person must not depend on thin visual parts. */
export function createNavigationCollider(scene: Scene, parent: TransformNode, name: string, size: Point3, position: Point3) {
  const mesh = CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
  mesh.parent = parent; mesh.position.set(...position); mesh.visibility = 0; mesh.isPickable = false;
  mesh.metadata = { xrNavigationHelper: true };
  return markNavigation(mesh, 'obstacle');
}
