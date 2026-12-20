import type * as B from "@babylonjs/core";
import type * as Y from "yjs";
import type { SessionRole } from "../app/role/SessionRole.ts";
import { InputManager } from "../xr/inputs/InputManager.ts";
import { DirectionNetwork } from "./DirectionNetwork.ts";
import { DirectionView } from "./DirectionView.ts";
import { DirectionScreens } from "./DirectionScreens.ts";
import { DirectionFollower } from "./DirectionFollower.ts";
import { createCameraGizmos } from "./director/CameraGizmos.ts";
import { DirectorConsole, positionAhead } from "./director/DirectorConsole.ts";
import { PanelOverlay, installDirectorStyle } from "./director/PanelOverlay.ts";
import { DirectorDesk } from "./director/DirectorDesk.ts";
import { RegieView } from "./director/RegieView.ts";
import { regieMarkup } from "./director/regieMarkup.ts";
import regieStyle from "./director/regie.scoped.css?inline";
import { projectionActive } from "./regie/src/application/presentation/projectionMenuModel.ts";
import { attachDraggablePanel } from "./regie/src/infrastructure/browser/attachDraggablePanel.ts";
import { broadcastProjection } from "./projectionBroadcast.ts";
import type { ProjectionAwareness } from "./projectionBroadcast.ts";
import { SpectatorView } from "./SpectatorView.ts";
import { DirectionDecor } from "./decor/DirectionDecor.ts";
import { attachDecorGallery } from "./decor/attachDecorGallery.ts";

/** Name under which the director's gestures hold WAM's pointers and movements. */
const GESTURE = "director-gesture"

/** What the direction needs of the session around it to reach the spectators. */
export interface DirectionAudience {
    /** The awareness of the room, where the director publishes what is projected. */
    readonly awareness: ProjectionAwareness
    /** Makes `camera` the ears of this participant, as it becomes their eyes. */
    readonly listen?: (camera: B.Camera) => void
}

/**
 * The direction of the session: the capture cameras and the screens of the VirtualCam director, changed by the
 * director alone.
 *
 * The screens are the giant screens of the concert, part of its set as in the VirtualCam director: they stand in
 * everyone's world and show what the director puts on air (DIFFUSER). So does the decor the director chooses for
 * the stage (DirectionDecor), whose video screens take the place of the giant screens. The rest is the director's
 * own tools.
 *
 * Each role sees its own part of it:
 * - the director: WAM's interface, the screens, and on top of them the cameras and the interface of the
 *   VirtualCam director over the view (#wj-regie): its RÉGIE group, top right, its panel, its effect gallery,
 *   camera preview, recorded movements, projection and help. The console runs the director's own commands
 *   (DirectorConsole, DirectorDesk);
 * - the musicians: WAM's interface and the screens, nothing of the director's tools;
 * - the spectators: nothing of WAM, only what the director projects (PROJETER), screens included when the
 *   projected view films them, and a waiting screen until then (SpectatorView).
 */
export class DirectionSystem {
    private static _instance?: DirectionSystem

    readonly network: DirectionNetwork
    readonly view: DirectionView
    /** The screens of this computer, driven by the director's routing and passage engine. */
    readonly screens: DirectionScreens
    /** The decor of the stage, the same in everyone's world. */
    readonly decor: DirectionDecor
    /** What a spectator sees; null for everyone else. */
    readonly spectator: SpectatorView | null = null
    private readonly awareness: ProjectionAwareness
    /** Stops publishing the director's projection to the spectators. */
    private stopBroadcast: (() => void) | null = null
    /** Plays what the director puts on air, until this participant's own console drives the screens. */
    private follower: DirectionFollower | null
    private readonly scene: B.Scene
    private readonly unsubscribe: Array<() => void> = []
    /** What lives as long as the console. */
    private readonly consoleUnsubscribe: Array<() => void> = []
    private console: DirectorConsole | null = null
    private overlay: PanelOverlay | null = null
    private gizmos: ReturnType<typeof createCameraGizmos> | null = null
    /** The director's view of the stage, as in the VirtualCam director; null for everyone else. */
    private regieView: RegieView | null = null
    private desk: DirectorDesk | null = null
    private interface: HTMLElement | null = null

    constructor(scene: B.Scene, doc: Y.Doc, role: SessionRole, groundHeight: number, audience: DirectionAudience) {
        this.scene = scene
        this.awareness = audience.awareness
        this.network = new DirectionNetwork(doc, role.isDirector)
        this.view = new DirectionView(scene, groundHeight)
        // The cameras are the director's tools: the others only see what they film, on the screens
        this.view.setCamerasVisible(role.isDirector)
        this.decor = new DirectionDecor(scene, this.view)
        this.unsubscribe.push(this.network.subscribe(() => this.render()))
        this.screens = new DirectionScreens(scene, this.view, document)
        this.follower = new DirectionFollower(this.network, this.screens)
        if (role.isDirector) this.createInterface(document)
        else if (role.role === "spectator") this.spectator = new SpectatorView(scene, this.view.stage, audience.awareness, document, audience.listen)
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

    /**
     * The director's console, built at its first use once the session has a camera: its commands all work on one.
     * Null for everyone else, and for the director while there is no camera.
     */
    directorConsole(): DirectorConsole | null {
        if (this.console || !this.network.canDirect || !this.network.snapshot().cameras.length) return this.console
        const overlay = this.overlay = new PanelOverlay(document)
        document.body.append(overlay.element)
        const panelView = { render: (model: Parameters<PanelOverlay["render"]>[0]) => { overlay.render(model); this.desk?.render(model) } }
        const regieView = this.ensureRegieView()
        const director = this.console = new DirectorConsole(this.network, this.view, {
            scene: this.scene,
            observer: () => this.scene.activeCamera,
            goHome: () => regieView.home(),
            // A gesture on a camera holds the régie view still, and WAM's pointers and movements
            navigation: {
                suspend: () => { regieView.navigation.suspend(); InputManager.getInstance().pointer.disableFor(GESTURE); InputManager.getInstance().movement.disableFor(GESTURE) },
                resume: () => { regieView.navigation.resume(); InputManager.getInstance().pointer.enableFor(GESTURE); InputManager.getInstance().movement.enableFor(GESTURE) },
            },
            screens: this.screens,
            handedOver: this.handOver(),
            window,
            receiverService: import.meta.env.VITE_RECEIVER_SERVICE as string | undefined,
            // Out of the gesture that removed it: the console answers that gesture first
            lastCameraRemoved: id => queueMicrotask(() => this.releaseConsole(id)),
        }, panelView)
        overlay.connect({
            activate: id => director.panel.activate(id),
            slide: (id, fraction) => director.panel.slide(id, fraction),
            escape: () => director.editor.escape(),
        })
        // What the director projects is what the spectators see
        this.stopBroadcast = broadcastProjection(this.scene, director.generalView.camera, () => projectionActive(director.projection.snapshot().session), this.awareness)
        this.gizmos = createCameraGizmos(this.scene, this.view, director.registry, director.editor)
        // The director's own cameras are shown at once, ahead of the session while one is dragged
        this.consoleUnsubscribe.push(director.registry.subscribe(() => this.render()))
        this.attachCameraPicking(director)
        const gizmos = this.gizmos
        this.desk = new DirectorDesk(document, director, {
            scene: this.scene, view: this.view, regieView, container: this.interface!,
            isOverHandle: (x, y) => gizmos.isOver(x, y), togglePanel: () => this.toggleConsole(),
        })
        this.interface?.classList.remove("wj-regie-empty")
        return director
    }

    /** The director's view of the stage, which outlives the console: it is how the first camera is placed. */
    private ensureRegieView(): RegieView {
        return this.regieView ??= new RegieView(this.scene, this.view.stage)
    }

    /**
     * The director has removed the last camera: the console gives way, the screens follow the session again, and
     * the RÉGIE group waits for a new camera.
     */
    private releaseConsole(id: number): void {
        const director = this.console
        if (!director) return
        this.consoleUnsubscribe.splice(0).forEach(remove => remove())
        this.stopBroadcast?.()
        this.stopBroadcast = null
        this.gizmos?.dispose()
        this.desk?.dispose()
        director.dispose(false)
        this.overlay?.dispose()
        this.gizmos = null
        this.desk = null
        this.overlay = null
        this.console = null
        try { this.network.removeCamera(id) } catch { /* Already gone from the session. */ }
        this.follower ??= new DirectionFollower(this.network, this.screens)
        this.showWithoutCameras("Dernière caméra supprimée. « Ajouter une caméra » en pose une nouvelle.")
    }

    /**
     * The RÉGIE group while the session has no camera: « Ajouter une caméra » places the first one where the
     * director looks and opens the console; « Vue régie » and the help work as usual; the rest waits for a camera.
     */
    private showWithoutCameras(message: string): void {
        const element = this.interface
        if (!element) return
        element.classList.add("wj-regie-empty")
        const text = (id: string, value: string) => { const node = element.querySelector(`#${id}`); if (node) node.textContent = value }
        text("selected-camera", "Aucune caméra")
        text("panel-message", message)
        element.querySelector("#director-panel-open")?.setAttribute("aria-expanded", "false")
        this.followRegieView(this.regieView?.active ?? false)
    }

    /** Label of « Vue régie » while the console, which keeps it otherwise, is not there. */
    private followRegieView(active: boolean): void {
        const button = this.interface?.querySelector("#regie-view")
        button?.setAttribute("aria-pressed", String(active))
        const label = button?.querySelector("span:last-child")
        if (label) label.textContent = active ? "Quitter la vue régie" : "Vue régie"
    }

    /** What the buttons of the RÉGIE group do while there is no camera, and so no console to do it. */
    private attachWithoutCameras(element: HTMLElement): void {
        const NO_CAMERA = "Aucune caméra pour l’instant : « Ajouter une caméra » en pose une là où vous regardez."
        const say = (message: string) => { const node = element.querySelector("#panel-message"); if (node) node.textContent = message }
        const actions: Record<string, () => void> = {
            "camera-add": () => {
                const observer = this.scene.activeCamera
                if (!observer) return
                try { this.network.addCamera(positionAhead(this.scene, this.view, observer)) }
                catch (error) { say(error instanceof Error ? error.message : "Ajout de caméra impossible."); return }
                const director = this.directorConsole()
                const id = director?.registry.snapshot().selectedId
                if (director && id !== undefined) director.panel.announce(`C${id} ajoutée : la cadrer avec DÉPLACER, ORIENTER, FOV ou VISER LA SCÈNE.`, false)
            },
            "regie-view": () => {
                const view = this.ensureRegieView()
                if (view.active) view.leave(); else view.enter()
                this.followRegieView(view.active)
            },
            "home-view": () => { this.ensureRegieView().home(); this.followRegieView(true) },
            "show-help": () => { const help = element.querySelector<HTMLElement>("#help-text"); if (help) help.hidden = !help.hidden },
            "director-panel-open": () => say(NO_CAMERA),
            "camera-preview-open": () => say(NO_CAMERA),
            "camera-remove": () => say("Aucune caméra à supprimer."),
        }
        for (const [id, action] of Object.entries(actions)) {
            const button = element.querySelector(`#${id}`)
            const listener = () => { if (!this.console) action() }
            button?.addEventListener("click", listener)
            this.unsubscribe.push(() => button?.removeEventListener("click", listener))
        }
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
        document.getElementById("director-panel-open")?.setAttribute("aria-expanded", String(this.overlay.isOpen()))
        return this.overlay.isOpen()
    }

    dispose(): void {
        this.unsubscribe.forEach(remove => remove())
        this.consoleUnsubscribe.forEach(remove => remove())
        this.follower?.dispose()
        this.stopBroadcast?.()
        this.spectator?.dispose()
        this.gizmos?.dispose()
        this.desk?.dispose()
        this.console?.dispose()
        this.regieView?.dispose()
        this.decor.dispose()
        this.screens.dispose()
        this.overlay?.dispose()
        this.interface?.remove()
        this.view.dispose()
        if (DirectionSystem._instance === this) DirectionSystem._instance = undefined
    }

    private render(): void {
        const snapshot = this.network.snapshot()
        this.view.show(this.console ? { ...snapshot, cameras: this.console.cameras() } : snapshot)
        this.interface?.classList.toggle("wj-regie-empty", !this.console && !snapshot.cameras.length)
        this.decor.show(this.network.decor(), this.network.decorKey())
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
            this.consoleUnsubscribe.push(() => controller.trigger.onDown.remove(observer))
        }
    }

    /**
     * The interface of the VirtualCam director, over the view: its markup and its style sheet, confined to
     * #wj-regie. The console behind it is built at the director's first gesture on it, once the session has its
     * set up, and its modules then take the gesture as their own.
     */
    private createInterface(document: Document): void {
        installDirectorStyle(document)
        if (!document.getElementById("wj-regie-style")) {
            const style = document.createElement("style")
            style.id = "wj-regie-style"
            style.textContent = regieStyle
            document.head.append(style)
        }
        const element = this.interface = document.createElement("div")
        element.id = "wj-regie"
        element.innerHTML = regieMarkup
        // WAM's pointers listen on the document: the régie's clicks and wheel turns stay the régie's
        for (const type of ["mousedown", "mouseup", "click", "pointerdown", "wheel", "contextmenu", "dblclick"]) element.addEventListener(type, event => event.stopPropagation())
        // The end of a drag still reaches the window, where the régie's movable panels wait for it
        // (attachDraggablePanel), without going through the document, where WAM's pointers listen
        const window = document.defaultView!
        for (const type of ["pointerup", "pointercancel"]) element.addEventListener(type, event => {
            event.stopPropagation()
            window.dispatchEvent(new PointerEvent(type, event as PointerEvent))
        })
        element.addEventListener("pointerdown", () => this.directorConsole(), { capture: true })
        element.addEventListener("click", () => this.directorConsole(), { capture: true })
        this.attachWithoutCameras(element)
        document.body.append(element)
        const network = this.network
        this.unsubscribe.push(attachDecorGallery(element, {
            decor: () => network.decor(),
            setDecor: decor => network.setDecor(decor),
            subscribe: listener => network.subscribe(() => listener()),
        }, import.meta.env.BASE_URL))
        if (!this.network.snapshot().cameras.length) this.showWithoutCameras("Aucune caméra pour l’instant : « Ajouter une caméra » en pose une là où vous regardez.")
        // What opens on the right (effect gallery, camera preview, framing circle) opens beside the RÉGIE group
        const header = element.querySelector<HTMLElement>("header")
        if (header) {
            const measure = new ResizeObserver(() => element.style.setProperty("--wj-regie-header", `${header.offsetWidth}px`))
            measure.observe(header)
            this.unsubscribe.push(() => measure.disconnect())
        }
        // The RÉGIE group, the state panel (selection, projection, profile, help button) and the help are moved by
        // hand, as in the VirtualCam director; each keeps its place in this browser, a double click puts it back
        const storage = () => window.localStorage
        const movable: Array<[string, string]> = [["#wj-regie > header", "wj-regie-header"], ["#state-panel", "virtual-concert-state-panel"], ["#help-text", "wj-regie-help"]]
        for (const [selector, key] of movable) {
            const panel = element.querySelector<HTMLElement>(selector)
            if (panel) this.unsubscribe.push(attachDraggablePanel(panel, storage, key))
        }
    }
}
