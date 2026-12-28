import * as B from "@babylonjs/core";
import type { PreviewNavigationEditor } from "../regie/src/infrastructure/browser/preview/attachCameraPreview.ts";
import type { CameraRegistry } from "../regie/src/domain/cameras/cameraRegistry.ts";
import type { CameraId, CameraPose } from "../regie/src/domain/cameras/cameraDefinition.ts";
import { boundedPose } from "../regie/src/domain/cameras/cameraEditing.ts";
import { projectionActive } from "../regie/src/application/presentation/projectionMenuModel.ts";
import type { ProjectionController } from "../regie/src/application/commands/projectionController.ts";

/** What the preview window shows of the draft. */
export interface PreviewDraftState {
    /** Whether the camera chosen in the preview is the one the spectators see now. */
    readonly projected: boolean
    /** The camera whose framing waits to be applied, if any. */
    readonly pending: CameraId | null
}

export interface PreviewDraft {
    /** The editor the preview window moves the camera with. */
    readonly editor: PreviewNavigationEditor
    /** The camera the preview films for camera `id`: its draft while it has one, the camera itself otherwise. */
    cameraOf(id: number): B.Camera | undefined
    snapshot(): PreviewDraftState
    subscribe(listener: () => void): () => void
    /** Sends the draft framing to the camera, so to the projection. */
    apply(): void
    /** Forgets the draft: the preview shows the camera as it is projected. */
    discard(): void
    dispose(): void
}

interface Draft { readonly id: CameraId; pose: CameraPose }

const samePose = (a: CameraPose, b: CameraPose) =>
    [...a.position, ...a.rotation].every((value, index) => Math.abs(value - [...b.position, ...b.rotation][index]) < 1e-6)

/**
 * A draft for the camera preview window (asked on 23 December 2026). In the VirtualCam director, dragging in the
 * preview moves the camera itself, so a projected camera moved there moves what the spectators see at once. In WAM,
 * the projected camera is framed in the preview as a draft instead: a copy of the camera that only the preview
 * films, moved by the same gestures. The projection does not change until APPLIQUER sends the draft to the camera;
 * ANNULER forgets it. Every other camera is moved directly, as in the director, even when it is on a screen.
 *
 * When the camera stops being projected before its draft is applied, the draft goes to the camera: moving it is
 * then what the preview does for any camera that is not projected.
 */
export function createPreviewDraft<T>(dependencies: {
    readonly scene: B.Scene
    /** The director's stage, the parent of the capture cameras. */
    readonly stage: B.TransformNode
    readonly cameras: CameraRegistry
    readonly editor: PreviewNavigationEditor
    readonly projection: ProjectionController<T>
    readonly captureCamera: (id: number) => B.Camera | undefined
    /** Why the camera cannot be moved now (passage, recorded movement), or null. */
    readonly refusal: (id: CameraId) => string | null
    readonly announce: (message: string, error: boolean) => void
}): PreviewDraft {
    const { scene, cameras, editor, projection, announce } = dependencies
    const listeners = new Set<() => void>()
    let draft: Draft | null = null
    /** The pose before the current gesture of the draft, for a cancelled gesture; null when no draft gesture runs. */
    let gesture: CameraPose | null = null
    let disposed = false

    const emit = () => listeners.forEach(listener => listener())
    const projected = (id: CameraId) => {
        const shown = projection.snapshot()
        return shown.source.kind === "camera" && shown.source.id === id && projectionActive(shown.session)
    }
    /** Drops a draft that no longer differs from its camera, so the preview follows the camera again. */
    const settle = () => {
        const camera = draft ? cameras.camera(draft.id) : null
        if (draft && (!camera || samePose(camera.pose, draft.pose))) draft = null
    }

    // The camera the preview films while a draft exists: the capture camera's lens, at the draft's pose
    const lens = new B.FreeCamera("direction-preview-draft", B.Vector3.Zero(), scene, false)
    lens.inputs.clear()
    lens.parent = dependencies.stage
    lens.rotationQuaternion = B.Quaternion.Identity()
    lens.fovMode = B.Camera.FOVMODE_VERTICAL_FIXED
    const frame = scene.onBeforeRenderObservable.add(() => {
        const camera = draft ? cameras.camera(draft.id) : null
        if (!draft || !camera) return
        lens.position.set(...draft.pose.position)
        lens.rotationQuaternion!.set(...draft.pose.rotation)
        lens.fov = camera.fovDegrees * Math.PI / 180
        lens.minZ = camera.near
        lens.maxZ = camera.far
    })

    const apply = (automatic = false) => {
        if (!draft) return
        const { id, pose } = draft
        const reason = dependencies.refusal(id)
        if (reason) { announce(`${reason} Le cadrage de l’aperçu attend.`, true); return }
        try {
            if (cameras.camera(id)) cameras.updatePose(id, pose)
            draft = null; gesture = null
            announce(automatic ? `C${id} n’est plus projetée : le cadrage de l’aperçu lui est appliqué.` : `Cadrage de l’aperçu appliqué à C${id}.`, false)
        } catch (error) { announce(error instanceof Error ? error.message : "Cadrage impossible.", true) }
        emit()
    }

    // A draft whose camera is no longer projected goes to it; one whose camera was removed is dropped
    const follow = () => {
        if (!draft || gesture) return
        if (!cameras.camera(draft.id)) { draft = null; emit(); return }
        if (!projected(draft.id)) apply(true)
    }
    const stops = [projection.subscribe(() => { follow(); emit() }), cameras.subscribe(() => { follow(); emit() })]

    const draftEditor: PreviewNavigationEditor = {
        selected() {
            const camera = editor.selected()
            return draft?.id === camera.id ? { ...camera, pose: draft.pose } : camera
        },
        beginNavigation() {
            const camera = editor.selected()
            if (!projected(camera.id)) { editor.beginNavigation(); return }
            if (draft?.id !== camera.id) draft = { id: camera.id, pose: camera.pose }
            gesture = draft.pose
            emit()
        },
        preview(pose) {
            if (!gesture || !draft) { editor.preview(pose); return }
            draft.pose = boundedPose(pose)
        },
        finish() {
            if (!gesture) { editor.finish(); return }
            gesture = null; settle(); emit()
        },
        cancel() {
            if (!gesture) { editor.cancel(); return }
            if (draft) draft.pose = gesture
            gesture = null; settle(); emit()
        },
        report(error) { editor.report(error) },
        snapshot() { return gesture ? { dragging: true } : editor.snapshot() },
    }

    return {
        editor: draftEditor,
        cameraOf: id => draft?.id === id ? lens : dependencies.captureCamera(id),
        snapshot: () => ({ projected: projected(cameras.snapshot().selectedId), pending: draft && !gesture ? draft.id : null }),
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
        apply: () => apply(),
        discard() { if (!draft) return; draft = null; gesture = null; emit() },
        dispose() {
            if (disposed) return
            disposed = true
            stops.forEach(stop => stop())
            scene.onBeforeRenderObservable.remove(frame)
            lens.dispose()
            listeners.clear()
        },
    }
}

/**
 * The APPLIQUER and ANNULER buttons of the preview window, and the line that says the projected camera is framed as
 * a draft. Shown only for the projected camera.
 */
export function attachPreviewDraft(document: Document, draft: PreviewDraft): () => void {
    const window = document.getElementById("camera-preview")
    const part = <E extends HTMLElement>(name: string) => window?.querySelector<E>(`[data-preview-draft="${name}"]`) ?? null
    const apply = part<HTMLButtonElement>("apply"), discard = part<HTMLButtonElement>("discard"), note = part("note")
    if (!apply || !discard || !note) return () => undefined
    const render = () => {
        const { projected, pending } = draft.snapshot()
        apply.hidden = discard.hidden = pending === null
        note.hidden = !projected && pending === null
        note.textContent = pending !== null
            ? `Brouillon de C${pending} : la projection n’a pas changé. APPLIQUER l’envoie en direct.`
            : "Caméra projetée : le cadrage fait ici reste un brouillon jusqu’à APPLIQUER."
    }
    const onApply = () => draft.apply()
    const onDiscard = () => draft.discard()
    apply.addEventListener("click", onApply)
    discard.addEventListener("click", onDiscard)
    const stop = draft.subscribe(render)
    render()
    return () => {
        stop()
        apply.removeEventListener("click", onApply)
        discard.removeEventListener("click", onDiscard)
    }
}
