import * as B from "@babylonjs/core";
import type { CameraDefinition } from "./regie/src/domain/cameras/cameraDefinition.ts";
import { stageLayout } from "./regie/packages/stage-kit/src/domain/concert/concertLayout.ts";
import type { DirectionSnapshot } from "./domain/directionState.ts";
import { screenSurfaceOffset } from "./regie/packages/stage-kit/src/domain/screens/screenDefinition.ts";
import type { ScreenDefinition } from "./regie/packages/stage-kit/src/domain/screens/screenDefinition.ts";
import { frustumSegments } from "./regie/src/domain/cameras/frustumSegments.ts";

/**
 * Turn of the director's stage in the world. Its audience stands towards -z; turned by -90°, it stands
 * towards +x, which is where a participant faces on arrival (see PCPlatform), so the musicians face it.
 */
const STAGE_YAW = -Math.PI / 2

/**
 * Categories of the meshes that are never filmed, the same marks as in the VirtualCam director: a camera filming
 * a screen that shows its own image, another camera's body or the director's preview would loop or show the crew
 * on air.
 */
const CAMERA_HELPER = "camera-helper"
const VIDEO_SURFACE = "video-surface"
/** The director's camera preview, a plane in front of the director's eyes. */
const CAMERA_PREVIEW = "camera-preview"
const NOT_FILMED = new Set([CAMERA_HELPER, VIDEO_SURFACE, CAMERA_PREVIEW])

/**
 * What a capture camera films in WAM: the VirtualCam director only films the meshes of its concert, marked as
 * such; here the concert is the whole world, so everything is filmed but the screens and the cameras.
 */
export function isFilmedInWam(metadata: unknown): boolean {
    return !NOT_FILMED.has((metadata as { category?: string } | null)?.category ?? "")
}

/** What the general projection films: the screens too, as in the VirtualCam director, never the cameras. */
export function isProjectedInWam(metadata: unknown): boolean {
    const category = (metadata as { category?: string } | null)?.category
    return category !== CAMERA_HELPER && category !== CAMERA_PREVIEW
}

interface CameraRig {
    readonly root: B.TransformNode
    readonly camera: B.FreeCamera
    readonly label: B.Mesh
    readonly labelTexture: B.DynamicTexture
    readonly labelMaterial: B.StandardMaterial
    shown: string
}

export interface ScreenSurface {
    readonly definition: ScreenDefinition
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
 * What each screen shows is not decided here: the routing of the VirtualCam director (DirectionScreens) sets the
 * picture of each screen, from the capture cameras this view holds.
 */
export class DirectionView {
    private readonly scene: B.Scene
    private readonly root: B.TransformNode
    private readonly rigs = new Map<number, CameraRig>()
    private readonly screens = new Map<number, ScreenSurface>()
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
        this.cameras = new Map(snapshot.cameras.map(camera => [camera.id, camera]))
        this.refreshAids()
    }

    private camerasPickable = false
    private camerasVisible = false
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
     * Shows the bodies and labels of the capture cameras, or hides them. Only the director sees them: the
     * cameras are their tools, which nobody else can move. Hidden, a camera still films the screens.
     */
    setCamerasVisible(visible: boolean): void {
        this.camerasVisible = visible
        for (const rig of this.rigs.values()) for (const mesh of rig.root.getChildMeshes().concat(rig.label)) mesh.isVisible = visible
    }

    /**
     * Shows the framing aid of a camera, its axis and frustum in yellow, as the director does for the selected
     * camera; null hides it. Only drawn for the participant who asks.
     */
    showAids(camera: number | null): void {
        this.aidsCamera = camera
        this.refreshAids()
    }

    /** The screens, as the routing of the VirtualCam director drives them: their surface and its material. */
    surfaces(): ScreenSurface[] {
        return [...this.screens.values()].sort((a, b) => a.definition.id - b.definition.id)
    }

    /** The capture camera of camera `id`, or undefined when it does not exist. */
    captureCamera(id: number): B.FreeCamera | undefined {
        return this.rigs.get(id)?.camera
    }

    dispose(): void {
        this.aids?.mesh.dispose()
        this.aids = null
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
            mesh.isVisible = this.camerasVisible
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

    private createScreen(definition: ScreenDefinition): ScreenSurface {
        const { id, width, height, position: { x, y, z } } = definition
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
        return { definition, frame, surface, material, shown: "" }
    }

    private disposeScreen(screen: ScreenSurface): void {
        // The picture belongs to the routing, not to the screen showing it
        screen.material.emissiveTexture = null
        screen.material.dispose()
        screen.surface.dispose()
        screen.frame.dispose()
    }

    private flatMaterial(name: string, color: string): B.StandardMaterial {
        const material = new B.StandardMaterial(name, this.scene)
        material.diffuseColor = B.Color3.FromHexString(color)
        material.specularColor = B.Color3.Black()
        return material
    }
}
