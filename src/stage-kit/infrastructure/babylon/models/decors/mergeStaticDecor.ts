import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Material } from '@babylonjs/core/Materials/material';
import { navigationRole } from '../navigation';
import type { NavigationRole } from '../navigation';
/** Bake geometry relative to its owner, so moving/scaling that owner remains possible. */
export function mergeStaticDecor(root: TransformNode): void {
 const relative=Matrix.Invert(root.computeWorldMatrix(true));
 const groups=new Map<Material,Map<NavigationRole | undefined,Mesh[]>>();
 for(const mesh of root.getChildMeshes()) {
  if(!(mesh instanceof Mesh)||!mesh.material||mesh.getTotalVertices()===0||mesh.metadata?.xrNavigationHelper||navigationRole(mesh)==='walkable')continue;
  mesh.computeWorldMatrix(true);
  const roles=groups.get(mesh.material)??new Map<NavigationRole | undefined,Mesh[]>();
  const role=navigationRole(mesh),group=roles.get(role)??[];group.push(mesh);roles.set(role,group);groups.set(mesh.material,roles);
 }
 for(const roles of groups.values())for(const meshes of roles.values())if(meshes.length>1) {
  const metadata={...meshes[0].metadata};
  const merged=Mesh.MergeMeshes(meshes,true,true);
  if(merged){merged.bakeTransformIntoVertices(relative);merged.parent=root;merged.isPickable=false;merged.metadata=metadata;}
 }
}
