import * as B from "@babylonjs/core";
import { observerView } from "../regie/src/domain/cameras/observerView.ts";
import { resetObserver } from "../regie/src/infrastructure/babylon/cameras/createObserver.ts";
import { attachObserverKeyboard } from "../regie/src/infrastructure/babylon/interaction/attachObserverKeyboard.ts";
import type { EditingNavigation } from "../regie/src/application/commands/cameraEditor.ts";
import { desktopControls } from "../../app/platform/desktopControls.ts";
import { InputManager } from "../../xr/inputs/InputManager.ts";

/** Name under which the régie view holds WAM's desktop controls, pointers and movements. */
const HOLDER = "director-regie-view"

/**
 * The régie view: the observer of the VirtualCam director, from which the director watches the stage and works
 * the cameras, on a computer.
 *
 * It is the director's own observer (createObserver): an orbit around the stage, the left drag turning around it,
 * the right drag moving along the floor, the wheel coming closer or going away, Z Q S D or the arrows moving the
 * point looked at, R coming back to the starting view. It stands in the director's stage, so its coordinates are
 * the director's and its starting view is the same.
 *
 * While the director looks through it, the mouse and the keyboard are the régie's: WAM's player and hands, which
 * they otherwise drive, are held (desktopControls, InputManager). Leaving it gives the director back the player's
 * view, where nothing has moved.
 */
export class RegieView {
    readonly observer: B.ArcRotateCamera
    private readonly scene: B.Scene
    private readonly canvas: HTMLCanvasElement
    private readonly listeners = new Set<(active: boolean) => void>()
    private readonly detachKeyboard: () => void
    /** The camera the director looked through before the régie view. */
    private previous: B.Camera | null = null
    /** A gesture on a camera holds the observer still. */
    private suspended = false
    /** What the scene's own pointer picking was before the régie view. */
    private picking: { down?: (mesh: B.AbstractMesh) => boolean, up?: (mesh: B.AbstractMesh) => boolean, move?: (mesh: B.AbstractMesh) => boolean } = {}

    constructor(scene: B.Scene, stage: B.TransformNode) {
        this.scene = scene
        this.canvas = scene.getEngine().getRenderingCanvas()!
        // createObserver, without making it the active camera at once
        const camera = this.observer = new B.ArcRotateCamera("direction-observer", observerView.alpha, observerView.beta, observerView.radius, B.Vector3.FromArray(observerView.target), scene, false)
        camera.parent = stage
        camera.inputs.removeByType("ArcRotateCameraKeyboardMoveInput")
        camera.lowerBetaLimit = 0.1
        camera.upperBetaLimit = Math.PI / 2 - 0.05
        camera.lowerRadiusLimit = 5
        camera.upperRadiusLimit = 100
        camera.panningAxis = new B.Vector3(1, 0, 1)
        camera.wheelDeltaPercentage = 0.01
        camera.minZ = 0.1
        camera.maxZ = 200
        // The canvas takes the keys of the régie view when it has the focus
        if (!this.canvas.hasAttribute("tabindex")) this.canvas.tabIndex = 1
        this.detachKeyboard = attachObserverKeyboard(camera, this.canvas, () => this.active && !this.suspended)
    }

    /** Whether the director looks through the régie view. */
    get active(): boolean {
        return this.scene.activeCamera === this.observer
    }

    /** Looks through the régie view, where it was left. */
    enter(): void {
        if (this.active || this.scene.activeCamera === null) return
        // In a headset the director looks through the headset
        if (this.scene.activeCamera instanceof B.WebXRCamera) return
        this.previous = this.scene.activeCamera
        this.scene.activeCamera = this.observer
        // WAM drives its pointers itself and keeps the scene off the mouse; the observer and the régie's clicks need
        // it, as in the VirtualCam director. Nothing of WAM's world is picked meanwhile: the régie picks for itself.
        const scene = this.scene
        this.picking = { down: scene.pointerDownPredicate, up: scene.pointerUpPredicate, move: scene.pointerMovePredicate }
        scene.pointerDownPredicate = scene.pointerUpPredicate = scene.pointerMovePredicate = () => false
        scene.attachControl()
        if (!this.suspended) this.observer.attachControl(this.canvas, false)
        desktopControls.hold(HOLDER)
        const inputs = InputManager.getInstance()
        inputs.pointer.disableFor(HOLDER)
        inputs.movement.disableFor(HOLDER)
        this.canvas.focus({ preventScroll: true })
        this.listeners.forEach(listener => listener(true))
    }

    /** Gives the director back the view they had before. */
    leave(): void {
        if (!this.active) return
        this.observer.detachControl()
        const scene = this.scene
        scene.detachControl()
        scene.pointerDownPredicate = this.picking.down!
        scene.pointerUpPredicate = this.picking.up!
        scene.pointerMovePredicate = this.picking.move!
        this.scene.activeCamera = this.previous
        this.previous = null
        desktopControls.release(HOLDER)
        const inputs = InputManager.getInstance()
        inputs.pointer.enableFor(HOLDER)
        inputs.movement.enableFor(HOLDER)
        this.listeners.forEach(listener => listener(false))
    }

    /** VUE RÉGIE (R): the starting view of the director, entered if need be. */
    home(): void {
        // Blur clears held movement keys; refocusing resumes navigation without a stuck key
        this.canvas.blur()
        resetObserver(this.observer)
        this.enter()
        this.canvas.focus({ preventScroll: true })
    }

    /** Stops and gives back the observer while the director drags a camera, as the director's editing navigation. */
    readonly navigation: EditingNavigation = {
        suspend: () => {
            if (this.suspended) return
            this.suspended = true
            const camera = this.observer
            camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0
            camera.inertialPanningX = camera.inertialPanningY = 0
            if (this.active) camera.detachControl()
        },
        resume: () => {
            if (!this.suspended) return
            this.suspended = false
            if (this.active) this.observer.attachControl(this.canvas, false)
        },
    }

    /** Calls `listener` whenever the director enters or leaves the régie view. */
    subscribe(listener: (active: boolean) => void): () => void {
        this.listeners.add(listener)
        return () => this.listeners.delete(listener)
    }

    dispose(): void {
        this.leave()
        this.listeners.clear()
        this.detachKeyboard()
        this.observer.dispose()
    }
}
