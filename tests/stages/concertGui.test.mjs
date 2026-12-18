import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as B from '@babylonjs/core';
import { createConcertGui } from '../../src/concerts/createConcertGui.ts';
import { concertNodeFactory } from '../../src/node3d/subs/stages/ConcertN3D.ts';

const asset = JSON.parse(await readFile(new URL('../../public/assets/concerts/concert-1.json', import.meta.url), 'utf8'));
test('complete concert uses native buttons, persists routing and replaces its owned geometry/cameras without leaks', async () => {
    const engine = new B.NullEngine(), scene = new B.Scene(engine); void scene.defaultMaterial;
    const initial = { meshes: scene.meshes.length, materials: scene.materials.length, textures: scene.textures.length, cameras: scene.cameras.length };
    const host = new B.TransformNode('native-gui-parent', scene);
    const registered = new Set(), buttons = new Map(), changed = [], observers = [];
    const onMove = new B.Observable(), onRelease = new B.Observable();
    let frame = { position: new B.Vector3(3, 10, 5), rotation: B.Quaternion.FromEulerAngles(.3, .8, .2), scale: 1 };
    const factory = concertNodeFactory({ label: 'Concert', description: 'fixture' }, async context => createConcertGui(context, asset, .2), -1.5);
    const gui = await factory.createGUI({ babylon: B, scene });
    gui.root.parent = host; host.scaling.setAll(gui.worldSize * .2);
    const context = {
        addToBoundingBox(mesh) { registered.add(mesh); }, removeFromBoundingBox(mesh) { registered.delete(mesh); },
        createButton(button) { buttons.set(button.id, button); }, removeButton(id) { buttons.delete(id); },
        notifyStateChange(key) { changed.push(key); }, observe(observable, fn) { const observer = observable.add(fn); observers.push(observer); return observer; },
        self: { getFrame: () => frame, setFrame(value) { frame = { ...frame, ...value }; }, onMove, onRelease },
    };
    const node = await factory.create(context, gui);
    try {
        assert.equal(registered.size, 1); assert.equal(buttons.size, 13); assert.equal(gui.feedCount(), 3);
        assert.ok(Math.abs(frame.rotation.toEulerAngles().x) < 1e-5 && Math.abs(frame.rotation.toEulerAngles().z) < 1e-5);
        assert.equal(frame.position.x, 3); assert.equal(frame.position.z, 5);
        buttons.get('concert-camera-C2').press(); buttons.get('concert-screen-1').press();
        assert.deepEqual((await node.getState('concert')).routing, [2, 2, 3]);
        assert.equal(gui.feedCount(), 2); assert.ok(changed.includes('concert'));
        const saved = await node.getState('concert'); saved.stage.content.floor = 'dark'; saved.cameras[1].fovDegrees = 62;
        const previous = gui.boundsMesh;
        await node.setState('concert', saved);
        assert.ok(previous.isDisposed()); assert.equal(registered.size, 1); assert.ok(registered.has(gui.boundsMesh));
        assert.equal((await node.getState('concert')).cameras[1].fovDegrees, 62);
        assert.deepEqual((await node.getState('concert')).routing, [2, 2, 3]);
        assert.equal(gui.feedCount(), 2); assert.equal(scene.cameras.length, 9); assert.equal(scene.customRenderTargets.length, 2);
        const counts = { meshes: scene.meshes.length, materials: scene.materials.length, textures: scene.textures.length };
        for (let i = 0; i < 3; i++) {
            const next = structuredClone(saved); next.stage.content.floor = i % 2 ? 'dark' : 'wood';
            await node.setState('concert', next);
        }
        assert.deepEqual({ meshes: scene.meshes.length, materials: scene.materials.length, textures: scene.textures.length }, counts);
        assert.equal(scene.customRenderTargets.length, 2);
    } finally {
        observers.forEach(observer => observer.remove()); await node.dispose(); await gui.dispose(); host.dispose(); buttons.clear();
        assert.deepEqual({ meshes: scene.meshes.length, materials: scene.materials.length, textures: scene.textures.length, cameras: scene.cameras.length }, initial);
        scene.dispose(); engine.dispose();
    }
});
test('an authored 18-camera project keeps every camera control separate from the output buttons', async () => {
    const engine = new B.NullEngine(), scene = new B.Scene(engine);
    const extended = structuredClone(asset);
    for (let id = 10; id <= 18; id++) extended.cameras.push({ ...structuredClone(asset.cameras[0]), id, name: 'C' + id });
    const gui = createConcertGui({ babylon: B, scene }, extended, .2);
    try {
        assert.equal(gui.controls.length, 22);
        const bottom = mesh => { mesh.computeWorldMatrix(true); return mesh.getBoundingInfo().boundingBox.minimumWorld.y; };
        const top = mesh => { mesh.computeWorldMatrix(true); return mesh.getBoundingInfo().boundingBox.maximumWorld.y; };
        const cameraBottom = Math.min(...gui.controls.filter(button => button.id.startsWith('concert-camera-')).map(button => bottom(button.meshes[0])));
        const outputTop = Math.max(...gui.controls.filter(button => button.id.startsWith('concert-screen-')).map(button => top(button.meshes[0])));
        assert.ok(cameraBottom > outputTop, 'les dernières caméras restent cliquables sans recouvrir E1/E2/E3');
    } finally { await gui.dispose(); scene.dispose(); engine.dispose(); }
});
