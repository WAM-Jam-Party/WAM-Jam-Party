import * as B from "@babylonjs/core";
import { desktopControls } from "../app/platform/desktopControls.ts";
import { InputManager } from "../xr/inputs/InputManager.ts";
import { ROUTES, buildHash } from "../router/routes.ts";
import { SceneManager } from "../app/SceneManager.ts";
import { XRPlatform } from "../app/platform/XRPlatform.ts";
import { SpectatorCinema } from "./SpectatorCinema.ts";
import { presence, projectionOf } from "./projectionBroadcast.ts";
import type { ProjectedPose, ProjectionAwareness } from "./projectionBroadcast.ts";

/** Name under which the spectator's view holds WAM's desktop controls, pointers and movements. */
const HOLDER = "spectator-view"
/** How long the view takes to catch up with a new framing of the director, in seconds. */
const GLIDE_SECONDS = 0.12
/** A change of framing this large is a cut, shown at once rather than glided through. */
const CUT_DISTANCE = 1.5
const CUT_ANGLE = Math.PI / 6

const STYLE_ID = "wj-spectator-style"
const STYLE = `
body.wj-spectator > *:not(#renderCanvas):not(#wj-spectator) { display: none !important; }
#wj-spectator { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center;
  font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #e7eef3; }
#wj-spectator[data-state="waiting"] { background: radial-gradient(circle at 50% 40%, #1b2a33 0%, #0b1014 70%); }
#wj-spectator[data-state="live"] { background: transparent; pointer-events: none; }
#wj-spectator .wj-spectator-card { text-align: center; max-width: 30rem; padding: 2rem; }
#wj-spectator[data-state="live"] .wj-spectator-card { display: none; }
#wj-spectator .wj-spectator-dot { width: 14px; height: 14px; margin: 0 auto 1.4rem; border-radius: 50%; background: #dc9b33;
  animation: wj-spectator-pulse 1.6s ease-in-out infinite; }
@keyframes wj-spectator-pulse { 0%, 100% { opacity: .25; transform: scale(.8); } 50% { opacity: 1; transform: scale(1.15); } }
#wj-spectator h1 { margin: 0 0 .6rem; font-size: 1.6rem; font-weight: 600; letter-spacing: .02em; }
#wj-spectator p { margin: 0; color: #9fb2bf; line-height: 1.5; }
#wj-spectator .wj-spectator-status { margin-top: 1.2rem; font-size: .85rem; color: #7f939f; }
#wj-spectator .wj-spectator-status[data-director="present"] { color: #c9b27f; }
#wj-spectator .wj-spectator-actions { position: absolute; right: 1rem; bottom: 1rem; display: flex; gap: .6rem; }
#wj-spectator .wj-spectator-actions button { pointer-events: auto; cursor: pointer;
  padding: .45rem .9rem; border-radius: 6px; border: 1px solid #3c5563; background: rgba(11, 16, 20, .55); color: #c9d6de; font: inherit; font-size: .85rem; }
#wj-spectator .wj-spectator-actions button[hidden] { display: none; }
#wj-spectator .wj-spectator-vr { border-color: #dc9b33; color: #f2d3a1; }
#wj-spectator[data-state="live"] .wj-spectator-actions button { opacity: .35; }
#wj-spectator .wj-spectator-actions button:hover, #wj-spectator .wj-spectator-actions button:focus-visible { opacity: 1; border-color: #dc9b33; }
`

/**
 * What a spectator sees of the session: nothing of WAM's interface, only what the director projects.
 *
 * Until the director projects, a waiting screen. Once they do, the whole page shows the session through the
 * general camera of the director, framed as the director frames it (orbit, height, zoom, or the projected
 * camera), and it goes back to waiting when the projection stops or the director leaves.
 *
 * Where the browser has a headset, « Entrer en VR » puts the spectator in a cinema (SpectatorCinema): a dark room
 * and a big screen showing the same projection, or the same waiting card.
 *
 * The spectator only watches: WAM's player, hands and menus are held while this view stands.
 */
export class SpectatorView {
    private readonly scene: B.Scene
    private readonly awareness: ProjectionAwareness
    private readonly camera: B.FreeCamera
    private readonly element: HTMLElement
    private readonly onChange = () => this.follow()
    private readonly glide: B.Observer<B.Scene>
    /** The framing the view heads to; null while nothing is projected. */
    private target: ProjectedPose | null = null
    private previous: B.Camera | null = null
    /** The cinema of the headset, while the spectator wears one. */
    private cinema: SpectatorCinema | null = null
    private viewer: B.Camera | null = null
    private readonly stopXR: () => void

    constructor(scene: B.Scene, stage: B.TransformNode, awareness: ProjectionAwareness, document: Document, private readonly listen?: (camera: B.Camera) => void) {
        this.scene = scene
        this.awareness = awareness
        const camera = this.camera = new B.FreeCamera("spectator-camera", B.Vector3.Zero(), scene, false)
        camera.inputs.clear()
        camera.parent = stage
        camera.fovMode = B.Camera.FOVMODE_VERTICAL_FIXED
        camera.rotationQuaternion = B.Quaternion.Identity()

        if (!document.getElementById(STYLE_ID)) {
            const style = document.createElement("style")
            style.id = STYLE_ID
            style.textContent = STYLE
            document.head.append(style)
        }
        const element = this.element = document.createElement("div")
        element.id = "wj-spectator"
        element.setAttribute("role", "status")
        element.dataset.state = "waiting"
        element.innerHTML = `
            <div class="wj-spectator-card">
                <div class="wj-spectator-dot" aria-hidden="true"></div>
                <h1>En attente de la projection</h1>
                <p>Vous êtes spectateur. Le spectacle apparaîtra ici dès que le réalisateur lancera la projection.</p>
                <p class="wj-spectator-status" data-director="absent"></p>
            </div>
            <div class="wj-spectator-actions">
                <button class="wj-spectator-vr" type="button" hidden>Entrer en VR</button>
                <button class="wj-spectator-leave" type="button">Quitter la session</button>
            </div>`
        element.querySelector(".wj-spectator-leave")!.addEventListener("click", () => { document.defaultView!.location.hash = buildHash(ROUTES.SESSIONS) })
        document.body.append(element)
        document.body.classList.add("wj-spectator")

        desktopControls.hold(HOLDER)
        const inputs = InputManager.getInstance()
        inputs.pointer.disableFor(HOLDER)
        inputs.movement.disableFor(HOLDER)

        this.glide = scene.onBeforeRenderObservable.add(() => this.step())
        this.stopXR = this.offerHeadset(element.querySelector<HTMLButtonElement>(".wj-spectator-vr")!)
        awareness.on("change", this.onChange)
        this.follow()
    }

    /** Whether the director's projection is shown, for checks. */
    get live(): boolean {
        return this.target !== null
    }

    /** Whether the spectator watches in the cinema of a headset, and whether its screen shows the projection. */
    get cinemaState(): { open: boolean, live: boolean } {
        return { open: this.cinema !== null, live: this.cinema?.live ?? false }
    }

    /**
     * Watches in the cinema, through `viewer`: the headset's camera, once in the headset. Exposed for checks, where
     * a plain camera stands for the headset.
     */
    openCinema(viewer: B.Camera): void {
        if (this.cinema) return
        this.viewer = viewer
        let utility: B.UtilityLayerRenderer | null = null
        try { utility = SceneManager.getInstance().getUtilityLayer() } catch { /* no utility layer */ }
        this.cinema = new SpectatorCinema(this.scene, viewer, this.camera, utility)
        this.refresh()
    }

    /** Back from the headset to the page. */
    closeCinema(): void {
        if (!this.cinema) return
        this.cinema.dispose()
        this.cinema = null
        this.viewer = null
        this.refresh()
    }

    /** The VR button, where the browser has a headset, and the cinema while the spectator wears it. */
    private offerHeadset(button: HTMLButtonElement): () => void {
        const xr = XRPlatform.getInstance()?.xrHelper
        if (!xr?.baseExperience) return () => {}
        const experience = xr.baseExperience
        button.hidden = false
        button.addEventListener("click", () => {
            void experience.enterXRAsync("immersive-vr", "local-floor").catch(error => console.warn("[Spectator] Could not enter VR:", error))
        })
        const observer = experience.onStateChangedObservable.add(state => {
            if (state === B.WebXRState.IN_XR) this.openCinema(experience.camera)
            else if (state === B.WebXRState.NOT_IN_XR) this.closeCinema()
        })
        return () => experience.onStateChangedObservable.remove(observer)
    }

    private follow(): void {
        this.showStatus()
        const pose = projectionOf(this.awareness)
        const wasLive = this.target !== null
        this.target = pose
        if (pose && (!wasLive || this.isCut(pose))) this.place(pose)
        if (!!pose !== wasLive) this.refresh()
    }

    /** Says on the waiting card whether a director is there at all, so that a spectator knows what is awaited. */
    private showStatus(): void {
        const status = this.element.querySelector<HTMLElement>(".wj-spectator-status")
        if (!status) return
        const { director, others } = presence(this.awareness)
        status.dataset.director = director ? "present" : "absent"
        status.dataset.others = String(others)
        status.textContent = director
            ? "Le réalisateur est connecté. La projection n’est pas encore lancée."
            : others > 0
                ? `Aucun réalisateur parmi les ${others} autre${others > 1 ? "s" : ""} participant${others > 1 ? "s" : ""} visible${others > 1 ? "s" : ""}.`
                : "Personne d’autre n’est visible dans la session. Si le réalisateur est déjà là, la connexion entre vos appareils ne passe pas."
    }

    /**
     * Shows what there is to see: in the headset, the projection or the waiting card on the cinema's screen; on the
     * page, the session through the projection, or the waiting screen. The spectator hears from the projection.
     */
    private refresh(): void {
        const live = this.target !== null
        this.element.dataset.state = live ? "live" : "waiting"
        if (this.cinema) {
            this.cinema.show(live)
            this.listen?.(live ? this.camera : this.viewer!)
            return
        }
        if (live && this.scene.activeCamera !== this.camera) {
            this.previous = this.scene.activeCamera
            this.scene.activeCamera = this.camera
            this.listen?.(this.camera)
        } else if (!live && this.scene.activeCamera === this.camera) {
            // Back from a headset, the scene may have handed the projection's camera back as the page's own
            if (this.previous) this.scene.activeCamera = this.previous
            if (this.scene.activeCamera) this.listen?.(this.scene.activeCamera)
            this.previous = null
        }
    }

    private place(pose: ProjectedPose): void {
        const camera = this.camera
        camera.position.set(...pose.position)
        camera.rotationQuaternion!.set(...pose.rotation)
        camera.fov = pose.fov
        camera.minZ = pose.near
        camera.maxZ = pose.far
    }

    private isCut(pose: ProjectedPose): boolean {
        const camera = this.camera
        const distance = B.Vector3.Distance(camera.position, B.Vector3.FromArray(pose.position))
        const dot = Math.min(1, Math.abs(B.Quaternion.Dot(camera.rotationQuaternion!, B.Quaternion.FromArray(pose.rotation))))
        return distance > CUT_DISTANCE || 2 * Math.acos(dot) > CUT_ANGLE
    }

    /** Glides towards the last framing received, between two messages of the director. */
    private step(): void {
        const pose = this.target
        if (!pose) return
        const seconds = this.scene.getEngine().getDeltaTime() / 1000
        const k = 1 - Math.exp(-seconds / GLIDE_SECONDS)
        const camera = this.camera
        B.Vector3.LerpToRef(camera.position, B.Vector3.FromArray(pose.position), k, camera.position)
        B.Quaternion.SlerpToRef(camera.rotationQuaternion!, B.Quaternion.FromArray(pose.rotation), k, camera.rotationQuaternion!)
        camera.fov += (pose.fov - camera.fov) * k
        camera.minZ = pose.near
        camera.maxZ = pose.far
    }

    dispose(): void {
        this.awareness.off("change", this.onChange)
        this.scene.onBeforeRenderObservable.remove(this.glide)
        this.stopXR()
        this.closeCinema()
        this.target = null
        this.refresh()
        this.element.remove()
        this.element.ownerDocument.body.classList.remove("wj-spectator")
        desktopControls.release(HOLDER)
        const inputs = InputManager.getInstance()
        inputs.pointer.enableFor(HOLDER)
        inputs.movement.enableFor(HOLDER)
        this.camera.dispose()
    }
}
