// Tests of the shared direction set up: node --test tests/direction (Node strips the types itself).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { DirectionNetwork, restoreDirection, savedDirection } from '../../src/direction/DirectionNetwork.ts';
import { defaultDirection, readDirection, removeCamera, routeScreens } from '../../src/direction/domain/directionState.ts';

/** Two participants whose documents exchange every update, as y-webrtc does. */
function session() {
  const a = new Y.Doc(), b = new Y.Doc();
  a.on('update', (update: Uint8Array, origin: unknown) => { if (origin !== 'peer') Y.applyUpdate(b, update, 'peer'); });
  b.on('update', (update: Uint8Array, origin: unknown) => { if (origin !== 'peer') Y.applyUpdate(a, update, 'peer'); });
  return { a, b };
}

test('the default set up is the director\'s nine cameras and three screens, screen n on camera n', () => {
  const direction = defaultDirection();
  assert.deepEqual(direction.cameras.map((camera) => camera.id), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(direction.screens.map((screen) => screen.name), ['GAUCHE', 'DROITE', 'CENTRE']);
  assert.deepEqual(direction.routing, { 1: 1, 2: 2, 3: 3 });
});

test('nobody has to write anything for everyone to see the same default set up', () => {
  const { a, b } = session();
  assert.deepEqual(new DirectionNetwork(a, false).snapshot(), new DirectionNetwork(b, true).snapshot());
  assert.equal(savedDirection(a), null);
});

test('what the director routes, every participant sees', () => {
  const { a, b } = session();
  const director = new DirectionNetwork(a, true), spectator = new DirectionNetwork(b, false);
  const seen: unknown[] = [];
  spectator.subscribe((snapshot) => seen.push(snapshot.routing));
  director.route([3], 4);
  director.route([1, 2], null);
  assert.deepEqual(spectator.snapshot().routing, { 1: null, 2: null, 3: 4 });
  assert.deepEqual(seen, [{ 1: 1, 2: 2, 3: 3 }, { 1: 1, 2: 2, 3: 4 }, { 1: null, 2: null, 3: 4 }], 'one notification per change');
});

test('a spectator or a musician cannot change anything, and the document stays untouched', () => {
  const { a, b } = session();
  const other = new DirectionNetwork(b, false);
  assert.throws(() => other.route([1], 5), /Only the director/);
  assert.throws(() => other.addCamera([0, 3, -5]), /Only the director/);
  assert.throws(() => other.removeCamera(1), /Only the director/);
  assert.throws(() => other.moveCamera(1, { position: [0, 3, -5], rotation: [0, 0, 0, 1] }), /Only the director/);
  assert.equal(savedDirection(a), null);
  assert.equal(savedDirection(b), null);
});

test('the director adds, moves and removes cameras; a removed camera leaves its screens black', () => {
  const { a, b } = session();
  const director = new DirectionNetwork(a, true), musician = new DirectionNetwork(b, false);
  const added = director.addCamera([4, 3, -6]);
  assert.equal(added.id, 10);
  director.route([2], added.id);
  director.moveCamera(added.id, { position: [5, 3, -6], rotation: [0, 0, 0, 1] });
  assert.deepEqual(musician.snapshot().cameras.find((camera) => camera.id === 10)?.pose.position, [5, 3, -6]);
  director.removeCamera(10);
  assert.equal(musician.snapshot().cameras.some((camera) => camera.id === 10), false);
  assert.equal(musician.snapshot().routing[2], null);
  director.removeCamera(4);
  assert.equal(director.addCamera([0, 3, 0]).id, 4, 'the smallest free number is reused');
});

test('impossible changes are refused with the reason, and change nothing', () => {
  const { a } = session();
  const director = new DirectionNetwork(a, true);
  assert.throws(() => director.route([7], 1), /n’existe plus/);
  assert.throws(() => director.route([1], 42), /inexistante/);
  assert.throws(() => director.moveCamera(1, { position: [0, 99, 0], rotation: [0, 0, 0, 1] }), /hors limites/);
  assert.equal(savedDirection(a), null);
  let snapshot = defaultDirection();
  for (const camera of snapshot.cameras.slice(1)) snapshot = removeCamera(snapshot, camera.id);
  assert.throws(() => removeCamera(snapshot, 1), /au moins une caméra/);
});

test('the set up is saved with the session and restored when it is reopened', () => {
  const { a } = session();
  const director = new DirectionNetwork(a, true);
  director.route([1], 9);
  director.addCamera([0, 4, -3]);
  const saved = JSON.parse(JSON.stringify(savedDirection(a)));

  const reopened = new Y.Doc();
  assert.equal(restoreDirection(reopened, saved), true);
  assert.deepEqual(new DirectionNetwork(reopened, false).snapshot(), director.snapshot());
  assert.equal(restoreDirection(new Y.Doc(), { cameras: 'nope' }), false);
});

test('entries written by a misbehaving peer are ignored, not shown', () => {
  const { a, b } = session();
  new DirectionNetwork(a, true).route([1], 2);
  a.transact(() => {
    a.getMap('direction.cameras').set('3', { id: 3, name: 'far away', pose: { position: [0, 500, 0], rotation: [0, 0, 0, 1] }, fovDegrees: 50, near: 0.1, far: 200 });
    a.getMap('direction.cameras').set('5', { id: 6, name: 'wrong key', pose: { position: [0, 3, 0], rotation: [0, 0, 0, 1] }, fovDegrees: 50, near: 0.1, far: 200 });
    a.getMap('direction.routing').set('2', 'C3');
  });
  const snapshot = new DirectionNetwork(b, false).snapshot();
  assert.equal(snapshot.cameras.some((camera) => camera.id === 3 || camera.id === 5), false);
  assert.equal(snapshot.routing[2], null);
  assert.equal(snapshot.routing[1], 2);
});

test('readDirection keeps the valid part of a saved set up', () => {
  const saved = JSON.parse(JSON.stringify(routeScreens(defaultDirection(), [3], 7)));
  saved.cameras.push({ id: 1, name: 'duplicate', pose: saved.cameras[0].pose, fovDegrees: 50, near: 0.1, far: 200 });
  saved.screens[0].width = 5;
  const read = readDirection(saved);
  assert.ok(read);
  assert.equal(read.cameras.length, 9);
  assert.equal(read.cameras[0].name, 'Ensemble frontal');
  assert.deepEqual(read.screens.map((screen) => screen.id), [2, 3]);
  assert.deepEqual(read.routing, { 2: 2, 3: 7 });
});
