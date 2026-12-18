// Separate tool build only; no thumbnail engine in the production application.
import { Engine } from '@babylonjs/core/Engines/engine';
import { captureStageThumbnail } from '../../src/stage-kit/browser/captureThumbnail';
import type { StageAsset } from '../../src/stage-kit';
export async function thumbnail(asset: StageAsset) {
    const canvas = document.createElement('canvas'); document.body.appendChild(canvas);
    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
    try { return await captureStageThumbnail(engine, asset); }
    finally { engine.dispose(); canvas.remove(); }
}
