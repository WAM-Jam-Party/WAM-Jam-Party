import { DirectorPanel } from "../regie/src/application/commands/directorPanel.ts";
import type { ProjectionPanelActions } from "../regie/src/application/commands/directorPanel.ts";
import type { DirectorPanelModel } from "../regie/src/application/presentation/directorPanelModel.ts";
import type { CameraRegistry } from "../regie/src/domain/cameras/cameraRegistry.ts";
import type { CameraDefinition, CameraId } from "../regie/src/domain/cameras/cameraDefinition.ts";
import { boundedFov } from "../regie/src/domain/cameras/cameraEditing.ts";
import { sliderFraction, sliderValue } from "../regie/src/domain/direction/panelSlider.ts";
import type { PanelSliderId } from "../regie/src/domain/direction/panelSlider.ts";

type PanelArguments = ConstructorParameters<typeof DirectorPanel>

/**
 * The director's panel, with a ZOOM that works whatever is projected. The VirtualCam director turns ZOOM off while
 * a capture camera is projected, as it only zooms the general camera; in WAM it then sets the FOV of the projected
 * camera itself, named as on the ÉDITION page (« FOV 72° »). The camera changes for the whole session, so the
 * screens showing it and the spectators' view zoom with it. While the general view is projected, nothing changes.
 */
export class ProjectedZoomPanel extends DirectorPanel {
    // Plain fields, set after super(): the panel of the régie already draws itself from its constructor, when they
    // are not there yet and the model is the régie's own.
    private zoomCameras?: CameraRegistry
    private zoomProjection?: ProjectionPanelActions
    private zoomRefusal?: (id: CameraId) => string | null

    constructor(
        /** Why the camera cannot be changed now (passage, recorded movement), or null. */
        refusal: (id: CameraId) => string | null,
        ...panel: PanelArguments
    ) {
        super(...panel)
        this.zoomCameras = panel[0]
        this.zoomProjection = panel[7]
        this.zoomRefusal = refusal
    }

    /** The capture camera projected, or null while the general view is (or nothing is). */
    private projectedCamera(): CameraDefinition | null {
        const source = this.zoomProjection?.snapshot().source
        return source?.kind === "camera" ? this.zoomCameras?.camera(source.id) ?? null : null
    }

    override model(): DirectorPanelModel {
        const model = super.model()
        const camera = this.projectedCamera()
        if (!camera) return model
        const reason = this.zoomRefusal?.(camera.id) ?? ""
        return {
            ...model,
            buttons: model.buttons.map(button => button.id !== "projection-zoom" ? button : {
                ...button,
                label: `FOV ${camera.fovDegrees}°`,
                detail: "",
                slider: sliderFraction("projection-zoom", camera.fovDegrees),
                reason,
                enabled: !reason,
            }),
        }
    }

    override slide(id: PanelSliderId, fraction: number): void {
        const camera = id === "projection-zoom" ? this.projectedCamera() : null
        if (!camera) { super.slide(id, fraction); return }
        const reason = this.zoomRefusal?.(camera.id)
        if (reason) { this.announce(reason, true); return }
        try {
            const fovDegrees = Math.round(boundedFov(sliderValue(id, fraction)))
            if (fovDegrees !== camera.fovDegrees) this.zoomCameras!.updateCamera({ ...camera, fovDegrees })
        } catch (error) { this.announce(error instanceof Error ? error.message : "Zoom impossible.", true) }
    }
}
