import type { Node3D, Node3DFactory, Node3DGUI } from '../../Node3D';
import type { Node3DGUIContext } from '../../Node3DGUIContext';
import type { Node3DContext } from '../../Node3DContext';

export interface StageGUI extends Node3DGUI {
    meshes: Parameters<Node3DContext['addToBoundingBox']>[0][];
    boundsMesh: Parameters<Node3DContext['addToBoundingBox']>[0];
}

/** Context-only node: movement, grabbing and synchronization belong to WAM. */
export function stageNodeFactory(
    metadata: { label: string; description: string },
    createGUI: (context: Node3DGUIContext) => Promise<StageGUI>,
): Node3DFactory<StageGUI, Node3D> {
    return {
        ...metadata, tags: ['decor', 'stage'], createGUI,
        async create(context, gui) {
            // Register once: the native host repositions/rotates its box on every
            // recomputation. Registering each part compounds those transforms.
            context.addToBoundingBox(gui.boundsMesh);
            return {
                async setState() {}, async getState() {},
                getStateKeys() { return []; }, async dispose() {},
            };
        },
    };
}
