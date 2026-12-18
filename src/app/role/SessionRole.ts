/**
 * What this participant may do in the session, as the server decided when they joined (see
 * server-config/roles.js, which holds the rules).
 *
 * Musicians play and edit the shared world, spectators only watch it. The director is a musician
 * the owner of the session designated, who also controls the cameras.
 */
export type ParticipantRole = "musician" | "spectator"

export interface SessionRole {
    readonly role: ParticipantRole
    readonly isDirector: boolean
}

/** The role of everyone in a session where nothing restricts it: what WAM Jam Party always did. */
export const DEFAULT_ROLE: SessionRole = { role: "musician", isDirector: false }

/**
 * The role from the answer of the server to joining. A server older than roles only says whether
 * the participant may edit, which is enough to tell a musician from a spectator.
 */
export function sessionRoleOf(join: { role?: string, canEdit?: boolean, isDirector?: boolean }): SessionRole {
    const role: ParticipantRole = join.role === "spectator" || join.role === "musician"
        ? join.role
        : join.canEdit === false ? "spectator" : "musician"
    return { role, isDirector: join.isDirector === true }
}

/** How the role is named to the participant */
export function roleLabel({ role, isDirector }: SessionRole): string {
    if (isDirector) return "🎬 Director"
    return role === "spectator" ? "👁 Spectator" : "🎵 Musician"
}

/** The fields this participant announces to the others through the awareness of the room */
export function roleAwareness({ role, isDirector }: SessionRole): { role: ParticipantRole, director: boolean } {
    return { role, director: isDirector }
}
