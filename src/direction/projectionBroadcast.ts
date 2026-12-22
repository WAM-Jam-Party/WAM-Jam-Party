import type * as B from "@babylonjs/core";

/**
 * What the director projects, as the spectators of the session receive it: the pose of the general camera of the
 * VirtualCam director, in the director's stage (DirectionView.stage), while a projection is on.
 *
 * It travels in the awareness of the room, not in the document: it changes many times a second while the director
 * frames, it is nothing to save with the session, and it disappears on its own when the director leaves.
 */
export interface ProjectedPose {
    readonly position: readonly [number, number, number]
    /** Quaternion x, y, z, w. */
    readonly rotation: readonly [number, number, number, number]
    /** Vertical field of view, in radians. */
    readonly fov: number
    readonly near: number
    readonly far: number
}

/** The field of the director's awareness state holding the projected pose, null when nothing is projected. */
export const PROJECTION_FIELD = "projection"

/** The part of the room's awareness (y-protocols) the projection uses. */
export interface ProjectionAwareness {
    readonly clientID: number
    getStates(): Map<number, Record<string, unknown>>
    setLocalStateField(field: string, value: unknown): void
    on(event: "change", listener: () => void): void
    off(event: "change", listener: () => void): void
}

/** How often the director's framing is sent, at most. The spectators glide from one to the next. */
const SEND_INTERVAL_MS = 100

function finite(values: unknown, length: number): values is number[] {
    return Array.isArray(values) && values.length === length && values.every(value => typeof value === "number" && Number.isFinite(value))
}

/** A pose read from another participant's awareness, or null when there is none or it cannot be used. */
export function readProjectedPose(value: unknown): ProjectedPose | null {
    if (!value || typeof value !== "object") return null
    const pose = value as Record<string, unknown>
    if (!finite(pose.position, 3) || !finite(pose.rotation, 4)) return null
    if (!finite([pose.fov, pose.near, pose.far], 3)) return null
    const fov = pose.fov as number, near = pose.near as number, far = pose.far as number
    if (fov <= 0 || fov >= Math.PI || near <= 0 || far <= near) return null
    return {
        position: pose.position as unknown as ProjectedPose["position"],
        rotation: pose.rotation as unknown as ProjectedPose["rotation"],
        fov, near, far,
    }
}

/** The projection of the session: the pose the director publishes, if a director publishes one. */
export function projectionOf(awareness: ProjectionAwareness): ProjectedPose | null {
    for (const [client, state] of awareness.getStates()) {
        if (client === awareness.clientID || state?.director !== true) continue
        const pose = readProjectedPose(state[PROJECTION_FIELD])
        if (pose) return pose
    }
    return null
}

/**
 * Who the spectator sees in the session, projecting or not: whether a director is connected, and how many other
 * participants there are. What the waiting screen tells the spectator, to tell a projection not launched yet from
 * a connection that does not reach anyone.
 */
export function presence(awareness: ProjectionAwareness): { director: boolean, others: number } {
    let director = false, others = 0
    for (const [client, state] of awareness.getStates()) {
        if (client === awareness.clientID) continue
        others++
        if (state?.director === true) director = true
    }
    return { director, others }
}

function poseOf(camera: B.FreeCamera): ProjectedPose {
    const round = (value: number) => Math.round(value * 10_000) / 10_000
    const p = camera.position, q = camera.rotationQuaternion!
    return {
        position: [round(p.x), round(p.y), round(p.z)],
        rotation: [round(q.x), round(q.y), round(q.z), round(q.w)],
        fov: round(camera.fov), near: camera.minZ, far: camera.maxZ,
    }
}

/**
 * Publishes, from the director's computer, what the general camera of the director films while `projecting()`
 * says a projection is on, and nothing otherwise. The camera's pose is read in its parent, the director's stage.
 * Returns the function that stops publishing and withdraws the projection.
 */
export function broadcastProjection(scene: B.Scene, camera: B.FreeCamera, projecting: () => boolean, awareness: ProjectionAwareness): () => void {
    let sent = "null", last = -Infinity
    const send = (pose: ProjectedPose | null) => {
        const key = JSON.stringify(pose)
        if (key === sent) return
        sent = key
        awareness.setLocalStateField(PROJECTION_FIELD, pose)
    }
    send(null)
    const observer = scene.onAfterRenderObservable.add(() => {
        const now = performance.now()
        const pose = projecting() && camera.rotationQuaternion ? poseOf(camera) : null
        // The end of a projection goes at once; a framing waits for its turn
        if (pose && now - last < SEND_INTERVAL_MS) return
        last = now
        send(pose)
    })
    return () => {
        scene.onAfterRenderObservable.remove(observer)
        send(null)
    }
}
