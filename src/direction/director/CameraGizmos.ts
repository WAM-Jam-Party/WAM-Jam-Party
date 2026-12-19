import * as B from "@babylonjs/core";
import type { CameraRegistry } from "../regie/src/domain/cameras/cameraRegistry.ts";
import type { CameraEditor } from "../regie/src/application/commands/cameraEditor.ts";
import type { DirectionView } from "../DirectionView.ts";

/**
 * DÉPLACER and ORIENTER handles on the selected camera: the VirtualCam director's gizmos (createCameraGizmos), on
 * the cameras of the world. Moving uses the world axes, rotating the camera's own; no scale. Each drag is a
 * transaction of the director's camera editor, which bounds the pose and can cancel it.
 */
export function createCameraGizmos(scene: B.Scene, view: DirectionView, registry: CameraRegistry, editor: CameraEditor) {
    const layer = new B.UtilityLayerRenderer(scene)
    layer.setRenderCamera(scene.activeCamera)
    const move = new B.PositionGizmo(layer, 1.5)
    const rotate = new B.RotationGizmo(layer, 32, false, 1.5)
    move.updateGizmoRotationToMatchAttachedMesh = false
    move.planarGizmoEnabled = true
    rotate.updateGizmoRotationToMatchAttachedMesh = true
    move.scaleRatio = rotate.scaleRatio = 1.15
    for (const gizmo of [move.xGizmo, move.yGizmo, move.zGizmo, move.xPlaneGizmo, move.yPlaneGizmo, move.zPlaneGizmo, rotate.xGizmo, rotate.yGizmo, rotate.zGizmo]) gizmo.dragBehavior.detachCameraControls = false

    const safely = (operation: () => void) => {
        try { operation() } catch (error) { editor.cancel(); editor.report(error) }
    }
    for (const gizmo of [move, rotate]) {
        gizmo.onDragStartObservable.add(() => safely(() => editor.begin()))
        gizmo.onDragObservable.add(() => safely(() => {
            if (!editor.snapshot().dragging) return
            const root = view.rigOf(editor.selected().id)
            if (!root?.rotationQuaternion) return
            const { position: p, rotationQuaternion: q } = root
            editor.preview({ position: [p.x, p.y, p.z], rotation: [q.x, q.y, q.z, q.w] })
        }))
        gizmo.onDragEndObservable.add(() => safely(() => editor.finish()))
    }

    // A gizmo moved to another camera keeps its former size until it is drawn: no grip before, as in the director
    let undrawn = 0
    const settle = scene.onAfterRenderObservable.add(() => { if (undrawn > 0 && --undrawn === 0) layer.pickingEnabled = true })
    const sync = () => {
        const state = editor.snapshot()
        if (!state.dragging) { move.releaseDrag(); rotate.releaseDrag() }
        const root = view.rigOf(registry.snapshot().selectedId)
        const moveNode = state.mode === "move" && !state.locked ? root : null
        const rotateNode = state.mode === "rotate" && !state.locked ? root : null
        if (move.attachedNode !== moveNode || rotate.attachedNode !== rotateNode) { undrawn = 3; layer.pickingEnabled = false }
        if (move.attachedNode !== moveNode) move.attachedNode = moveNode
        if (rotate.attachedNode !== rotateNode) rotate.attachedNode = rotateNode
    }
    const unsubscribeEditor = editor.subscribe(sync)
    const unsubscribeCameras = registry.subscribe(sync)
    // The participant may change camera (XR, then back): the handles follow the view
    const followCamera = scene.onActiveCameraChanged.add(() => layer.setRenderCamera(scene.activeCamera))

    let disposed = false
    return {
        /** Editing handle under the pointer: the drawn arrows and rings, or their wider invisible grips as well. */
        isOver(x: number, y: number, grips = true): boolean {
            return !disposed && editor.snapshot().mode !== null && layer.pickingEnabled &&
                !!layer.utilityLayerScene.pick(x, y, mesh => mesh.isPickable && mesh.isEnabled() && mesh.isVisible && (grips || mesh.visibility > 0), false, scene.activeCamera)?.hit
        },
        dispose() {
            if (disposed) return
            disposed = true
            editor.cancel()
            unsubscribeEditor()
            unsubscribeCameras()
            scene.onAfterRenderObservable.remove(settle)
            scene.onActiveCameraChanged.remove(followCamera)
            move.dispose()
            rotate.dispose()
            layer.dispose()
        },
    }
}
