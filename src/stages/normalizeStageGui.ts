import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Node3DGUIContext } from '../node3d/Node3DGUIContext';
import type { StageGUI } from '../node3d/subs/stages/StageN3D';

/** Host adapter: one shared reader, the host scene, no engine/camera/locomotion. */
export function normalizeStageGui(context: Node3DGUIContext, rendered: { root: StageGUI['root']; meshes: StageGUI['meshes']; dispose(): void }, hostSizeMultiplier: number): StageGUI & { physicalSize: Vector3; center: Vector3 } {
    if (!(hostSizeMultiplier > 0) || !Number.isFinite(hostSizeMultiplier)) {
        rendered.dispose(); throw new Error('Échelle WAM invalide.');
    }
    const { babylon: B, scene } = context;
    const root = new B.TransformNode('aya-stage-gui', scene);
    try {
        const meshes = rendered.meshes.filter(mesh => mesh.getTotalVertices() > 0);
        if (!meshes.length) throw new Error('La stage ne contient aucun maillage.');
        const minimum = new B.Vector3(Infinity, Infinity, Infinity);
        const maximum = new B.Vector3(-Infinity, -Infinity, -Infinity);
        for (const mesh of meshes) {
            mesh.computeWorldMatrix(true);
            const box = mesh.getBoundingInfo().boundingBox;
            minimum.minimizeInPlace(box.minimumWorld);
            maximum.maximizeInPlace(box.maximumWorld);
        }
        const size = maximum.subtract(minimum);
        const extent = Math.max(size.x, size.y, size.z);
        const center = minimum.add(maximum).scale(.5);
        if (!Number.isFinite(extent) || extent <= 0) throw new Error('Dimensions de stage invalides.');
        // Node3D GUIs occupy a unit cube centred on zero. Undo the host's .2
        // multiplier through worldSize so exported metres remain world metres.
        rendered.root.parent = root;
        rendered.root.position.copyFrom(center.scale(-1 / extent));
        rendered.root.scaling.setAll(1 / extent);
        const boundsMesh = B.MeshBuilder.CreateBox('aya-stage-bounds', {
            width: size.x / extent, height: size.y / extent, depth: size.z / extent,
        }, scene);
        boundsMesh.parent = root;
        boundsMesh.isVisible = false;
        boundsMesh.isPickable = false;
        return {
            root, meshes, boundsMesh, physicalSize: size, center, worldSize: extent / hostSizeMultiplier,
            async dispose() { rendered.dispose(); root.dispose(); },
        };
    } catch (error) {
        rendered.dispose(); root.dispose(); throw error;
    }
}
