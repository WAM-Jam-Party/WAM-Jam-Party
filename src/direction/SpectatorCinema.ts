import * as B from "@babylonjs/core";
import { createCameraFeed } from "./regie/src/infrastructure/babylon/rendering/createCameraFeed.ts";
import { isProjectedInWam } from "./DirectionView.ts";

/**
 * The layer of the cinema: the only one the headset sees, and one no camera of the session films. WAM's meshes
 * stand on the default layers (0x0FFFFFFF), the director's cameras film layer 1.
 */
export const CINEMA_LAYER = 0x10000000

/** The screen, 16:9, as wide as a big home cinema seen from the sofa. */
const SCREEN_WIDTH = 8
const SCREEN_HEIGHT = SCREEN_WIDTH * 9 / 16
const SCREEN_DISTANCE = 7
/** The screen's middle, above the eyes as in a cinema, its bottom edge clear of the floor. */
const SCREEN_RISE = 1
/** The image of the projection, 16:9 as the director's. */
const FEED_SIZE = { width: 1280, height: 720 }

/**
 * Where a spectator in a headset watches the projection: a dark room and a big screen in front of them.
 *
 * In a headset the spectator's head moves the view, so the director's camera cannot be their eyes without making
 * them sick; the projection is shown on a screen instead, filmed on the spectator's own computer by `projected`,
 * the camera following what the director projects. The headset sees nothing but the room and the screen: neither
 * the world around nor WAM's menus. The room follows the spectator where they stand, the screen stays where it was
 * when they put the headset on.
 */
export class SpectatorCinema {
    private readonly scene: B.Scene
    private readonly viewer: B.Camera
    private readonly projected: B.Camera
    private readonly root: B.TransformNode
    private readonly screen: B.Mesh
    private readonly material: B.StandardMaterial
    private readonly waiting: B.DynamicTexture
    private readonly meshes: B.Mesh[] = []
    private readonly follow: B.Observer<B.Scene>
    private readonly utility: B.UtilityLayerRenderer | null
    private readonly utilityRendered: boolean
    private readonly masks = new Map<B.Camera, number>()
    private feed: ReturnType<typeof createCameraFeed> | null = null

    constructor(scene: B.Scene, viewer: B.Camera, projected: B.Camera, utility: B.UtilityLayerRenderer | null) {
        this.scene = scene
        this.viewer = viewer
        this.projected = projected
        const root = this.root = new B.TransformNode("spectator-cinema", scene)
        // Facing where the spectator looks, level
        const forward = viewer.getDirection(B.Axis.Z)
        root.rotation.y = Math.atan2(forward.x, forward.z)
        root.position.copyFrom(viewer.globalPosition)

        const dark = this.material = new B.StandardMaterial("spectator-cinema-screen", scene)
        // As the stage's screens: the picture alone, lit by nothing
        dark.disableLighting = true
        dark.diffuseColor = B.Color3.Black()
        dark.specularColor = B.Color3.Black()
        dark.emissiveColor = B.Color3.Black()
        const screen = this.screen = B.MeshBuilder.CreatePlane("spectator-cinema-screen", { width: SCREEN_WIDTH, height: SCREEN_HEIGHT }, scene)
        screen.position.set(0, SCREEN_RISE, SCREEN_DISTANCE)
        screen.material = dark
        this.add(screen)

        const frame = B.MeshBuilder.CreatePlane("spectator-cinema-frame", { width: SCREEN_WIDTH + 0.3, height: SCREEN_HEIGHT + 0.3 }, scene)
        frame.position.set(0, SCREEN_RISE, SCREEN_DISTANCE + 0.02)
        frame.material = this.flat("spectator-cinema-frame", "#06080a")
        this.add(frame)

        const room = B.MeshBuilder.CreateSphere("spectator-cinema-room", { diameter: 40, segments: 16, sideOrientation: B.Mesh.BACKSIDE }, scene)
        room.material = this.flat("spectator-cinema-room", "#0b1014")
        this.add(room)

        const floor = B.MeshBuilder.CreateDisc("spectator-cinema-floor", { radius: 9, tessellation: 48 }, scene)
        floor.rotation.x = Math.PI / 2
        floor.position.y = -1.6
        floor.material = this.flat("spectator-cinema-floor", "#131b21")
        this.add(floor)

        this.waiting = this.waitingTexture()
        this.material.emissiveTexture = this.waiting

        // Nothing but the cinema in the headset: no menu of the utility layer either
        this.utility = utility
        this.utilityRendered = utility?.shouldRender ?? true
        if (utility) utility.shouldRender = false
        this.follow = scene.onBeforeRenderObservable.add(() => {
            root.position.copyFrom(viewer.globalPosition)
            for (const camera of [viewer, ...viewer.rigCameras]) {
                if (!this.masks.has(camera)) this.masks.set(camera, camera.layerMask)
                camera.layerMask = CINEMA_LAYER
            }
        })
    }

    /** Shows the projection on the screen, or the waiting card. */
    show(live: boolean): void {
        if (live && !this.feed) {
            this.feed = createCameraFeed(this.scene, this.projected, FEED_SIZE, isProjectedInWam)
            this.material.emissiveTexture = this.feed.texture
        } else if (!live && this.feed) {
            this.material.emissiveTexture = this.waiting
            this.feed.dispose()
            this.feed = null
        }
    }

    /** Whether the screen shows the projection, for checks. */
    get live(): boolean {
        return this.feed !== null
    }

    dispose(): void {
        this.scene.onBeforeRenderObservable.remove(this.follow)
        for (const [camera, mask] of this.masks) camera.layerMask = mask
        if (this.utility) this.utility.shouldRender = this.utilityRendered
        this.feed?.dispose()
        this.feed = null
        for (const mesh of this.meshes) { mesh.material?.dispose(); mesh.dispose() }
        this.waiting.dispose()
        this.root.dispose()
    }

    private add(mesh: B.Mesh): void {
        mesh.parent = this.root
        mesh.layerMask = CINEMA_LAYER
        mesh.isPickable = false
        mesh.metadata = { category: "spectator-cinema" }
        this.meshes.push(mesh)
    }

    private flat(name: string, color: string): B.StandardMaterial {
        const material = new B.StandardMaterial(name, this.scene)
        material.disableLighting = true
        material.emissiveColor = B.Color3.FromHexString(color)
        material.backFaceCulling = false
        return material
    }

    private waitingTexture(): B.DynamicTexture {
        const texture = new B.DynamicTexture("spectator-cinema-waiting", { width: 1024, height: 576 }, this.scene, false)
        const context = texture.getContext() as CanvasRenderingContext2D
        const gradient = context.createRadialGradient(512, 230, 20, 512, 288, 600)
        gradient.addColorStop(0, "#1b2a33")
        gradient.addColorStop(1, "#0b1014")
        context.fillStyle = gradient
        context.fillRect(0, 0, 1024, 576)
        context.fillStyle = "#dc9b33"
        context.beginPath()
        context.arc(512, 210, 12, 0, Math.PI * 2)
        context.fill()
        context.textAlign = "center"
        context.fillStyle = "#e7eef3"
        context.font = "600 54px 'Segoe UI', sans-serif"
        context.fillText("En attente de la projection", 512, 300)
        context.fillStyle = "#9fb2bf"
        context.font = "32px 'Segoe UI', sans-serif"
        context.fillText("Le spectacle apparaîtra ici dès que le réalisateur", 512, 370)
        context.fillText("lancera la projection.", 512, 412)
        texture.update()
        return texture
    }
}
