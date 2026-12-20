import * as B from "@babylonjs/core";
import type { CameraDefinition } from "./regie/src/domain/cameras/cameraDefinition.ts";
import { stageLayout } from "./regie/packages/stage-kit/src/domain/concert/concertLayout.ts";
import type { DirectionSnapshot } from "./domain/directionState.ts";
import { screenSurfaceOffset } from "./regie/packages/stage-kit/src/domain/screens/screenDefinition.ts";
import type { ScreenDefinition } from "./regie/packages/stage-kit/src/domain/screens/screenDefinition.ts";
import { frustumSegments } from "./regie/src/domain/cameras/frustumSegments.ts";
import { cameraLabel } from "./regie/src/infrastructure/babylon/ui/cameraLabel.ts";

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

/**
 * What the general projection films: the screens too, as in the VirtualCam director, since they are part of the
 * concert's set; never the cameras nor the director's preview.
 */
export function isProjectedInWam(metadata: unknown): boolean {
    const category = (metadata as { category?: string } | null)?.category
    return category !== CAMERA_HELPER && category !== CAMERA_PREVIEW
}

interface CameraRig {
    readonly root: B.TransformNode
    readonly camera: B.FreeCamera
    readonly body: B.Mesh
    readonly label: B.Mesh
    readonly labelTexture: B.RawTexture
    readonly labelMaterial: B.StandardMaterial
    /** Whether the case and the label are drawn as the selected camera's */
    selected: boolean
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
    private readonly selectedShell: B.StandardMaterial
    private readonly lens: B.StandardMaterial
    private readonly handle: B.StandardMaterial
    private readonly frameMaterial: B.StandardMaterial

    constructor(scene: B.Scene, groundHeight: number) {
        this.scene = scene
        this.root = new B.TransformNode("direction-stage", scene)
        this.root.rotation.y = STAGE_YAW
        // The middle of the director's stage floor lands on the origin of the world, on its floor
        const middle = B.Vector3.TransformCoordinates(new B.Vector3(0, stageLayout.height, stageLayout.centerZ), B.Matrix.RotationY(STAGE_YAW))
        this.root.position.set(-middle.x, groundHeight - middle.y, -middle.z)

        // The cases of the director's capture cameras (createCaptureCameras), the selected one lit in orange
        this.shell = this.caseMaterial("direction-camera-shell", "#477685")
        this.selectedShell = this.caseMaterial("direction-camera-selected", "#dc9b33", true)
        this.lens = this.caseMaterial("direction-camera-lens", "#10232f")
        this.handle = this.caseMaterial("direction-camera-handle", "#a8b7c2")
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
        this.refreshSelection()
    }

    private camerasPickable = false
    private camerasVisible = false
    private cameras = new Map<number, CameraDefinition>()
    /** The director's selected camera, drawn in orange, and whether its frame is shown (AIDES). */
    private selectedCamera: number | null = null
    private aidsVisible = false
    private frustum: { key: string, mesh: B.LinesMesh } | null = null

    private refreshSelection(): void {
        for (const [id, rig] of this.rigs) {
            const selected = id === this.selectedCamera
            if (selected === rig.selected) continue
            rig.selected = selected
            rig.body.material = selected ? this.selectedShell : this.shell
            rig.labelTexture.update(cameraLabel(id, selected))
        }
        // The frame of the selected camera, as the director draws it: its axis and frustum, in yellow
        const camera = this.selectedCamera === null || !this.aidsVisible ? undefined : this.cameras.get(this.selectedCamera)
        const rig = camera ? this.rigs.get(camera.id) : undefined
        const key = camera && rig ? `${camera.id}:${camera.fovDegrees}:${camera.near}` : ""
        if (this.frustum?.key === key) return
        this.frustum?.mesh.dispose()
        this.frustum = null
        if (!camera || !rig) return
        const lines = frustumSegments(camera.fovDegrees, camera.near).map(line => line.map(point => B.Vector3.FromArray(point)))
        const mesh = B.MeshBuilder.CreateLineSystem(`direction-camera-${camera.id}-frustum`, { lines }, this.scene)
        mesh.color = B.Color3.FromHexString("#f2b64c")
        mesh.parent = rig.root
        mesh.isPickable = false
        mesh.isVisible = this.camerasVisible
        mesh.metadata = { category: CAMERA_HELPER, cameraId: camera.id }
        this.frustum = { key, mesh }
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
     * Draws the director's selected camera in orange, with its frame (axis and frustum, in yellow) when the aids are
     * shown, as the director does; null selects none. Only drawn for the participant who asks.
     */
    showSelection(camera: number | null, aidsVisible: boolean): void {
        this.selectedCamera = camera
        this.aidsVisible = aidsVisible
        this.refreshSelection()
    }

    /**
     * The picture of screen `id` as the routing draws it now (a transition may put its own material there), for a
     * screen of the decor that shows the same output; null when there is no such screen.
     */
    screenMaterial(id: number): B.Material | null {
        return this.screens.get(id)?.surface.material ?? null
    }

    /**
     * The screens whose picture a screen of the decor shows instead (DirectionDecor): they leave the world, their
     * picture stays drawn for the decor. The others are back.
     */
    setScreensReplaced(ids: readonly number[]): void {
        this.replaced = new Set(ids)
        for (const [id, screen] of this.screens) this.placeScreen(id, screen)
    }

    private replaced = new Set<number>()

    private placeScreen(id: number, screen: ScreenSurface): void {
        const shown = !this.replaced.has(id)
        screen.frame.setEnabled(shown)
        screen.surface.setEnabled(shown)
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
        this.frustum?.mesh.dispose()
        this.frustum = null
        for (const id of [...this.rigs.keys()]) this.removeRig(id)
        for (const surface of this.screens.values()) this.disposeScreen(surface)
        this.screens.clear()
        this.root.dispose()
        for (const material of [this.shell, this.selectedShell, this.lens, this.handle, this.frameMaterial]) material.dispose()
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
        B.Vector3.TransformCoordinatesFromFloatsToRef(x, y + .95, z, this.root.computeWorldMatrix(true), rig.label.position)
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

        // A camera case looking along +z, with its lens and handle, as the director draws it
        const body = B.MeshBuilder.CreateBox(`direction-camera-${id}-body`, { width: .8, height: .55, depth: .9 }, this.scene)
        body.parent = root
        body.material = this.shell
        const lens = B.MeshBuilder.CreateCylinder(`direction-camera-${id}-lens`, { diameter: .4, height: .45, tessellation: 16 }, this.scene)
        lens.parent = root
        lens.rotation.x = Math.PI / 2
        lens.position.z = .62
        lens.material = this.lens
        const handle = B.MeshBuilder.CreateBox(`direction-camera-${id}-handle`, { width: .12, height: .15, depth: .55 }, this.scene)
        handle.parent = root
        handle.position.y = .35
        handle.material = this.handle

        // Its « Cn » label, drawn in pixels as the director draws it, lit in orange when selected
        const label = B.MeshBuilder.CreatePlane(`direction-camera-${id}-label`, { width: 1.4, height: .7 }, this.scene)
        label.billboardMode = B.Mesh.BILLBOARDMODE_ALL
        const labelTexture = B.RawTexture.CreateRGBATexture(cameraLabel(id, false), 128, 64, this.scene, false, false, B.Texture.NEAREST_SAMPLINGMODE)
        labelTexture.name = `direction-camera-${id}-label`
        const labelMaterial = new B.StandardMaterial(`direction-camera-${id}-label`, this.scene)
        labelMaterial.disableLighting = true
        labelMaterial.specularColor.setAll(.12)
        labelMaterial.diffuseColor = B.Color3.Black()
        labelMaterial.emissiveColor = B.Color3.Black()
        labelMaterial.emissiveTexture = labelTexture
        labelMaterial.backFaceCulling = false
        label.material = labelMaterial

        for (const mesh of [body, lens, handle, label]) {
            mesh.metadata = { category: CAMERA_HELPER, cameraId: id }
            mesh.isPickable = this.camerasPickable
            mesh.isVisible = this.camerasVisible
        }

        const rig: CameraRig = { root, camera, body, label, labelTexture, labelMaterial, selected: false, shown: "" }
        this.rigs.set(id, rig)
        return rig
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
        this.placeScreen(definition.id, surface)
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

    /** A material of the camera cases, as the director's model groups make them. */
    private caseMaterial(name: string, color: string, emissive = false): B.StandardMaterial {
        const material = new B.StandardMaterial(name, this.scene)
        material.diffuseColor = B.Color3.FromHexString(color)
        material.specularColor.setAll(.12)
        if (emissive) {
            material.disableLighting = true
            material.emissiveColor = material.diffuseColor
        }
        return material
    }

    private flatMaterial(name: string, color: string): B.StandardMaterial {
        const material = new B.StandardMaterial(name, this.scene)
        material.diffuseColor = B.Color3.FromHexString(color)
        material.specularColor = B.Color3.Black()
        return material
    }
}
