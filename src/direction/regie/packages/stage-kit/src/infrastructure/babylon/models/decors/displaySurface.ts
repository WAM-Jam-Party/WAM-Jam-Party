import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

/** Explicit surface reference; consumers never find a screen through arbitrary mesh names. */
export interface DecorDisplay {
  id: string;
  kind: 'flat' | 'cylindrical';
  mesh: Mesh;
  overlays: readonly AbstractMesh[];
}
