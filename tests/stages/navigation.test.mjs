import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as B from '@babylonjs/core';
import { WorldNavigation, EYE_HEIGHT, eyesOnSurface } from '../../src/navigation/WorldNavigation.ts';
import { createStageGui } from '../../src/stages/createStageGui.ts';
import { STAGE_CATALOG } from '../../src/stages/catalog.ts';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < .02, `${actual} != ${expected}`);
function fixture() {
    const engine = new B.NullEngine(), scene = new B.Scene(engine);
    const box = (name, width, height, depth, position, role) => {
        const mesh = B.MeshBuilder.CreateBox(name, { width, height, depth }, scene);
        mesh.position.copyFrom(position); mesh.isPickable = false; mesh.visibility = 0;
        mesh.metadata = { navigation: role }; mesh.computeWorldMatrix(true); return mesh;
    };
    box('ground', 100, 1, 100, new B.Vector3(0, -2, 0), 'walkable');
    const nav = new WorldNavigation(scene);
    return { engine, scene, box, nav, dispose() { scene.dispose(); engine.dispose(); } };
}

test('human viewpoint: eyes are 1.60 m above the actual support, not 3.10 m above WAM ground', () => {
    const foot = new B.Vector3(2, -1.5, 3), eyes = eyesOnSurface(foot);
    close(eyes.y, .1); close(eyes.y - foot.y, EYE_HEIGHT);
    close(eyesOnSurface(new B.Vector3(2, 0, 3), 1.72).y, 1.72);
});

test('native walking climbs every stair, traverses the deck, descends without shrinking the player', () => {
    const f = fixture();
    try {
        for (let i = 0; i < 4; i++) f.box('step-' + i, 2, (i + 1) * .375, .6,
            new B.Vector3(0, -1.5 + (i + 1) * .1875, i * .6), 'walkable');
        f.box('deck', 8, 1.5, 5, new B.Vector3(0, -.75, 4), 'walkable');
        let foot = new B.Vector3(0, -1.5, -.8), reached = [];
        for (let i = 0; i < 100; i++) {
            foot = f.nav.walk(foot, new B.Vector3(0, 0, .05));
            reached.push(foot.y); close(eyesOnSurface(foot).y - foot.y, 1.6);
        }
        for (const y of [-1.125, -.75, -.375, 0]) assert.ok(reached.some(value => Math.abs(value - y) < .01), 'standing on tread ' + y);
        assert.ok(foot.z > 3); close(foot.y, 0);
        for (let i = 0; i < 100; i++) foot = f.nav.walk(foot, new B.Vector3(0, 0, -.05));
        close(foot.y, -1.5); assert.ok(foot.z < -.5);
    } finally { f.dispose(); }
});

test('a stage side cannot be walked through; a large movement cannot tunnel through a wall', () => {
    const f = fixture();
    try {
        f.box('deck', 6, 1.5, 6, new B.Vector3(0, -.75, 4), 'walkable');
        let foot = f.nav.walk(new B.Vector3(0, -1.5, 0), new B.Vector3(0, 0, 5));
        assert.ok(foot.z < 1); close(foot.y, -1.5);
        f.box('wall', .1, 3, 5, new B.Vector3(4, 0, -5), 'obstacle');
        foot = f.nav.walk(new B.Vector3(0, -1.5, -5), new B.Vector3(10, 0, 0));
        assert.ok(foot.x < 4);
    } finally { f.dispose(); }
});

test('teleportation lands on top faces, stops at sides and refuses solid interiors and low ceilings', () => {
    const f = fixture();
    try {
        f.box('deck', 8, 1.5, 8, new B.Vector3(0, -.75, 5), 'walkable'); f.nav.prepare();
        let hit = f.nav.trace(new B.Vector3(0, 3, 5), new B.Vector3(0, -2, 5), 1.6);
        assert.equal(hit.valid, true); close(hit.point.y, 0);
        hit = f.nav.trace(new B.Vector3(0, -1, 0), new B.Vector3(0, -1, 5), 1.6);
        assert.equal(hit.valid, false);
        const cylinder = B.MeshBuilder.CreateCylinder('screen-cylinder', { height: 6, diameter: 3 }, f.scene);
        cylinder.position.set(-5, 1.5, -5); cylinder.isPickable = false; cylinder.metadata = { navigation: 'obstacle' };
        f.nav.prepare(); assert.equal(f.nav.canStand(new B.Vector3(-5, -1.5, -5), 1.6), false);
        f.box('ceiling', 2, .2, 2, new B.Vector3(0, 1.2, 5), 'obstacle'); f.nav.prepare();
        assert.equal(f.nav.canStand(new B.Vector3(0, 0, 5), 1.6), false);
    } finally { f.dispose(); }
});

test('transformed and deleted stairs use live geometry, with no stale navigation proxy', () => {
    const f = fixture();
    try {
        const step = f.box('step', 2, .3, 1, new B.Vector3(0, -1.35, 0), 'walkable');
        const parent = new B.TransformNode('moved-assembly', f.scene); step.parent = parent;
        parent.position.set(6, 0, 2); parent.rotation.y = Math.PI / 2; f.nav.prepare();
        let hit = f.nav.trace(new B.Vector3(6, 2, 2), new B.Vector3(6, -2, 2), 1.6);
        assert.equal(hit.valid, true); close(hit.point.y, -1.2);
        parent.scaling.setAll(2); f.nav.prepare();
        hit = f.nav.trace(new B.Vector3(6, 2, 2), new B.Vector3(6, -5, 2), 1.6);
        close(hit.point.y, -1.5); // scaled step moved below the host floor
        step.dispose(); f.nav.prepare();
        close(f.nav.trace(new B.Vector3(6, 2, 2), new B.Vector3(6, -2, 2), 1.6).point.y, -1.5);
    } finally { f.dispose(); }
});

test('all six real catalogue stages keep metres and accept a standing landing on their deck', async () => {
    const f = fixture();
    try {
        for (const entry of STAGE_CATALOG) {
            const asset = JSON.parse(await readFile(new URL('../../public/assets/stages/' + entry.file, import.meta.url), 'utf8'));
            asset.include.performers = true;
            const gui = createStageGui({ scene: f.scene, babylon: B }, asset, .2);
            const host = new B.TransformNode('native-unit-host', f.scene); host.scaling.setAll(gui.worldSize * .2); gui.root.parent = host;
            // Same ground constraint used by the native node frame.
            const frame = { position: B.Vector3.Zero(), rotation: B.Quaternion.Identity(), scale: 1 };
            const constrained = gui.groundedFrame(frame, -1.5); if (constrained) host.position.copyFrom(constrained.position);
            host.computeWorldMatrix(true); f.nav.prepare();
            const deck = f.scene.meshes.find(mesh => mesh.name === 'stage-deck'); deck.computeWorldMatrix(true);
            const center = deck.getBoundingInfo().boundingBox.centerWorld;
            const top = deck.getBoundingInfo().boundingBox.maximumWorld.y;
            close(top, 0); // deck 1.50 m above ground -1.50
            const hit = f.nav.trace(new B.Vector3(center.x + 2, top + 3, center.z), new B.Vector3(center.x + 2, top - 1, center.z), 1.6);
            assert.ok(hit?.valid, entry.kind);
            close(eyesOnSurface(hit.point).y - top, 1.6);
            const body = f.scene.meshes.find(mesh => mesh.metadata?.xrNavigationHelper && mesh.metadata?.performer === 'guitarist');
            body.computeWorldMatrix(true); close(body.getBoundingInfo().boundingBox.extendSizeWorld.y * 2, 2.28 * .8);
            await gui.dispose(); host.dispose();
        }
    } finally { f.dispose(); }
});

test('loading a deck underneath the user and removing it restores the actual support, without changing eye height', () => {
    const f = fixture();
    try {
        const deck = f.box('loaded-stage', 8, 1.5, 8, new B.Vector3(0, -.75, 0), 'walkable');
        let foot = f.nav.settle(new B.Vector3(0, -1.5, 0));
        close(foot.y, 0); close(eyesOnSurface(foot).y, 1.6);
        deck.dispose(); foot = f.nav.settle(foot);
        close(foot.y, -1.5); close(eyesOnSurface(foot).y, .1);
    } finally { f.dispose(); }
});

