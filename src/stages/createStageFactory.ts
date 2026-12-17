import { stageNodeFactory } from '../node3d/subs/stages/StageN3D';
import { createStageGui } from './createStageGui';
import { loadStageAsset, stageAssetUrl, STAGE_CATALOG } from './catalog';

export async function createStageFactory(entry: typeof STAGE_CATALOG[number], hostSizeMultiplier: number) {
    const asset = await loadStageAsset(stageAssetUrl(entry.file));
    return stageNodeFactory(entry, async context => createStageGui(context, asset, hostSizeMultiplier));
}
