import { concertNodeFactory } from '../node3d/subs/stages/ConcertN3D';
import { createConcertGui } from './createConcertGui';
import { concertAssetUrl, loadConcertAsset, CONCERT_CATALOG } from './catalog';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { ConcertDisplayRegistry } from './ConcertDisplayRegistry';

export async function createConcertFactory(entry: typeof CONCERT_CATALOG[number], hostSizeMultiplier: number,
    groundHeight: number, captureMeshes: () => AbstractMesh[], pauseGround: () => () => void = () => () => {}, displays?: ConcertDisplayRegistry) {
    const asset = await loadConcertAsset(concertAssetUrl(entry.file));
    return concertNodeFactory(entry, async context => {
        const release = pauseGround();
        try {
            const gui = createConcertGui(context, asset, hostSizeMultiplier, captureMeshes), dispose = gui.dispose;
            const unregister = displays?.registerConcert(gui);
            gui.dispose = async () => { try { unregister?.(); await dispose(); } finally { release(); } }; return gui;
        } catch (error) { release(); throw error; }
    }, groundHeight);
}
