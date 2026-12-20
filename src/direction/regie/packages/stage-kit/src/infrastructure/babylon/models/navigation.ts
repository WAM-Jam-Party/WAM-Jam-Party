import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

/** Runtime geometry semantics, independent of any XR session or exported document. */
export type NavigationRole = 'walkable' | 'obstacle';
export function markNavigation<T extends AbstractMesh>(mesh: T, role: NavigationRole): T {
  mesh.metadata = { ...mesh.metadata, navigation: role };
  return mesh;
}
export function navigationRole(mesh: AbstractMesh): NavigationRole | undefined {
  const role: unknown = mesh.metadata?.navigation;
  return role === 'walkable' || role === 'obstacle' ? role : undefined;
}
