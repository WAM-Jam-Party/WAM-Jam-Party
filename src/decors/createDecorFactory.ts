import { renderStageAsset, type StageAsset } from '@aya/stage-kit';
import { normalizeStageGui } from '../stages/normalizeStageGui';
import type { Node3DGUIContext } from '../node3d/Node3DGUIContext';
import type { Node3D, Node3DFactory } from '../node3d/Node3D';
import type { ConcertDisplayRegistry } from '../concerts/ConcertDisplayRegistry';
import { loadDecorAsset, validateCatalogDecor, type DecorCatalogEntry } from './catalog';
import { uprightFrame } from '../stages/constrainFrame';
import { bindFrameConstraint } from '../stages/bindFrameConstraint';
import type { Node3DFrame } from '../node3d/Node3DHandle';

export function createDecorGui(context: Node3DGUIContext, initial: StageAsset, entry: DecorCatalogEntry,
    hostSizeMultiplier: number, registry: ConcertDisplayRegistry) {
    const build = (asset: StageAsset) => {
        const runtime = renderStageAsset(context.scene, asset, { lighting: false });
        return { asset, runtime, normalized: normalizeStageGui(context, runtime, hostSizeMultiplier) };
    };
    let active = build(validateCatalogDecor(initial, entry));
    const root = new context.babylon.TransformNode('aya-decor-instance', context.scene);
    const worldSize = active.normalized.worldSize; active.normalized.root.parent = root;
    const position = () => { root.computeWorldMatrix(true); return root.getAbsolutePosition().asArray(); };
    let detach = registry.registerDisplays(active.runtime.displays, position), disposed = false;
    return {
        root, worldSize,
        get meshes() { return active.normalized.meshes; }, get boundsMesh() { return active.normalized.boundsMesh; },
        getAsset: () => validateCatalogDecor(active.asset, entry),
        uprightFrame: (frame: Node3DFrame) => uprightFrame(context.babylon, frame),
        restore(value: unknown) {
            const asset = validateCatalogDecor(value, entry);
            if (JSON.stringify(asset) === JSON.stringify(active.asset)) return false;
            const next = build(asset); next.normalized.root.parent = root;
            next.normalized.root.scaling.setAll(next.normalized.worldSize / worldSize);
            detach(); const previous = active; active = next; previous.normalized.dispose();
            detach = registry.registerDisplays(active.runtime.displays, position); return true;
        },
        async dispose() { if (disposed) return; disposed = true; detach(); active.normalized.dispose(); root.dispose(); },
    };
}
type DecorGUI = ReturnType<typeof createDecorGui>;
export async function createDecorFactory(entry: DecorCatalogEntry, hostSizeMultiplier: number,
    registry: ConcertDisplayRegistry): Promise<Node3DFactory<DecorGUI, Node3D>> {
    const asset = await loadDecorAsset(entry);
    return { ...entry, tags: ['decor', 'accessory', 'decor-' + entry.category],
        async createGUI(context) { return createDecorGui(context, asset, entry, hostSizeMultiplier, registry); },
        async create(context, gui) {
            context.addToBoundingBox(gui.boundsMesh);
            bindFrameConstraint(context, frame => gui.uprightFrame(frame));
            return {
                getStateKeys() { return ['decor']; },
                async getState(key) { if (key === 'decor') return JSON.parse(JSON.stringify(gui.getAsset())); },
                async setState(key, value) { if (key !== 'decor') return;
                    const previous = gui.boundsMesh;
                    if (gui.restore(value)) { context.addToBoundingBox(gui.boundsMesh); context.removeFromBoundingBox(previous); }
                }, async dispose() {},
            };
        },
    };
}
