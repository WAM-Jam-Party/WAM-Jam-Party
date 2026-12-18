import { renderConcertEnvironmentAsset, validateConcertEnvironmentAsset, type ConcertEnvironmentAsset, type DecorVideoItem } from '@aya/stage-kit';
import type { Node3DGUIContext } from '../node3d/Node3DGUIContext';
import type { Node3DFrame } from '../node3d/Node3DHandle';
import { normalizeStageGui } from '../stages/normalizeStageGui';
import { createConcertConsole } from './createConcertConsole';
import { uprightFrame } from '../stages/constrainFrame';

/** Host adapter only; geometry, cameras and screen bindings live in the shared library. */
export function createConcertGui(context: Node3DGUIContext, initial: ConcertEnvironmentAsset,
    hostSizeMultiplier: number, captureMeshes?: () => ReturnType<typeof renderConcertEnvironmentAsset>['meshes']) {
    const { babylon: B, scene } = context;
    let terrainBias = 0;
    const build = (asset: ConcertEnvironmentAsset) => {
        const runtime = renderConcertEnvironmentAsset(scene, asset, { captureMeshes });
        runtime.setTerrainDepthBias(terrainBias);
        let consoleView: ReturnType<typeof createConcertConsole> | undefined;
        try {
            consoleView = createConcertConsole(context, runtime, asset.stage.origin ?? [0, 0, 10]);
            const normalized = normalizeStageGui(context, { root: runtime.root,
                meshes: [...runtime.meshes, ...consoleView.meshes],
                dispose() { consoleView!.dispose(); runtime.dispose(); },
            }, hostSizeMultiplier);
            return { runtime, normalized, consoleView, floorOffset: normalized.center.y + (asset.stage.origin?.[1] ?? 0) };
        } catch (error) { consoleView?.dispose(); runtime.dispose(); throw error; }
    };
    let active = build(validateConcertEnvironmentAsset(initial));
    const root = new B.TransformNode('aya-concert-instance', scene);
    const worldSize = active.normalized.worldSize;
    active.normalized.root.parent = root;
    let disposed = false;
    const external = new Map<readonly DecorVideoItem[], () => void>();
    const gui = {
        root, worldSize,
        position: () => { root.computeWorldMatrix(true); return root.getAbsolutePosition().asArray(); },
        setTerrainDepthBias(value: number) { terrainBias = value; active.runtime.setTerrainDepthBias(value); },
        get meshes() { return active.normalized.meshes; },
        get boundsMesh() { return active.normalized.boundsMesh; },
        get controls() { return active.consoleView.controls; },
        getAsset: () => active.runtime.getAsset(),
        feedCount: () => active.runtime.feedCount(),
        attachDisplays(items: readonly DecorVideoItem[]) {
            if (disposed || external.has(items)) return () => {};
            external.set(items, active.runtime.attachDisplays(items));
            return () => { external.get(items)?.(); external.delete(items); };
        },
        onChange: () => {},
        restore(value: unknown) {
            const asset = validateConcertEnvironmentAsset(value);
            const current = active.runtime.getAsset();
            if (JSON.stringify({ ...current, routing: null }) === JSON.stringify({ ...asset, routing: null })) {
                active.runtime.setRouting(asset.routing); active.consoleView.refresh(); return false;
            }
            // Release old capture targets before staging a new configuration;
            // keep the previous geometry available if construction fails.
            active.runtime.setVideoEnabled(false);
            let next: ReturnType<typeof build>;
            try { next = build(asset); } catch (error) { active.runtime.setVideoEnabled(true); throw error; }
            next.normalized.root.parent = root;
            // The Node3D GUI scale is installed once by the host. Compensate for
            // a new authored footprint so replacement still preserves metres.
            next.normalized.root.scaling.setAll(next.normalized.worldSize / worldSize);
            const previous = active; active = next;
            active.consoleView.onChange = () => gui.onChange();
            previous.normalized.dispose();
            for (const items of external.keys()) external.set(items, active.runtime.attachDisplays(items));
            return true;
        },
        groundedFrame(frame: Node3DFrame, groundHeight: number): Partial<Node3DFrame> | null {
            const y = groundHeight + active.floorOffset * frame.scale;
            return uprightFrame(B, frame, y);
        },
        async dispose() { if (disposed) return; disposed = true;
            external.forEach(detach => detach()); external.clear(); active.normalized.dispose(); root.dispose(); },
    };
    active.consoleView.onChange = () => gui.onChange();
    return gui;
}
