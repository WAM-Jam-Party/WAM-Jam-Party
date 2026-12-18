import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';

/** Measure actual geometry in the node's frame, not the AABB of an already rotated AABB. */
export function measureFrameBounds(roots: readonly AbstractMesh[], frame = Matrix.Identity()) {
    const inverse = Matrix.Invert(frame);
    const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
    let found = false;
    const meshes = new Set(roots.flatMap(root => [root, ...root.getChildMeshes()]));
    for (const mesh of meshes) {
        if (mesh.isDisposed() || !mesh.getTotalVertices()) continue;
        mesh.computeWorldMatrix(true);
        for (const corner of mesh.getBoundingInfo().boundingBox.vectorsWorld) {
            const local = Vector3.TransformCoordinates(corner, inverse);
            min.minimizeInPlace(local); max.maximizeInPlace(local); found = true;
        }
    }
    if (!found) return null;
    const center = min.add(max).scale(.5);
    return { size: max.subtract(min), center: Vector3.TransformCoordinates(center, frame) };
}
