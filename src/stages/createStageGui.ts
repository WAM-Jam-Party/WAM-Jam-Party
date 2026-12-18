import { renderStageAsset, type StageAsset } from '@aya/stage-kit';
import type { Node3DGUIContext } from '../node3d/Node3DGUIContext';
import { normalizeStageGui } from './normalizeStageGui';
import { uprightFrame } from './constrainFrame';
import type { Node3DFrame } from '../node3d/Node3DHandle';

export function createStageGui(context: Node3DGUIContext, asset: StageAsset, hostSizeMultiplier: number) {
    const rendered = renderStageAsset(context.scene, asset, { lighting: false });
    const gui = normalizeStageGui(context, rendered, hostSizeMultiplier);
    return { ...gui, displays: rendered.displays, groundedFrame(frame: Node3DFrame, groundHeight: number) {
        return uprightFrame(context.babylon, frame, groundHeight + (gui.center.y + (asset.origin?.[1] ?? 0)) * frame.scale);
    } };
}
