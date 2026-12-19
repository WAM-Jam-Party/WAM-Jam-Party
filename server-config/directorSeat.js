/**
 * The director's seat of a session: the one connected participant who holds the cameras.
 *
 * The owner designates a user as director (sessions.director_user_id), but a user can be in a session
 * more than once (two tabs, a computer and a headset), and a former director may still be connected
 * when the owner designates someone else. Without a seat, each of them would get the régie, and the
 * session would have two directors. So the designation says who may direct, and the seat says who
 * directs: one participant of the session at a time, marked by session_participants.is_director.
 *
 * The seat is checked when a participant joins and on each of their heartbeats:
 * - a participant no longer designated gives it up;
 * - a designated participant takes it when nobody else holds it, so the next one takes it as soon as
 *   the previous one has left or given it up, never before;
 * - a holder silent for longer than SEAT_TIMEOUT_SECONDS lost their connection and loses the seat.
 */

/** Heartbeats come every 15 s: two of them missed and the holder is gone. */
const SEAT_TIMEOUT_SECONDS = 30;

/**
 * Whether this participant holds the director's seat, taking it when it is free or giving it up when
 * they are no longer designated.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} sessionId
 * @param {string} participantId
 * @param {boolean} designated Whether the user of this participant is the director of the session
 * @returns {boolean}
 */
function directorSeat(db, sessionId, participantId, designated) {
    if (!designated) {
        db.prepare('UPDATE session_participants SET is_director = 0 WHERE participant_id = ? AND is_director = 1').run(participantId);
        return false;
    }

    const holder = db.prepare(`
        SELECT participant_id FROM session_participants
        WHERE session_id = ? AND participant_id != ? AND is_director = 1
        AND datetime(last_heartbeat) > datetime('now', ?)
    `).get(sessionId, participantId, `-${SEAT_TIMEOUT_SECONDS} seconds`);
    if (holder) return false;

    db.prepare('UPDATE session_participants SET is_director = 1 WHERE participant_id = ?').run(participantId);
    // A holder who went silent keeps the mark until the cleanup of the participants removes them
    db.prepare('UPDATE session_participants SET is_director = 0 WHERE session_id = ? AND participant_id != ? AND is_director = 1').run(sessionId, participantId);
    return true;
}

module.exports = { directorSeat, SEAT_TIMEOUT_SECONDS };
