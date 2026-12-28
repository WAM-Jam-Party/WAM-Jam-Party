import type * as B from "@babylonjs/core";
import type { DirectorPanelModel } from "../regie/src/application/presentation/directorPanelModel.ts";
import { panelReadout } from "../regie/src/infrastructure/babylon/ui/panelReadout.ts";
import { attachFeedQuality } from "../regie/src/infrastructure/babylon/ui/attachFeedQuality.ts";
import { attachTransitionGallery } from "../regie/src/infrastructure/browser/transitions/attachTransitionGallery.ts";
import { attachCameraPreview } from "../regie/src/infrastructure/browser/preview/attachCameraPreview.ts";
import { attachMovementList } from "../regie/src/infrastructure/browser/movements/attachMovementList.ts";
import { attachProjectionButtons } from "../regie/src/infrastructure/browser/projection/attachProjectionButtons.ts";
import { attachProjectionRecorder } from "../regie/src/infrastructure/browser/projection/attachProjectionRecorder.ts";
import { attachFramingSliders } from "../regie/src/infrastructure/browser/projection/attachFramingSliders.ts";
import { projectedFraming } from "./projectedFraming.ts";
import { attachPreviewDraft, createPreviewDraft } from "./previewDraft.ts";
import { attachReceiverPairing } from "../regie/src/infrastructure/browser/projection/attachReceiverPairing.ts";
import { createProjectionRecorder } from "../regie/src/infrastructure/browser/projection/createProjectionRecorder.ts";
import { attachHelpDismiss } from "../regie/src/infrastructure/browser/attachHelpDismiss.ts";
import { movementPreviewViews } from "../regie/src/domain/cameras/cameraMovement.ts";
import { projectionActive } from "../regie/src/application/presentation/projectionMenuModel.ts";
import { sameSource } from "../regie/src/domain/projection/projectionSource.ts";
import type { CameraId } from "../regie/src/domain/cameras/cameraDefinition.ts";
import type { FeedQuality } from "../regie/src/domain/rendering/feedQuality.ts";
import type { DirectionView } from "../DirectionView.ts";
import type { DirectorConsole } from "./DirectorConsole.ts";
import { createCameraShots } from "./createCameraShots.ts";
import { createCameraPreview } from "./createCameraPreview.ts";
import { attachSceneContextMenu } from "./attachSceneContextMenu.ts";
import { attachCameraControls } from "../regie/src/infrastructure/babylon/interaction/attachCameraControls.ts";
import type { RegieView } from "./RegieView.ts";

/** What the desk needs from WAM besides the console. */
export interface DirectorDeskHost {
    readonly scene: B.Scene
    readonly view: DirectionView
    /** The régie view, where the mouse and the keyboard work the cameras as in the VirtualCam director. */
    readonly regieView: RegieView
    /** The element holding the interface of the régie, where its menus are added. */
    readonly container: HTMLElement
    /** Editing handle under the pointer (canvas pixels): a click there drags the camera, it does not pick another. */
    isOverHandle(x: number, y: number): boolean
    /** Opens or closes the panel; returns whether it is open. */
    togglePanel(): boolean
}

/**
 * The browser side of the VirtualCam director around its panel, on the director's computer: the effect gallery,
 * the camera preview, the recorded movements, the projection buttons, recorder and framing circle, the receiver
 * pairing, the help, the video quality and the readout of the panel. These are the director's own modules,
 * attached to its own markup (regieMarkup) as its runtime attaches them; this class only gives them WAM's
 * scene, cameras and console.
 */
export class DirectorDesk {
    private readonly detach: Array<() => void> = []
    private readonly gallery: ReturnType<typeof attachTransitionGallery>
    private readonly shots: ReturnType<typeof createCameraShots>
    private shotKey = ""
    private shotRequest = 0
    private disposed = false

    constructor(private readonly document: Document, private readonly console: DirectorConsole, host: DirectorDeskHost) {
        const { registry, director, editor, panel, projection, outputs, recorder, receiver, generalView } = console
        const view = host.view
        const window = document.defaultView!
        const storage = () => window.localStorage
        const on = (id: string, type: string, listener: (event: Event) => void) => {
            const element = document.getElementById(id)
            element?.addEventListener(type, listener)
            this.detach.push(() => element?.removeEventListener(type, listener))
        }

        // The header of the régie: the panel, which brings the régie view, the régie view itself, and a camera added
        // or removed where the director looks (the right click of the régie view does it where the pointer is)
        const { regieView } = host
        const panelButton = document.getElementById("director-panel-open")
        on("director-panel-open", "click", () => {
            const open = host.togglePanel()
            panelButton?.setAttribute("aria-expanded", String(open))
            if (open) regieView.enter()
        })
        on("regie-view", "click", () => { if (regieView.active) regieView.leave(); else regieView.enter() })
        on("camera-add", "click", () => console.addCameraAhead())
        on("camera-remove", "click", () => console.removeSelectedCamera())
        on("home-view", "click", () => console.goHome())
        const showHelp = () => { void panel.activate("help") }
        on("show-help", "click", showHelp)
        this.detach.push(attachHelpDismiss(document, () => panel.model().helpVisible, showHelp))
        // R brings the régie view back to its start from anywhere; H shows or hides the aids. In the régie view the
        // director's own camera controls hear H (attachCameraControls).
        const keys = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null
            if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? "")) return
            if (event.key.toLowerCase() === "r") { event.preventDefault(); console.goHome() }
            if (event.key.toLowerCase() === "h" && !regieView.active) { event.preventDefault(); registry.setAidsVisible(!registry.snapshot().aidsVisible) }
        }
        document.addEventListener("keydown", keys)
        this.detach.push(() => document.removeEventListener("keydown", keys))

        // In the régie view, the mouse works as in the VirtualCam director: a click on a case selects its camera, a
        // right click opens the scene menu (project a camera, add a camera there, remove one)
        const canvas = host.scene.getEngine().getRenderingCanvas()!
        const regieButton = document.getElementById("regie-view")
        let regieControls: Array<() => void> = []
        const followRegieView = (active: boolean) => {
            regieControls.forEach(detach => detach())
            regieControls = []
            regieButton?.setAttribute("aria-pressed", String(active))
            const label = regieButton?.querySelector("span:last-child")
            if (label) label.textContent = active ? "Quitter la vue régie" : "Vue régie"
            if (!active) return
            const observer = regieView.observer
            regieControls.push(attachCameraControls(canvas, registry, observer, editor, (x, y) => host.isOverHandle(x, y)))
            regieControls.push(attachSceneContextMenu(canvas, observer, view.stage, host.container, projection, outputs, console.cameraMenu, (message, error) => panel.announce(message, error)))
        }
        followRegieView(regieView.active)
        this.detach.push(regieView.subscribe(followRegieView))
        this.detach.push(() => regieControls.forEach(detach => detach()))

        this.detach.push(attachFeedQuality(document, quality => console.setQuality(quality as FeedQuality), director))

        // Projection buttons, recorder of the projected image, framing circle, receiver pairing
        this.detach.push(attachProjectionButtons(document, projection, outputs, projection))
        const projectionRecorder = createProjectionRecorder({ document, view: generalView, framesPerSecond: () => projection.snapshot().profile.framesPerSecond })
        this.detach.push(attachProjectionRecorder(document, projectionRecorder, projection, storage))
        this.detach.push(() => projectionRecorder.dispose())
        // WAM: the circle also frames a projected camera, by moving that camera around the stage
        const framingRefusal = (id: CameraId) => director.isCameraLocked(id) ? `C${id} est en passage.` : recorder.isPlaying(id) ? `C${id} joue un mouvement.` : null
        this.detach.push(attachFramingSliders(document, projectedFraming(projection, registry, framingRefusal, (message, error) => panel.announce(message, error)), storage))
        if (receiver) this.detach.push(attachReceiverPairing(document, receiver.destination))

        // Stills of the cameras for the effect gallery and the recorded movements
        this.shots = createCameraShots(host.scene, id => view.captureCamera(id), view.stage)
        this.gallery = attachTransitionGallery(document, panel)
        this.detach.push(() => this.gallery.dispose())
        this.detach.push(attachMovementList(document, recorder, movement => {
            const camera = registry.camera(movement.camera)
            return this.shots.captureViews(movementPreviewViews(movement), camera ? { near: camera.near, far: camera.far } : undefined)
        }))

        // Camera preview: any camera, on air or not, through its own view
        // WAM: the projected camera is framed there as a draft, applied to the projection with APPLIQUER
        const draft = createPreviewDraft({ scene: host.scene, stage: view.stage, cameras: registry, editor, projection, captureCamera: id => view.captureCamera(id), refusal: framingRefusal, announce: (message, error) => panel.announce(message, error) })
        this.detach.push(() => draft.dispose())
        const cameraPreview = createCameraPreview(host.scene, () => host.scene.activeCamera!, id => draft.cameraOf(id))
        this.detach.push(() => cameraPreview.dispose())
        this.detach.push(attachCameraPreview(document, {
            surface: cameraPreview, editor: draft.editor,
            state: () => {
                const state = registry.snapshot(), shown = projection.snapshot(), editing = editor.snapshot()
                const send = panel.model().buttons.find(button => button.id === "broadcast")
                return {
                    cameraId: state.selectedId, cameraIds: state.cameras.map(camera => camera.id), routes: director.snapshot().routes, projection: { session: shown.session, source: shown.source },
                    broadcast: { enabled: !!send?.enabled, reason: send?.reason ?? "" }, locked: !!editing.locked, error: editing.error,
                }
            },
            subscribe: [listener => draft.subscribe(listener), listener => registry.subscribe(listener), listener => director.subscribe(listener), listener => projection.subscribe(listener), listener => editor.subscribe(listener)],
            select: id => registry.select(id as CameraId),
            broadcast: () => panel.activate("broadcast"),
            // Same as « Projeter Cn » of the director's right-click menu: the source, then the projection if none is in progress
            project: item => {
                const state = projection.snapshot()
                if (!item.target || (!sameSource(item.target, state.source) && !projection.setSource(item.target).ok)) return
                if (!projectionActive(state.session)) void outputs.toggle()
            },
            storage,
        }))

        this.detach.push(attachPreviewDraft(document, draft))

        this.render(panel.model())
    }

    /** Follows every render of the panel, as the director's runtime does. */
    render(model: DirectorPanelModel): void {
        if (this.disposed) return
        panelReadout(this.document, model)
        this.gallery?.refresh()
        this.updateShots(model.transitionPage)
    }

    dispose(): void {
        if (this.disposed) return
        this.disposed = true
        this.detach.forEach(detach => detach())
    }

    /**
     * Gallery stills: A = source of the reference screen (first target), B = selected camera. One capture per change
     * of that pair while the gallery is open; nothing is rendered for it otherwise.
     */
    private updateShots(open: boolean): void {
        if (!this.shots) return
        if (!open) { this.shotKey = ""; return }
        const selected = this.console.registry.snapshot().selectedId, state = this.console.director.snapshot(), reference = state.targets[0] ?? 1, source = state.routes[reference]
        const key = `${selected}:${source}`
        if (key === this.shotKey) return
        this.shotKey = key
        const request = ++this.shotRequest
        const still = (id: number | null) => id === null ? Promise.resolve(null) : this.shots.capture(id).catch(() => null)
        void Promise.all([still(source), still(selected)]).then(([a, b]) => {
            if (request !== this.shotRequest || this.disposed) return
            this.gallery.setShots({ a: { label: source === null ? "Sans signal" : `C${source}`, url: a }, b: { label: `C${selected}`, url: b } })
        })
    }
}
