import { renderStageAsset, type StageAsset } from '@aya/stage-kit';
import type { Node3DGUIContext } from '../node3d/Node3DGUIContext';
import { normalizeStageGui } from './normalizeStageGui';

export function createStageGui(context: Node3DGUIContext, asset: StageAsset, hostSizeMultiplier: number) {
    return normalizeStageGui(context, renderStageAsset(context.scene, asset, { lighting: false }), hostSizeMultiplier);
}
