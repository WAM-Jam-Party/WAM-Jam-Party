import { lookAtRotation } from "../regie/src/domain/cameras/cameraDefinition.ts";
import type { CameraPose, Position3 } from "../regie/src/domain/cameras/cameraDefinition.ts";
import type { CameraRegistry } from "../regie/src/domain/cameras/cameraRegistry.ts";
import { boundedPose } from "../regie/src/domain/cameras/cameraEditing.ts";
import { normalizeAzimuth, projectionLimits } from "../regie/src/domain/projection/projectionFraming.ts";
import { generalSource } from "../regie/src/domain/projection/projectionSource.ts";
import type { FramingSliderActions } from "../regie/src/infrastructure/browser/projection/attachFramingSliders.ts";
import type { FramingSlidersInput } from "../regie/src/application/presentation/framingSlidersModel.ts";
import type { ProjectionController } from "../regie/src/application/commands/projectionController.ts";

/** What « VISER LA SCÈNE » aims at in the VirtualCam director (aimAt): the middle of the musicians. */
export const STAGE_TARGET: Position3 = [0, 3, 10]

const radians = (degrees: number) => degrees * Math.PI / 180
const degrees = (radians: number) => radians * 180 / Math.PI

/** Where `position` stands around `target`, as the projection circle reads the general camera. */
export function aroundTarget(position: Position3, target: Position3 = STAGE_TARGET): { azimuth: number, elevation: number, radius: number } {
    const dx = position[0] - target[0], dy = position[1] - target[1], dz = position[2] - target[2]
    const horizontal = Math.hypot(dx, dz)
    return { azimuth: normalizeAzimuth(degrees(Math.atan2(dx, -dz))), elevation: degrees(Math.atan2(dy, horizontal)), radius: Math.hypot(horizontal, dy) }
}

/** The pose at `azimuth` and `elevation` around `target`, `radius` away, looking at it (projectionPosition). */
export function poseAround(azimuth: number, elevation: number, radius: number, target: Position3 = STAGE_TARGET): CameraPose {
    const horizontal = Math.cos(radians(elevation)) * radius
    const position: Position3 = [
        target[0] + Math.sin(radians(azimuth)) * horizontal,
        target[1] + Math.sin(radians(elevation)) * radius,
        target[2] - Math.cos(radians(azimuth)) * horizontal,
    ]
    const bounded = boundedPose({ position, rotation: [0, 0, 0, 1] })
    return { position: bounded.position, rotation: lookAtRotation(bounded.position, target) }
}

/**
 * The projection circle (ORBITE, HAUTEUR) for any projected source. The VirtualCam director turns it off while a
 * capture camera is projected, as it only frames the general camera; in WAM it then moves the projected camera
 * itself around the stage, looking at the musicians, so that the image the spectators see turns and rises the same
 * way. The camera moves for everyone: the screens showing it follow, as they do when it is dragged.
 *
 * While the general view is projected, everything goes to the projection, unchanged.
 */
export function projectedFraming<T>(
    projection: ProjectionController<T>,
    cameras: CameraRegistry,
    /** Why the camera cannot be moved now (passage, recorded movement), or null. */
    refusal: (id: number) => string | null,
    announce: (message: string, error: boolean) => void,
): FramingSliderActions {
    const projected = () => {
        const source = projection.snapshot().source
        return source.kind === "camera" ? cameras.camera(source.id) : null
    }
    const move = (change: (around: ReturnType<typeof aroundTarget>) => { azimuth: number, elevation: number }) => {
        const camera = projected()
        if (!camera) return
        const reason = refusal(camera.id)
        if (reason) { announce(reason, true); return }
        const around = aroundTarget(camera.pose.position)
        const next = change(around)
        try { cameras.updatePose(camera.id, poseAround(next.azimuth, next.elevation, around.radius)) }
        catch (error) { announce(error instanceof Error ? error.message : "Mouvement impossible.", true) }
    }
    return {
        snapshot(): FramingSlidersInput {
            const state = projection.snapshot()
            const camera = projected()
            if (!camera) return state
            const { azimuth, elevation } = aroundTarget(camera.pose.position)
            const { min, max } = projectionLimits.elevationDegrees
            const shown = Math.min(max, Math.max(min, elevation))
            // Read as the general view's, so that the circle is on
            return { session: state.session, source: generalSource, framing: { ...state.framing, azimuthDegrees: azimuth, elevationDegrees: shown }, goalAzimuthDegrees: azimuth, goalElevationDegrees: shown }
        },
        subscribe(listener) {
            const stops = [projection.subscribe(listener), cameras.subscribe(() => listener())]
            return () => stops.forEach(stop => stop())
        },
        orbitTo(azimuth) {
            if (!projected()) { projection.orbitTo(azimuth); return }
            move(around => ({ azimuth, elevation: around.elevation }))
        },
        elevateTo(elevation) {
            if (!projected()) { projection.elevateTo(elevation); return }
            move(around => ({ azimuth: around.azimuth, elevation }))
        },
    }
}
