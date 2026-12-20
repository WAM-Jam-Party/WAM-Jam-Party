// Tests of the shared direction set up: node --test tests/direction (Node strips the types itself).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { DirectionNetwork, restoreDirection, savedDirection } from '../../src/direction/DirectionNetwork.ts';
import { addCamera, defaultDirection, readDirection, removeCamera, routeScreens } from '../../src/direction/domain/directionState.ts';
import type { DirectionSnapshot } from '../../src/direction/domain/directionState.ts';
import { readFileSync } from 'node:fs';
import { parseConcertSource } from '../../src/direction/regie/src/domain/concert/concertSource.ts';

/** Two participants whose documents exchange every update, as y-webrtc does. */
function session() {
  const a = new Y.Doc(), b = new Y.Doc();
  a.on('update', (update: Uint8Array, origin: unknown) => { if (origin !== 'peer') Y.applyUpdate(b, update, 'peer'); });
  b.on('update', (update: Uint8Array, origin: unknown) => { if (origin !== 'peer') Y.applyUpdate(a, update, 'peer'); });
  return { a, b };
}

/** Cameras C1…Cn placed by the director, one metre apart. */
function placeCameras(director: DirectionNetwork, count: number): void {
  for (let i = 0; i < count; i++) director.addCamera([i, 3, -6]);
}

/** The default set up with cameras C1…Cn. */
function withCameras(count: number): DirectionSnapshot {
  let snapshot = defaultDirection();
  for (let i = 0; i < count; i++) snapshot = addCamera(snapshot, [i, 3, -6]).snapshot;
  return snapshot;
}

test('a session starts with the three screens of the concert, black, and no camera', () => {
  const direction = defaultDirection();
  assert.deepEqual(direction.cameras, []);
  assert.deepEqual(direction.screens.map((screen) => screen.name), ['GAUCHE', 'DROITE', 'CENTRE']);
  assert.deepEqual(direction.routing, { 1: null, 2: null, 3: null });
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
  placeCameras(director, 4);
  director.route([1, 2, 3], 1);
  spectator.subscribe((snapshot) => seen.push(snapshot.routing));
  director.route([3], 4);
  director.route([1, 2], null);
  assert.deepEqual(spectator.snapshot().routing, { 1: null, 2: null, 3: 4 });
  assert.deepEqual(seen, [{ 1: 1, 2: 1, 3: 1 }, { 1: 1, 2: 1, 3: 4 }, { 1: null, 2: null, 3: 4 }], 'one notification per change');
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
  placeCameras(director, 9);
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

test('the director may remove every camera, and the session stays without any', () => {
  const { a, b } = session();
  const director = new DirectionNetwork(a, true), musician = new DirectionNetwork(b, false);
  placeCameras(director, 2);
  director.route([1], 2);
  director.removeCamera(1);
  director.removeCamera(2);
  assert.deepEqual(musician.snapshot().cameras, []);
  assert.deepEqual(musician.snapshot().routing, { 1: null, 2: null, 3: null });
  assert.equal(director.addCamera([0, 3, 0]).id, 1, 'and starts again from C1');
});

test('impossible changes are refused with the reason, and change nothing', () => {
  const { a } = session();
  const director = new DirectionNetwork(a, true);
  assert.throws(() => director.route([1], 1), /inexistante/, 'no camera yet');
  assert.equal(savedDirection(a), null);
  placeCameras(director, 1);
  assert.throws(() => director.route([7], 1), /n’existe plus/);
  assert.throws(() => director.route([1], 42), /inexistante/);
  assert.throws(() => director.moveCamera(1, { position: [0, 99, 0], rotation: [0, 0, 0, 1] }), /hors limites/);
  assert.throws(() => removeCamera(defaultDirection(), 1), /inexistante/);
});

test('the set up is saved with the session and restored when it is reopened', () => {
  const { a } = session();
  const director = new DirectionNetwork(a, true);
  placeCameras(director, 9);
  director.route([1], 9);
  director.addCamera([0, 4, -3]);
  const saved = JSON.parse(JSON.stringify(savedDirection(a)));

  const reopened = new Y.Doc();
  assert.equal(restoreDirection(reopened, saved), true);
  assert.deepEqual(new DirectionNetwork(reopened, false).snapshot(), director.snapshot());
  assert.equal(restoreDirection(new Y.Doc(), { cameras: 'nope' }), false);
  const empty = new Y.Doc();
  assert.equal(restoreDirection(empty, { cameras: [], screens: defaultDirection().screens, routing: {} }), true, 'a set up without cameras is one');
  assert.deepEqual(new DirectionNetwork(empty, false).snapshot().cameras, []);
});

test('entries written by a misbehaving peer are ignored, not shown', () => {
  const { a, b } = session();
  const director = new DirectionNetwork(a, true);
  placeCameras(director, 2);
  director.route([1], 2);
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
  const saved = JSON.parse(JSON.stringify(routeScreens(routeScreens(withCameras(9), [2], 2), [3], 7)));
  saved.cameras.push({ id: 1, name: 'duplicate', pose: saved.cameras[0].pose, fovDegrees: 50, near: 0.1, far: 200 });
  saved.screens[0].width = 5;
  const read = readDirection(saved);
  assert.ok(read);
  assert.equal(read.cameras.length, 9);
  assert.equal(read.cameras[0].name, saved.cameras[0].name, 'the first of each id is kept');
  assert.deepEqual(read.screens.map((screen) => screen.id), [2, 3]);
  assert.deepEqual(read.routing, { 2: 2, 3: 7 });
});

test('the decor the director chooses reaches everyone, is saved with the session and comes back with it', () => {
  const { a, b } = session();
  const director = new DirectionNetwork(a, true), musician = new DirectionNetwork(b, false);
  assert.equal(musician.decor(), null);
  const festival = parseConcertSource(readFileSync(new URL('../../public/regie-stages/festival.json', import.meta.url), 'utf8'));
  director.setDecor(festival);
  assert.equal(musician.decor()?.name, 'Festival · trois écrans');
  assert.equal(musician.decor()?.content.objects.filter((o) => o.kind === 'screen').length, 3);
  assert.throws(() => musician.setDecor(null), /Only the director/);

  const saved = JSON.parse(JSON.stringify(savedDirection(a)));
  assert.equal(typeof saved.decor, 'string', 'saved, even before any camera');
  const reopened = new Y.Doc();
  assert.equal(restoreDirection(reopened, saved), true);
  assert.equal(new DirectionNetwork(reopened, false).decor()?.name, 'Festival · trois écrans');

  director.setDecor(null);
  assert.equal(musician.decor(), null);
  a.getMap('direction').set('decor', '{"format":"wam-stage","version":9}');
  assert.equal(musician.decor(), null, 'a decor that cannot be read is not shown');
});
