import type * as B from "@babylonjs/core";
import type * as Y from "yjs";
import type { SessionRole } from "../app/role/SessionRole.ts";
import { InputManager } from "../xr/inputs/InputManager.ts";
import { DirectionNetwork } from "./DirectionNetwork.ts";
import { DirectionView } from "./DirectionView.ts";
import { DirectionScreens } from "./DirectionScreens.ts";
import { DirectionFollower } from "./DirectionFollower.ts";
import { createCameraGizmos } from "./director/CameraGizmos.ts";
import { DirectorConsole } from "./director/DirectorConsole.ts";
import { PanelOverlay, installDirectorStyle } from "./director/PanelOverlay.ts";

/** Name under which the director's gestures hold WAM's pointers and movements. */
const GESTURE = "director-gesture"

/**
 * The direction of the session: the capture cameras and the screens of the VirtualCam director, shared by
 * everyone and changed by the director alone.
 *
 * Everyone sees the screens and the cameras. The director also gets the RÉGIE column, top left: the console of
 * the VirtualCam director (its panel, over the view), and adding or removing a camera. The console runs the
 * director's own commands (DirectorConsole); what they change is published to everyone.
 */
export class DirectionSystem {
    private static _instance?: DirectionSystem

    readonly network: DirectionNetwork
    readonly view: DirectionView
    /** The screens of this computer, driven by the director's routing and passage engine. */
    readonly screens: DirectionScreens
    /** Plays what the director puts on air, until this participant's own console drives the screens. */
    private follower: DirectionFollower | null
    private readonly scene: B.Scene
    private readonly unsubscribe: Array<() => void> = []
    private console: DirectorConsole | null = null
    private overlay: PanelOverlay | null = null
    private gizmos: { dispose(): void } | null = null
    private header: HTMLElement | null = null

    constructor(scene: B.Scene, doc: Y.Doc, role: SessionRole, groundHeight: number) {
        this.scene = scene
        this.network = new DirectionNetwork(doc, role.isDirector)
        this.view = new DirectionView(scene, groundHeight)
        this.unsubscribe.push(this.network.subscribe(() => this.render()))
        this.screens = new DirectionScreens(scene, this.view, document)
        this.follower = new DirectionFollower(this.network, this.screens)
        if (role.isDirector) this.createHeader(document)
        scene.onDisposeObservable.addOnce(() => this.dispose())
    }

    static initialize(...args: ConstructorParameters<typeof DirectionSystem>): DirectionSystem {
        this._instance?.dispose()
        return this._instance = new DirectionSystem(...args)
    }

    static getInstance(): DirectionSystem {
        if (!this._instance) throw new Error("DirectionSystem not initialized. Call initialize() first.")
        return this._instance
    }

    static hasInstance(): boolean {
        return !!this._instance
    }

    /** The director's console, built at its first use; null for everyone else. */
    directorConsole(): DirectorConsole | null {
        if (this.console || !this.network.canDirect) return this.console
        const overlay = this.overlay = new PanelOverlay(document)
        document.body.append(overlay.element)
        const director = this.console = new DirectorConsole(this.network, this.view, {
            scene: this.scene,
            observer: () => this.scene.activeCamera,
            navigation: {
                suspend: () => { InputManager.getInstance().pointer.disableFor(GESTURE); InputManager.getInstance().movement.disableFor(GESTURE) },
                resume: () => { InputManager.getInstance().pointer.enableFor(GESTURE); InputManager.getInstance().movement.enableFor(GESTURE) },
            },
            screens: this.screens,
            handedOver: this.handOver(),
        }, overlay)
        overlay.connect({
            activate: id => director.panel.activate(id),
            slide: (id, fraction) => director.panel.slide(id, fraction),
            escape: () => director.editor.escape(),
        })
        this.gizmos = createCameraGizmos(this.scene, this.view, director.registry, director.editor)
        // The director's own cameras are shown at once, ahead of the session while one is dragged
        this.unsubscribe.push(director.registry.subscribe(() => this.render()))
        this.attachCameraPicking(director)
        return director
    }

    /** Stops following the session: from now on the director's console drives the screens. */
    private handOver(): Promise<void> {
        const follower = this.follower
        this.follower = null
        if (!follower) return Promise.resolve()
        follower.dispose()
        return follower.settled()
    }

    /** What the screens of this computer are doing, for checks. */
    screensState(): { onAir: number[], following: boolean, playing: string | null, phase: string | null } {
        const state = this.follower?.state()
        const phase = this.console?.director.transitionSnapshot().phase ?? state?.phase ?? null
        return { onAir: this.screens.camerasOnAir(), following: !!this.follower, playing: state?.playing ?? null, phase }
    }

    /** Opens or closes the console's panel over the view. */
    toggleConsole(): boolean {
        const director = this.directorConsole()
        if (!director || !this.overlay) return false
        this.overlay.setOpen(!this.overlay.isOpen())
        this.header?.querySelector("[data-command=panel]")?.setAttribute("aria-pressed", String(this.overlay.isOpen()))
        return this.overlay.isOpen()
    }

    dispose(): void {
        this.unsubscribe.forEach(remove => remove())
        this.follower?.dispose()
        this.gizmos?.dispose()
        this.console?.dispose()
        this.screens.dispose()
        this.overlay?.dispose()
        this.header?.remove()
        this.view.dispose()
        if (DirectionSystem._instance === this) DirectionSystem._instance = undefined
    }

    private render(): void {
        const snapshot = this.network.snapshot()
        this.view.show(this.console ? { ...snapshot, cameras: this.console.cameras() } : snapshot)
    }

    /** A click on a camera's case selects it, a second one hides or shows its frame; not while a tool is held. */
    private attachCameraPicking(director: DirectorConsole): void {
        const inputs = InputManager.getInstance()
        for (const controller of [inputs.left, inputs.right, inputs.screen]) {
            const observer = controller.trigger.onDown.add(() => {
                const metadata = controller.pointer.targetMesh?.metadata
                if (metadata?.category !== "camera-helper" || typeof metadata.cameraId !== "number") return
                if (director.editor.snapshot().mode !== null) return
                director.pickCamera(metadata.cameraId)
            })
            this.unsubscribe.push(() => controller.trigger.onDown.remove(observer))
        }
    }

    /** The RÉGIE column of the director, as in the VirtualCam director's header. */
    private createHeader(document: Document): void {
        installDirectorStyle(document)
        const header = this.header = document.createElement("div")
        header.className = "wj-director-header"
        const title = document.createElement("span")
        title.className = "wj-director-header-title"
        title.textContent = "RÉGIE"
        header.append(title)
        const button = (command: string, label: string, hint: string, action: () => void) => {
            const element = document.createElement("button")
            element.type = "button"
            element.dataset.command = command
            element.textContent = label
            element.title = hint
            element.addEventListener("click", action)
            header.append(element)
            return element
        }
        button("panel", "Pupitre de régie", "Ouvrir ou fermer le pupitre", () => this.toggleConsole()).setAttribute("aria-pressed", "false")
        button("add", "Ajouter une caméra", "Pose une caméra devant vous", () => this.directorConsole()?.addCameraAhead())
        button("remove", "Supprimer la caméra", "Supprime la caméra sélectionnée au pupitre", () => this.directorConsole()?.removeSelectedCamera())
        for (const type of ["mousedown", "mouseup", "click", "pointerdown", "pointerup"]) header.addEventListener(type, event => event.stopPropagation())
        document.body.append(header)
    }
}
