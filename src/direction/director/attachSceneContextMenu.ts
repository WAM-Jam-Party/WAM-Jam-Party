// WAM copy of the VirtualCam director's attachSceneContextMenu (regie/src/infrastructure/babylon/interaction).
// Three changes, each marked « WAM »: what the pointing ray may meet (WAM's world has no « concert » marks), the
// coordinates handed to the director (those of its stage, which WAM turns and moves), and where the menu lives
// (inside #wj-regie, where the director's style sheet applies).
import * as B from "@babylonjs/core";
import { projectionActive } from "../regie/src/application/presentation/projectionMenuModel.ts";
import { sceneMenu } from "../regie/src/application/presentation/sceneMenuModel.ts";
import type { SceneMenuItem, ScenePointing } from "../regie/src/application/presentation/sceneMenuModel.ts";
import type { CatalogResult } from "../regie/src/application/commands/cameraCatalog.ts";
import type { Position3 } from "../regie/src/domain/cameras/cameraDefinition.ts";
import { placementPosition } from "../regie/src/domain/cameras/cameraPlacement.ts";
import type { ProjectionSession } from "../regie/src/domain/projection/projectionSession.ts";
import { sameSource } from "../regie/src/domain/projection/projectionSource.ts";
import type { ProjectionSource } from "../regie/src/domain/projection/projectionSource.ts";

export interface SceneMenuProjection {
    snapshot(): { readonly session: ProjectionSession; readonly source: ProjectionSource }
    setSource(source: ProjectionSource): { readonly ok: boolean }
    stop(): void
}
/** PROJETER of the selected SORTIE; called from the menu click, within the user's activation. */
export interface SceneMenuOutputs { toggle(): Promise<unknown> }
export interface SceneMenuCameras {
    additionRefusal(): string | null
    removalRefusal(id: number): string | null
    add(position: Position3): CatalogResult
    remove(id: number): CatalogResult
}

/** A right click shorter than this distance (CSS px) opens the menu; a longer drag stays a camera pan. */
export const contextClickTolerance = 5

type MeshLike = Pick<B.AbstractMesh, "metadata" | "getClassName">
/** One intersection of the pointing ray, nearest first, with the surface normal at that point. */
export interface PointedHit { readonly mesh: MeshLike; readonly point: Position3; readonly normal: Position3 }
export interface ScenePointed extends ScenePointing {
    /** Surface where a new camera would stand in front; null for the open sky. */
    readonly hit: { readonly point: Position3; readonly normal: Position3 } | null
}

const categoryOf = (mesh: MeshLike) => (mesh.metadata as { category?: unknown } | null)?.category

/**
 * What the right click designates. Camera cases are régie aids: they are listed and looked through, so the place
 * behind them stays reachable for a new camera. The first surface ends the search. Nothing under the pointer (sky)
 * still allows adding a camera along the ray.
 */
export function scenePointingOf(hits: readonly PointedHit[]): ScenePointed {
    const cameras: { id: number }[] = []
    for (const hit of hits) {
        const category = categoryOf(hit.mesh)
        if (category === "camera-helper") {
            const id = (hit.mesh.metadata as { cameraId?: unknown }).cameraId
            // The selection frustum is a thin line, not a case one means to right-click.
            if (typeof id === "number" && hit.mesh.getClassName() !== "LinesMesh" && !cameras.some(camera => camera.id === id)) cameras.push({ id })
            continue
        }
        if (category === "panel") return { cameras, placeable: false, hit: null }
        return { cameras, placeable: true, hit: { point: hit.point, normal: hit.normal } }
    }
    return { cameras, placeable: true, hit: null }
}

// WAM: everything one can see in WAM's world is a surface, as the concert is in the director's; the sky, the
// director's own preview and the gizmos (another scene) are not.
const pickable = (mesh: B.AbstractMesh) => {
    const category = categoryOf(mesh)
    return mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0 && !mesh.infiniteDistance && category !== "camera-preview"
}

/**
 * Right-click menu of the observation view: project what a camera sees (C1 excepted), add a camera at the clicked
 * place, remove a camera. A right drag keeps panning the observer. Native buttons, keyboard navigation, Escape and
 * outside clicks close it; nothing is captured globally.
 *
 * WAM: `stage` is the director's stage, whose coordinates the director works in; `container` holds the menu.
 */
export function attachSceneContextMenu(canvas: HTMLCanvasElement, observer: B.Camera, stage: B.TransformNode, container: HTMLElement, projection: SceneMenuProjection, outputs: SceneMenuOutputs, cameras: SceneMenuCameras, report: (message: string, error: boolean) => void = () => undefined): () => void {
    const scene = observer.getScene()
    const document = canvas.ownerDocument, host = document.defaultView!
    const menu = document.createElement("div")
    menu.className = "projection-menu"
    menu.setAttribute("role", "menu")
    menu.hidden = true
    container.append(menu)
    let press: { id: number; x: number; y: number } | null = null

    // WAM: from the world to the director's stage
    const toStage = () => stage.computeWorldMatrix(true).clone().invert()
    const local = (point: B.Vector3, matrix: B.Matrix) => B.Vector3.TransformCoordinates(point, matrix).asArray() as unknown as Position3
    const localDirection = (vector: B.Vector3, matrix: B.Matrix) => B.Vector3.TransformNormal(vector, matrix).normalize().asArray() as unknown as Position3

    const close = (refocus = false) => {
        if (menu.hidden) return
        menu.hidden = true; menu.replaceChildren()
        if (refocus) canvas.focus({ preventScroll: true })
    }
    const run = (item: SceneMenuItem, pointed: ScenePointed, ray: { origin: Position3; direction: Position3 }) => {
        close(true)
        switch (item.action) {
            case "stop": projection.stop(); return
            case "project": {
                if (!item.target) return
                const state = projection.snapshot()
                if (!sameSource(item.target, state.source) && !projection.setSource(item.target).ok) return
                // Synchronous up to the window opening: still within the click's activation.
                if (!projectionActive(state.session)) void outputs.toggle()
                return
            }
            case "add-camera": {
                let position: Position3
                try { position = placementPosition(ray, pointed.hit) } catch (error) { report(error instanceof Error ? error.message : "Emplacement invalide.", true); return }
                const result = cameras.add(position)
                // WAM: WAM's type check does not narrow the result on `ok`
                report("reason" in result ? result.reason : `C${result.id} ajoutée.`, "reason" in result)
                return
            }
            case "remove-camera": {
                if (item.cameraId === null) return
                const result = cameras.remove(item.cameraId)
                report("reason" in result ? result.reason : `C${result.id} supprimée.`, "reason" in result)
                return
            }
            default:
        }
    }
    const open = (pointed: ScenePointed, ray: { origin: Position3; direction: Position3 }, clientX: number, clientY: number) => {
        const state = projection.snapshot()
        const model = sceneMenu({
            cameras: pointed.cameras.map(({ id }) => ({ id })),
            placeable: pointed.placeable,
        }, { session: state.session, source: state.source, additionRefusal: cameras.additionRefusal(), removalRefusal: id => cameras.removalRefusal(id) })
        if (!model.items.length) return
        const buttons = model.items.map(item => {
            const button = document.createElement("button")
            button.type = "button"
            button.setAttribute("role", "menuitem")
            button.textContent = item.label
            button.disabled = item.disabled
            if (item.hint) button.title = item.hint
            if (item.action) { button.dataset.sceneMenu = item.action; button.addEventListener("click", () => run(item, pointed, ray)) }
            return button
        })
        menu.replaceChildren(...buttons)
        menu.setAttribute("aria-label", "Scène")
        menu.hidden = false
        // Kept inside the window, next to the pointer.
        const width = menu.offsetWidth, height = menu.offsetHeight
        menu.style.left = `${Math.max(4, Math.min(clientX, host.innerWidth - width - 4))}px`
        menu.style.top = `${Math.max(4, Math.min(clientY, host.innerHeight - height - 4))}px`
        buttons.find(button => !button.disabled)?.focus({ preventScroll: true })
    }

    const pointer = scene.onPrePointerObservable.add(info => {
        const event = info.event as PointerEvent
        if (info.type === B.PointerEventTypes.POINTERDOWN) {
            // The 3D panel consumes its own clicks (skip flag): no menu through it.
            press = event.button === 2 && !info.skipOnPointerObservable ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null
            return
        }
        if (!press || event.pointerId !== press.id) return
        const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y) > contextClickTolerance
        if (info.type === B.PointerEventTypes.POINTERMOVE) { if (moved) press = null; return }
        if (info.type !== B.PointerEventTypes.POINTERUP) return
        press = null
        if (moved || event.button !== 2) return
        const { x, y } = info.localPosition
        const matrix = toStage()
        const picking = scene.createPickingRay(x, y, B.Matrix.Identity(), observer)
        const ray = { origin: local(picking.origin, matrix), direction: localDirection(picking.direction, matrix) }
        const hits = (scene.multiPick(x, y, pickable, observer) ?? [])
            .filter(hit => hit.hit && hit.pickedMesh && hit.pickedPoint).sort((a, b) => a.distance - b.distance)
            .map((hit): PointedHit => ({
                mesh: hit.pickedMesh!, point: local(hit.pickedPoint!, matrix),
                normal: localDirection(hit.getNormal(true, true) ?? B.Vector3.Up(), matrix),
            }))
        open(scenePointingOf(hits), ray, event.clientX, event.clientY)
    })
    // The browser's own menu would cover ours on the 3D view.
    const noNativeMenu = (event: Event) => event.preventDefault()
    const outside = (event: Event) => { if (!menu.contains(event.target as Node)) close() }
    const keys = (event: KeyboardEvent) => {
        if (event.key === "Escape") { event.preventDefault(); close(true); return }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
        event.preventDefault()
        const items = [...menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]
        const index = items.indexOf(document.activeElement as HTMLButtonElement)
        items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus()
    }
    const dismiss = () => close()
    canvas.addEventListener("contextmenu", noNativeMenu)
    menu.addEventListener("keydown", keys)
    document.addEventListener("pointerdown", outside, true)
    canvas.addEventListener("wheel", dismiss, { passive: true })
    host.addEventListener("blur", dismiss)
    host.addEventListener("resize", dismiss)
    return () => {
        scene.onPrePointerObservable.remove(pointer)
        canvas.removeEventListener("contextmenu", noNativeMenu)
        menu.removeEventListener("keydown", keys)
        document.removeEventListener("pointerdown", outside, true)
        canvas.removeEventListener("wheel", dismiss)
        host.removeEventListener("blur", dismiss)
        host.removeEventListener("resize", dismiss)
        menu.remove()
    }
}
