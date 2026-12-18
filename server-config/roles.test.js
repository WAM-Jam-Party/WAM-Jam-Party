const { test } = require('node:test');
const assert = require('node:assert/strict');
const { accessModeOf, participantRole } = require('./roles');

const OWNER = 'owner', GUEST = null, FRIEND = 'friend', STRANGER = 'stranger', DIRECTOR = 'director';

function roleOf(accessMode, userId, { collaborator = false, directorId = DIRECTOR } = {}) {
    return participantRole({ accessMode, userId, ownerId: OWNER, isCollaborator: collaborator, directorId });
}

test('an open session keeps everyone a musician, guests included, as before', () => {
    for (const user of [OWNER, GUEST, FRIEND, STRANGER]) {
        assert.deepEqual(roleOf('open', user), { role: 'musician', canEdit: true, isDirector: false });
    }
});

test('a regulated session makes musicians of the owner and their collaborators only', () => {
    assert.equal(roleOf('regulated', OWNER).role, 'musician');
    assert.equal(roleOf('regulated', FRIEND, { collaborator: true }).role, 'musician');
    assert.equal(roleOf('regulated', STRANGER).role, 'spectator');
    assert.equal(roleOf('regulated', GUEST).role, 'spectator');
});

test('a closed session makes a spectator of everyone, the owner included', () => {
    for (const user of [OWNER, FRIEND, DIRECTOR]) {
        assert.deepEqual(roleOf('closed', user, { collaborator: user === FRIEND }), {
            role: 'spectator', canEdit: false, isDirector: user === DIRECTOR,
        });
    }
});

test('the director keeps the rights of a musician on top of directing', () => {
    assert.deepEqual(roleOf('open', DIRECTOR), { role: 'musician', canEdit: true, isDirector: true });
    assert.deepEqual(roleOf('regulated', DIRECTOR), { role: 'musician', canEdit: true, isDirector: true });
});

test('only the designated user is director, and a guest never is', () => {
    assert.equal(roleOf('open', OWNER).isDirector, false);
    assert.equal(roleOf('open', OWNER, { directorId: OWNER }).isDirector, true);
    assert.equal(roleOf('open', GUEST, { directorId: null }).isDirector, false);
    assert.equal(roleOf('open', '', { directorId: '' }).isDirector, false);
    assert.equal(roleOf('open', STRANGER, { directorId: undefined }).isDirector, false);
});

test('sessions older than access modes fall back on their visibility', () => {
    assert.equal(accessModeOf({ is_public: 1 }), 'open');
    assert.equal(accessModeOf({ is_public: 0 }), 'regulated');
    assert.equal(accessModeOf({ is_public: 1, access_mode: 'closed' }), 'closed');
    assert.equal(accessModeOf({ is_public: 1, access_mode: 'locked' }), 'open');
});
