import { stageNodeFactory } from '../node3d/subs/stages/StageN3D';
import { createStageGui } from './createStageGui';
import { loadStageAsset, stageAssetUrl, STAGE_CATALOG } from './catalog';
import type { ConcertDisplayRegistry } from '../concerts/ConcertDisplayRegistry';

export async function createStageFactory(entry: typeof STAGE_CATALOG[number], hostSizeMultiplier: number, groundHeight?: number, registry?: ConcertDisplayRegistry) {
    const asset = await loadStageAsset(stageAssetUrl(entry.file));
    return stageNodeFactory(entry, async context => {
        const gui = createStageGui(context, asset, hostSizeMultiplier), dispose = gui.dispose;
        const detach = registry?.registerDisplays(gui.displays, () => { gui.root.computeWorldMatrix(true); return gui.root.getAbsolutePosition().asArray(); });
        gui.dispose = async () => { detach?.(); await dispose(); }; return gui;
    }, groundHeight);
}
