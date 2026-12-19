const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { directorSeat } = require('./directorSeat');

/** A session with the participants given, as session_participants holds them. */
function sessionWith(...participants) {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE session_participants (
        participant_id TEXT PRIMARY KEY, session_id TEXT, user_id TEXT,
        last_heartbeat TEXT DEFAULT (datetime('now')), is_director INTEGER DEFAULT 0)`);
    for (const id of participants) {
        db.prepare("INSERT INTO session_participants (participant_id, session_id, user_id) VALUES (?, 's', 'u')").run(id);
    }
    return db;
}

const holders = (db) => db.prepare('SELECT participant_id FROM session_participants WHERE is_director = 1').all().map(r => r.participant_id);

test('the designated user opening the session twice directs once', () => {
    const db = sessionWith('tab1', 'tab2');
    assert.equal(directorSeat(db, 's', 'tab1', true), true);
    assert.equal(directorSeat(db, 's', 'tab2', true), false);
    assert.equal(directorSeat(db, 's', 'tab1', true), true, 'the holder keeps it on each heartbeat');
    assert.deepEqual(holders(db), ['tab1']);
});

test('the second one takes the seat once the first has left', () => {
    const db = sessionWith('tab1', 'tab2');
    directorSeat(db, 's', 'tab1', true);
    db.prepare("DELETE FROM session_participants WHERE participant_id = 'tab1'").run();
    assert.equal(directorSeat(db, 's', 'tab2', true), true);
});

test('a former director gives the seat up, and only then the new one takes it', () => {
    const db = sessionWith('old', 'new');
    directorSeat(db, 's', 'old', true);
    // The owner designates someone else: the new director waits until the old one gives the seat up
    assert.equal(directorSeat(db, 's', 'new', true), false, 'never two directors at once');
    assert.equal(directorSeat(db, 's', 'old', false), false);
    assert.equal(directorSeat(db, 's', 'new', true), true);
    assert.deepEqual(holders(db), ['new']);
});

test('nobody directs when nobody is designated', () => {
    const db = sessionWith('a', 'b');
    assert.equal(directorSeat(db, 's', 'a', false), false);
    assert.equal(directorSeat(db, 's', 'b', false), false);
    assert.deepEqual(holders(db), []);
});

test('a holder silent for too long loses the seat', () => {
    const db = sessionWith('lost', 'back');
    directorSeat(db, 's', 'lost', true);
    db.prepare("UPDATE session_participants SET last_heartbeat = datetime('now', '-31 seconds') WHERE participant_id = 'lost'").run();
    assert.equal(directorSeat(db, 's', 'back', true), true);
    assert.deepEqual(holders(db), ['back']);
    assert.equal(directorSeat(db, 's', 'lost', true), false, 'coming back does not take it back');
});

test('seats of different sessions do not interfere', () => {
    const db = sessionWith('a');
    db.prepare("INSERT INTO session_participants (participant_id, session_id, user_id) VALUES ('x', 'other', 'u')").run();
    assert.equal(directorSeat(db, 's', 'a', true), true);
    assert.equal(directorSeat(db, 'other', 'x', true), true);
});
