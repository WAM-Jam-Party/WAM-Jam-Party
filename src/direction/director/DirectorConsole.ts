import * as B from "@babylonjs/core";
import { CameraRegistry } from "../regie/src/domain/cameras/cameraRegistry.ts";
import { createCameraPresets } from "../regie/src/domain/cameras/cameraPresets.ts";
import type { CameraDefinition, CameraId, Position3 } from "../regie/src/domain/cameras/cameraDefinition.ts";
import { placementPosition } from "../regie/src/domain/cameras/cameraPlacement.ts";
import { observerView } from "../regie/src/domain/cameras/observerView.ts";
import { RoutingDirector } from "../regie/src/application/commands/routingDirector.ts";
import { CameraEditor } from "../regie/src/application/commands/cameraEditor.ts";
import type { EditingNavigation } from "../regie/src/application/commands/cameraEditor.ts";
import { CameraCatalog } from "../regie/src/application/commands/cameraCatalog.ts";
import { DirectorPanel } from "../regie/src/application/commands/directorPanel.ts";
import type { DirectorPanelView } from "../regie/src/application/commands/directorPanel.ts";
import type { PreparedRouting, RoutingRenderPort } from "../regie/src/application/ports/routing.ts";
import type { RoutingTable } from "../regie/src/domain/direction/screenRouting.ts";
import type { DirectionNetwork } from "../DirectionNetwork.ts";
import type { DirectionView } from "../DirectionView.ts";
import type { DirectionSnapshot } from "../domain/directionState.ts";
import { readCamera } from "../domain/directionState.ts";

/** Cameras are published at most this often while the director drags one, then once more at the end. */
const PUBLISH_INTERVAL_MS = 50

/** What the console needs from WAM, beyond the shared set up and its view. */
export interface DirectorConsoleHost {
    readonly scene: B.Scene
    /** The point of view of the director, moved by VUE RÉGIE. */
    observer(): B.Camera | null
    /** Stops and gives back the director's movements and pointers while a gesture is under way. */
    readonly navigation: EditingNavigation
}

/**
 * The director's console: the commands of the VirtualCam director, unchanged, run on the director's computer.
 *
 * The camera registry, the routing director, the camera editor, the catalog and the panel are the director's own
 * classes. Their state is published into the session, where everyone sees it:
 * - the cameras of the registry, as they are added, moved and removed;
 * - the routes, when DIFFUSER puts them on air (the routing port of the director, implemented here).
 *
 * It is built when the director opens the console, so it starts from the set up the session already has.
 */
export class DirectorConsole {
    readonly registry: CameraRegistry
    readonly director: RoutingDirector
    readonly editor: CameraEditor
    readonly catalog: CameraCatalog
    readonly panel: DirectorPanel
    private readonly network: DirectionNetwork
    private readonly view: DirectionView
    private readonly host: DirectorConsoleHost
    private readonly unsubscribe: Array<() => void> = []
    /** While the routes of the session are loaded into the director, nothing is published back. */
    private seeding = true
    private published = ""
    private publishTimer: ReturnType<typeof setTimeout> | null = null
    private lastPublish = 0
    private disposed = false

    /** Resolves once the routes of the session are loaded into the director. */
    readonly ready: Promise<void>

    constructor(network: DirectionNetwork, view: DirectionView, host: DirectorConsoleHost, panelView: DirectorPanelView) {
        this.network = network
        this.view = view
        this.host = host
        const start = network.snapshot()

        this.registry = registryFrom(start)
        this.published = camerasKey(this.registry.snapshot().cameras)

        const renderer: RoutingRenderPort = {
            prepare: async (routes: RoutingTable): Promise<PreparedRouting> => ({
                commit: async () => { if (!this.seeding && !this.disposed) this.network.setRouting(routes) },
                complete: () => undefined,
                rollback: () => undefined,
            }),
            dispose: () => undefined,
        }
        const screens = start.screens.map(({ id, name }) => ({ id, name }))
        this.director = new RoutingDirector(this.registry, renderer, undefined, () => this.editor.snapshot().dragging, undefined, undefined, screens)
        this.editor = new CameraEditor(this.registry, host.navigation, id => this.director.isCameraLocked(id))
        this.unsubscribe.push(this.director.subscribe(() => this.editor.refreshAvailability()))
        this.catalog = new CameraCatalog({
            cameras: this.registry,
            screensShowing: id => Object.entries(this.director.snapshot().routes).filter(([, source]) => source === id).map(([screen]) => Number(screen)).sort(),
            busy: id => {
                if (this.director.snapshot().pending !== null) return "Diffusion en préparation."
                if (this.director.isCameraLocked(id)) return `C${id} est en passage.`
                if (this.editor.snapshot().dragging && this.registry.snapshot().selectedId === id) return `C${id} est en déplacement.`
                return null
            },
            onRemoved: id => this.panel.forgetCamera(id),
        })
        this.panel = new DirectorPanel(this.registry, this.director, this.editor, panelView, () => this.goHome(), undefined, undefined, undefined, undefined, undefined, false)

        // The cameras of the registry go to the session; the aids follow the selection, shown from the start
        const opening = this.registry.snapshot()
        this.view.showAids(opening.aidsVisible ? opening.selectedId : null)
        this.unsubscribe.push(this.registry.subscribe(snapshot => {
            this.view.showAids(snapshot.aidsVisible ? snapshot.selectedId : null)
            this.publishCameras()
        }))
        this.view.setCamerasPickable(true)

        this.ready = this.loadRoutes(start.routing).finally(() => { this.seeding = false })
    }

    /** The cameras the director sees: those of the registry, ahead of the session while a camera is dragged. */
    cameras(): CameraDefinition[] {
        return this.registry.snapshot().cameras
    }

    /** VUE RÉGIE: the director's overall view of the stage, the same as in the VirtualCam director. */
    goHome(): void {
        const observer = this.host.observer()
        if (!observer) return
        const { alpha, beta, radius, target } = observerView
        const local = new B.Vector3(
            target[0] + radius * Math.cos(alpha) * Math.sin(beta),
            target[1] + radius * Math.cos(beta),
            target[2] + radius * Math.sin(alpha) * Math.sin(beta),
        )
        const world = this.view.stage.computeWorldMatrix(true)
        observer.position.copyFrom(B.Vector3.TransformCoordinates(local, world))
        const aim = B.Vector3.TransformCoordinates(B.Vector3.FromArray(target), world)
        if (observer instanceof B.TargetCamera) observer.setTarget(aim)
    }

    /**
     * Adds a camera where the director looks, as the right click of the VirtualCam director adds it under the
     * pointer: a little in front of the first surface met, or 12 m ahead.
     */
    addCameraAhead(): void {
        const observer = this.host.observer()
        if (!observer) return
        const ray = observer.getForwardRay(1000)
        const hit = this.host.scene.pickWithRay(ray, mesh => mesh.isPickable && mesh.isVisible && mesh.isEnabled() && mesh.metadata?.category !== "camera-helper" && mesh.metadata?.category !== "video-surface")
        const toStage = this.view.stage.computeWorldMatrix(true).clone().invert()
        const local = (point: B.Vector3) => B.Vector3.TransformCoordinates(point, toStage).asArray() as unknown as Position3
        const localDirection = (vector: B.Vector3) => B.Vector3.TransformNormal(vector, toStage).asArray() as unknown as Position3
        const normal = hit?.hit ? hit.getNormal(true, true) : null
        const position = placementPosition(
            { origin: local(ray.origin), direction: localDirection(ray.direction) },
            hit?.hit && hit.pickedPoint && normal ? { point: local(hit.pickedPoint), normal: localDirection(normal) } : null,
        )
        const result = this.catalog.add(position)
        if ("reason" in result) this.panel.announce(result.reason, true)
        else this.panel.announce(`C${result.id} ajoutée : la cadrer avec DÉPLACER, ORIENTER, FOV ou VISER LA SCÈNE.`, false)
    }

    /** Removes the selected camera, with the refusals of the VirtualCam director (on air, in use, the last one). */
    removeSelectedCamera(): void {
        const id = this.registry.snapshot().selectedId
        const result = this.catalog.remove(id)
        if ("reason" in result) this.panel.announce(result.reason, true)
        else this.panel.announce(`C${id} supprimée.`, false)
    }

    /** Selects a camera clicked in the world, as a click on its case does in the VirtualCam director. */
    pickCamera(id: CameraId): void {
        if (this.registry.has(id)) this.registry.pick(id)
    }

    dispose(): void {
        if (this.disposed) return
        this.publishCameras(true)
        this.disposed = true
        if (this.publishTimer) clearTimeout(this.publishTimer)
        this.unsubscribe.forEach(remove => remove())
        this.panel.dispose()
        this.editor.dispose()
        this.director.dispose()
        this.view.showAids(null)
        this.view.setCamerasPickable(false)
    }

    /** Puts on air what the session already shows, camera by camera, without publishing it again. */
    private async loadRoutes(routing: RoutingTable): Promise<void> {
        const byCamera = new Map<CameraId, number[]>()
        for (const [screen, camera] of Object.entries(routing)) if (camera !== null) byCamera.set(camera, [...byCamera.get(camera) ?? [], Number(screen)])
        for (const [camera, screens] of byCamera) {
            if (this.registry.has(camera)) await this.director.assign(camera, screens, { mode: "cut" }).catch(() => undefined)
        }
    }

    /** Publishes the registry's cameras when they changed, at most every PUBLISH_INTERVAL_MS. */
    private publishCameras(now = false): void {
        if (this.disposed) return
        const cameras = this.registry.snapshot().cameras
        const key = camerasKey(cameras)
        if (key === this.published) return
        const wait = PUBLISH_INTERVAL_MS - (performance.now() - this.lastPublish)
        if (!now && wait > 0) {
            this.publishTimer ??= setTimeout(() => { this.publishTimer = null; this.publishCameras() }, wait)
            return
        }
        this.published = key
        this.lastPublish = performance.now()
        try { this.network.setCameras(cameras) }
        catch (error) { this.panel.announce(error instanceof Error ? error.message : "Publication impossible.", true) }
    }
}

/** Same cameras, read as everyone reads them (a -0 is a 0). */
function camerasKey(cameras: readonly CameraDefinition[]): string {
    return JSON.stringify(cameras.map(readCamera))
}

/**
 * The director's registry, holding the cameras the session already has. The registry starts with the nine
 * presets and gives an added camera the smallest free number: cameras are added up to the highest number, then
 * those the session does not have are removed, then every camera takes its pose and optics.
 */
export function registryFrom(snapshot: DirectionSnapshot): CameraRegistry {
    const registry = new CameraRegistry(createCameraPresets())
    const wanted = new Map(snapshot.cameras.map(camera => [camera.id, camera]))
    const highest = Math.max(...wanted.keys())
    while ((registry.nextFreeId() ?? Infinity) <= highest) {
        const id = registry.nextFreeId()!
        registry.addCamera(wanted.get(id)?.pose.position ?? [0, 3, 0])
    }
    for (const camera of registry.snapshot().cameras) if (!wanted.has(camera.id)) registry.removeCamera(camera.id)
    for (const camera of wanted.values()) registry.updateCamera(camera)
    // Adding selected the cameras in turn: the console opens on the first one, as the director starts on C1
    const first = snapshot.cameras[0]?.id
    if (first !== undefined) registry.select(first)
    return registry
}
