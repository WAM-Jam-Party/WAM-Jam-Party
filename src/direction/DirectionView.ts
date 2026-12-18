import * as B from "@babylonjs/core";
import type { CameraDefinition } from "./regie/src/domain/cameras/cameraDefinition.ts";
import { stageLayout } from "./regie/packages/stage-kit/src/domain/concert/concertLayout.ts";
import type { DirectionSnapshot } from "./domain/directionState.ts";
import { screenSurfaceOffset } from "./regie/packages/stage-kit/src/domain/screens/screenDefinition.ts";
import type { ScreenDefinition } from "./regie/packages/stage-kit/src/domain/screens/screenDefinition.ts";
import { routingSources } from "./regie/src/domain/direction/screenRouting.ts";
import { frustumSegments } from "./regie/src/domain/cameras/frustumSegments.ts";

/** Size of the image a camera sends to the screens, 16:9 like the screens. */
export const FEED_WIDTH = 640
export const FEED_HEIGHT = 360
/** A feed is drawn every other frame: half the cost, still fluid on a screen. */
export const FEED_REFRESH_RATE = 2

/**
 * Turn of the director's stage in the world. Its audience stands towards -z; turned by -90°, it stands
 * towards +x, which is where a participant faces on arrival (see PCPlatform), so the musicians face it.
 */
const STAGE_YAW = -Math.PI / 2

/**
 * Categories of the meshes that are never filmed, the same marks as in the VirtualCam director: a camera filming
 * a screen that shows its own image, or another camera's body, would loop or show the crew on air.
 */
const CAMERA_HELPER = "camera-helper"
const VIDEO_SURFACE = "video-surface"
const NOT_FILMED = new Set([CAMERA_HELPER, VIDEO_SURFACE])

interface CameraRig {
    readonly root: B.TransformNode
    readonly camera: B.FreeCamera
    readonly label: B.Mesh
    readonly labelTexture: B.DynamicTexture
    readonly labelMaterial: B.StandardMaterial
    shown: string
}

interface ScreenSurface {
    readonly frame: B.Mesh
    readonly surface: B.Mesh
    readonly material: B.StandardMaterial
    shown: string
}

/**
 * Shows the direction set up in the world: the capture cameras, the screens, and on each screen the image of
 * the camera routed to it. It only draws what it is given; who may change it is decided by DirectionNetwork.
 *
 * The set up is in the coordinates of the VirtualCam director, whose stage floor stands 1.5 m above its ground,
 * centred on z = 10, audience towards -z. Here that stage floor is the floor of the world, centred on the origin,
 * and turned so that the audience stands in front of the musicians (STAGE_YAW).
 *
 * At most one render target per camera on air, shared by every screen showing it, and freed when no screen does.
 */
export class DirectionView {
    private readonly scene: B.Scene
    private readonly root: B.TransformNode
    private readonly rigs = new Map<number, CameraRig>()
    private readonly screens = new Map<number, ScreenSurface>()
    private readonly feeds = new Map<number, B.RenderTargetTexture>()
    private readonly shell: B.StandardMaterial
    private readonly lens: B.StandardMaterial
    private readonly frameMaterial: B.StandardMaterial

    constructor(scene: B.Scene, groundHeight: number) {
        this.scene = scene
        this.root = new B.TransformNode("direction-stage", scene)
        this.root.rotation.y = STAGE_YAW
        // The middle of the director's stage floor lands on the origin of the world, on its floor
        const middle = B.Vector3.TransformCoordinates(new B.Vector3(0, stageLayout.height, stageLayout.centerZ), B.Matrix.RotationY(STAGE_YAW))
        this.root.position.set(-middle.x, groundHeight - middle.y, -middle.z)

        this.shell = this.flatMaterial("direction-camera-shell", "#2b2f36")
        this.lens = this.flatMaterial("direction-camera-lens", "#0d0f12")
        this.frameMaterial = this.flatMaterial("direction-screen-frame", "#15171b")
    }

    /** Brings the world in line with `snapshot`, changing only what differs. */
    show(snapshot: DirectionSnapshot): void {
        const cameras = new Map(snapshot.cameras.map(camera => [camera.id, camera]))
        for (const [id] of this.rigs) if (!cameras.has(id)) this.removeRig(id)
        for (const camera of snapshot.cameras) this.showRig(camera)

        const screens = new Map(snapshot.screens.map(screen => [screen.id, screen]))
        for (const [id, surface] of this.screens) if (!screens.has(id)) { this.disposeScreen(surface); this.screens.delete(id) }
        for (const screen of snapshot.screens) this.showScreen(screen)

        // Feeds of the cameras on air, then what each screen shows
        const onAir = new Set(routingSources(snapshot.routing).filter(id => this.rigs.has(id)))
        for (const [id] of this.feeds) if (!onAir.has(id)) this.removeFeed(id)
        for (const id of onAir) if (!this.feeds.has(id)) this.feeds.set(id, this.createFeed(id))
        for (const [id, surface] of this.screens) {
            const camera = snapshot.routing[id] ?? null
            surface.material.emissiveTexture = camera === null ? null : this.feeds.get(camera) ?? null
            surface.material.emissiveColor = camera === null ? B.Color3.FromHexString("#050608") : B.Color3.Black()
        }
        this.cameras = new Map(snapshot.cameras.map(camera => [camera.id, camera]))
        this.refreshAids()
    }

    private camerasPickable = false
    private cameras = new Map<number, CameraDefinition>()
    private aidsCamera: number | null = null
    private aids: { key: string, mesh: B.LinesMesh } | null = null

    private refreshAids(): void {
        const camera = this.aidsCamera === null ? undefined : this.cameras.get(this.aidsCamera)
        const rig = camera ? this.rigs.get(camera.id) : undefined
        const key = camera && rig ? `${camera.id}:${camera.fovDegrees}:${camera.near}` : ""
        if (this.aids?.key === key) return
        this.aids?.mesh.dispose()
        this.aids = null
        if (!camera || !rig) return
        const lines = frustumSegments(camera.fovDegrees, camera.near).map(line => line.map(point => B.Vector3.FromArray(point)))
        const mesh = B.MeshBuilder.CreateLineSystem(`direction-camera-${camera.id}-aids`, { lines }, this.scene)
        mesh.color = B.Color3.FromHexString("#ffd166")
        mesh.parent = rig.root
        mesh.isPickable = false
        mesh.metadata = { category: CAMERA_HELPER, cameraId: camera.id }
        this.aids = { key, mesh }
    }

    /** The node carrying the director's stage: its coordinates are those of the VirtualCam director. */
    get stage(): B.TransformNode {
        return this.root
    }

    /** The node of a capture camera, moved by the director's gizmos; null when the camera does not exist. */
    rigOf(camera: number): B.TransformNode | null {
        return this.rigs.get(camera)?.root ?? null
    }

    /** Lets the pointers of this participant pick the cameras: only the director's are allowed to. */
    setCamerasPickable(pickable: boolean): void {
        this.camerasPickable = pickable
        for (const rig of this.rigs.values()) for (const mesh of rig.root.getChildMeshes().concat(rig.label)) mesh.isPickable = pickable
    }

    /**
     * Shows the framing aid of a camera, its axis and frustum in yellow, as the director does for the selected
     * camera; null hides it. Only drawn for the participant who asks.
     */
    showAids(camera: number | null): void {
        this.aidsCamera = camera
        this.refreshAids()
    }

    /** The cameras currently on air, for checks and for the director's interface. */
    camerasOnAir(): number[] {
        return [...this.feeds.keys()].sort((a, b) => a - b)
    }

    /** The render target of a camera on air, or null. */
    feedOf(camera: number): B.RenderTargetTexture | null {
        return this.feeds.get(camera) ?? null
    }

    dispose(): void {
        this.aids?.mesh.dispose()
        this.aids = null
        for (const id of [...this.feeds.keys()]) this.removeFeed(id)
        for (const id of [...this.rigs.keys()]) this.removeRig(id)
        for (const surface of this.screens.values()) this.disposeScreen(surface)
        this.screens.clear()
        this.root.dispose()
        for (const material of [this.shell, this.lens, this.frameMaterial]) material.dispose()
    }

    // ---- Cameras ----

    private showRig(definition: CameraDefinition): void {
        const key = JSON.stringify(definition)
        let rig = this.rigs.get(definition.id)
        if (rig?.shown === key) return
        rig ??= this.createRig(definition.id)
        rig.shown = key

        rig.root.position.set(...definition.pose.position)
        rig.root.rotationQuaternion = B.Quaternion.FromArray(definition.pose.rotation)
        rig.camera.fov = definition.fovDegrees * Math.PI / 180
        rig.camera.minZ = definition.near
        rig.camera.maxZ = definition.far
        // A billboard ignores the rotation of its parent, so the label is placed in world coordinates
        const [x, y, z] = definition.pose.position
        B.Vector3.TransformCoordinatesFromFloatsToRef(x, y + .7, z, this.root.computeWorldMatrix(true), rig.label.position)
        this.drawLabel(rig, `C${definition.id}`)
    }

    private createRig(id: number): CameraRig {
        const root = new B.TransformNode(`direction-camera-${id}`, this.scene)
        root.parent = this.root

        // Not made the active camera, even if none is yet: it only feeds the screens
        const camera = new B.FreeCamera(`direction-capture-${id}`, B.Vector3.Zero(), this.scene, false)
        camera.inputs.clear()
        camera.parent = root
        camera.rotationQuaternion = B.Quaternion.Identity()
        camera.fovMode = B.Camera.FOVMODE_VERTICAL_FIXED

        // A camera case looking along +z, as the director draws it
        const body = B.MeshBuilder.CreateBox(`direction-camera-${id}-body`, { width: .8, height: .55, depth: .9 }, this.scene)
        body.parent = root
        body.material = this.shell
        const lens = B.MeshBuilder.CreateCylinder(`direction-camera-${id}-lens`, { diameter: .4, height: .45, tessellation: 16 }, this.scene)
        lens.parent = root
        lens.rotation.x = Math.PI / 2
        lens.position.z = .62
        lens.material = this.lens

        const label = B.MeshBuilder.CreatePlane(`direction-camera-${id}-label`, { width: .6, height: .3 }, this.scene)
        label.billboardMode = B.Mesh.BILLBOARDMODE_ALL
        const labelTexture = new B.DynamicTexture(`direction-camera-${id}-label`, { width: 128, height: 64 }, this.scene, false)
        labelTexture.hasAlpha = true
        const labelMaterial = new B.StandardMaterial(`direction-camera-${id}-label`, this.scene)
        labelMaterial.disableLighting = true
        labelMaterial.emissiveTexture = labelTexture
        labelMaterial.opacityTexture = labelTexture
        labelMaterial.backFaceCulling = false
        label.material = labelMaterial

        for (const mesh of [body, lens, label]) {
            mesh.metadata = { category: CAMERA_HELPER, cameraId: id }
            mesh.isPickable = this.camerasPickable
        }

        const rig: CameraRig = { root, camera, label, labelTexture, labelMaterial, shown: "" }
        this.rigs.set(id, rig)
        return rig
    }

    private drawLabel(rig: CameraRig, text: string): void {
        const context = rig.labelTexture.getContext() as CanvasRenderingContext2D
        context.clearRect(0, 0, 128, 64)
        context.fillStyle = "rgba(10, 12, 16, .8)"
        context.fillRect(0, 0, 128, 64)
        context.fillStyle = "#ffd166"
        context.font = "bold 40px sans-serif"
        context.textAlign = "center"
        context.textBaseline = "middle"
        context.fillText(text, 64, 34)
        rig.labelTexture.update()
    }

    private removeRig(id: number): void {
        const rig = this.rigs.get(id)
        if (!rig) return
        this.removeFeed(id)
        rig.camera.dispose()
        rig.label.dispose()
        rig.labelMaterial.dispose()
        rig.labelTexture.dispose()
        rig.root.dispose()
        this.rigs.delete(id)
    }

    // ---- Screens ----

    private showScreen(definition: ScreenDefinition): void {
        const key = JSON.stringify(definition)
        let surface = this.screens.get(definition.id)
        if (surface?.shown === key) return
        if (surface) this.disposeScreen(surface)
        surface = this.createScreen(definition)
        surface.shown = key
        this.screens.set(definition.id, surface)
    }

    private createScreen({ id, width, height, position: { x, y, z } }: ScreenDefinition): ScreenSurface {
        const frame = B.MeshBuilder.CreateBox(`direction-screen-${id}-frame`, { width: width + .3, height: height + .3, depth: .3 }, this.scene)
        frame.parent = this.root
        frame.position.set(x, y, z)
        frame.material = this.frameMaterial

        // The picture faces the audience, slightly in front of its frame
        const surface = B.MeshBuilder.CreatePlane(`direction-screen-${id}`, { width, height }, this.scene)
        surface.parent = this.root
        surface.position.set(x, y, z - screenSurfaceOffset)
        const material = new B.StandardMaterial(`direction-screen-${id}`, this.scene)
        material.disableLighting = true
        material.diffuseColor = B.Color3.Black()
        material.specularColor = B.Color3.Black()
        surface.material = material

        for (const mesh of [frame, surface]) {
            mesh.metadata = { category: VIDEO_SURFACE, screenId: id }
            mesh.isPickable = false
        }
        return { frame, surface, material, shown: "" }
    }

    private disposeScreen(screen: ScreenSurface): void {
        // The feed belongs to the view, not to the screen showing it
        screen.material.emissiveTexture = null
        screen.material.dispose()
        screen.surface.dispose()
        screen.frame.dispose()
    }

    // ---- Feeds ----

    private createFeed(cameraId: number): B.RenderTargetTexture {
        const feed = new B.RenderTargetTexture(`direction-feed-C${cameraId}`, { width: FEED_WIDTH, height: FEED_HEIGHT }, this.scene, false)
        feed.activeCamera = this.rigs.get(cameraId)!.camera
        feed.refreshRate = FEED_REFRESH_RATE
        feed.wrapU = B.Texture.CLAMP_ADDRESSMODE
        feed.wrapV = B.Texture.CLAMP_ADDRESSMODE
        // Everything in the world but the screens and the cameras themselves, whatever the main camera sees
        feed.renderListPredicate = mesh => !NOT_FILMED.has(mesh.metadata?.category)
        this.scene.customRenderTargets.push(feed)
        return feed
    }

    private removeFeed(cameraId: number): void {
        const feed = this.feeds.get(cameraId)
        if (!feed) return
        this.feeds.delete(cameraId)
        for (const screen of this.screens.values()) if (screen.material.emissiveTexture === feed) screen.material.emissiveTexture = null
        const index = this.scene.customRenderTargets.indexOf(feed)
        if (index >= 0) this.scene.customRenderTargets.splice(index, 1)
        // Not in the middle of a frame that may still be drawing it
        this.scene.onAfterRenderObservable.addOnce(() => feed.dispose())
    }

    private flatMaterial(name: string, color: string): B.StandardMaterial {
        const material = new B.StandardMaterial(name, this.scene)
        material.diffuseColor = B.Color3.FromHexString(color)
        material.specularColor = B.Color3.Black()
        return material
    }
}
