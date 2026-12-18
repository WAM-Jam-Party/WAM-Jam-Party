import type * as B from "@babylonjs/core";
import { createRoutingRenderer } from "./regie/src/infrastructure/babylon/rendering/createRoutingRenderer.ts";
import { createCameraFeed } from "./regie/src/infrastructure/babylon/rendering/createCameraFeed.ts";
import { watchSceneReadiness } from "./regie/src/infrastructure/babylon/engine/watchSceneReadiness.ts";
import type { createScreens } from "./regie/src/infrastructure/babylon/models/screens/createScreens.ts";
import type { createCaptureCameras } from "./regie/src/infrastructure/babylon/cameras/createCaptureCameras.ts";
import type { TransitionDriver } from "./regie/src/application/ports/transition.ts";
import type { FeedSize } from "./regie/src/domain/rendering/cameraFeed.ts";
import type { DirectionView } from "./DirectionView.ts";
import { isFilmedInWam } from "./DirectionView.ts";

/** A capture camera's feed in WAM: the feed of the VirtualCam director, filming the world (see isFilmedInWam). */
export function createWamCameraFeed(scene: B.Scene, camera: B.Camera, size?: FeedSize) {
    return createCameraFeed(scene, camera, size, isFilmedInWam)
}

export type RoutingRenderer = ReturnType<typeof createRoutingRenderer>

/**
 * The screens of the session as the VirtualCam director drives them, on this participant's computer: its routing
 * renderer (one feed per camera on air, « sans signal » on a black screen, cuts that wait for a ready image) and
 * its transition driver (2D effects, grids, graphic effects, travel), unchanged.
 *
 * Every participant has one. The director's console drives it through the director's commands; everyone else
 * plays on it what the director puts on air (DirectionFollower).
 */
export class DirectionScreens {
    readonly renderer: RoutingRenderer
    readonly driver: TransitionDriver

    constructor(scene: B.Scene, view: DirectionView, document: Document) {
        // The shapes the renderer reads from the director's own screens and cameras, built from WAM's
        const screens = { screens: view.surfaces() } as unknown as ReturnType<typeof createScreens>
        const cameras = {
            root: view.stage,
            rigs: { get: (id: number) => { const camera = view.captureCamera(id); return camera && { camera } } },
        } as unknown as ReturnType<typeof createCaptureCameras>
        this.renderer = createRoutingRenderer(scene, screens, cameras, {
            createFeed: createWamCameraFeed as typeof createCameraFeed,
            waitForPresentation: watchSceneReadiness,
        })
        this.driver = this.renderer.createTransitionDriver(document)
    }

    /** The cameras on air on this computer, for checks. */
    camerasOnAir(): number[] {
        return [...this.renderer.stats().sources].sort((a, b) => a - b)
    }

    dispose(): void {
        this.renderer.dispose()
    }
}
