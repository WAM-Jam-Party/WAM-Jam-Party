/**
 * What a participant may do in a session.
 *
 * Musicians play and edit the shared world, spectators only watch it. The director is a user the
 * owner of the session designates: on top of what a musician may do, they control the cameras.
 *
 * The access mode of the session decides who is a musician:
 * - open: everyone, as WAM Jam Party has always done.
 * - regulated: the owner, the collaborators they invited, and the director.
 * - closed: nobody edits, everyone watches.
 *
 * A spectator never becomes a musician by themselves: only the owner can, by inviting them.
 */

const ACCESS_MODES = ['open', 'regulated', 'closed'];

/**
 * The access mode of a session, falling back on its visibility for the sessions created before
 * access modes existed.
 */
function accessModeOf(session) {
    if (ACCESS_MODES.includes(session.access_mode)) return session.access_mode;
    return session.is_public ? 'open' : 'regulated';
}

/**
 * @param {object} who
 * @param {'open'|'regulated'|'closed'} who.accessMode
 * @param {string|null|undefined} who.userId The account of the participant, none for a guest
 * @param {string|null|undefined} who.ownerId The owner of the project of the session
 * @param {boolean} who.isCollaborator Whether the owner invited this user to the session
 * @param {string|null|undefined} who.directorId The user designated as director, if any
 * @returns {{ role: 'musician'|'spectator', canEdit: boolean, isDirector: boolean }}
 */
function participantRole({ accessMode, userId, ownerId, isCollaborator, directorId }) {
    const signedIn = typeof userId === 'string' && userId.length > 0;
    const isDirector = signedIn && userId === directorId;
    const isOwner = signedIn && userId === ownerId;

    let canEdit;
    if (accessMode === 'closed') canEdit = false;
    else if (accessMode === 'regulated') canEdit = isOwner || !!isCollaborator || isDirector;
    else canEdit = true;

    return { role: canEdit ? 'musician' : 'spectator', canEdit, isDirector };
}

module.exports = { ACCESS_MODES, accessModeOf, participantRole };
