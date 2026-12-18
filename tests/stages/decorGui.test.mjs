import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as B from '@babylonjs/core';
import { createDecorGui } from '../../src/decors/createDecorFactory.ts';
import { createConcertGui } from '../../src/concerts/createConcertGui.ts';
import { ConcertDisplayRegistry } from '../../src/concerts/ConcertDisplayRegistry.ts';
import { DECOR_CATALOG } from '../../src/decors/catalog.ts';
const read = async path => JSON.parse(await readFile(new URL('../../public/assets/' + path, import.meta.url), 'utf8'));
test('an added screen borrows the console output, survives native asset restoration and releases all owned geometry', async () => {
    const engine = new B.NullEngine(), scene = new B.Scene(engine); void scene.defaultMaterial;
    const stats = () => ({ meshes: scene.meshes.length, materials: scene.materials.length, textures: scene.textures.length,
        lights: scene.lights.length, cameras: scene.cameras.length, transforms: scene.transformNodes.length });
    const initial = stats(), registry = new ConcertDisplayRegistry(), context = { babylon: B, scene };
    const entry = DECOR_CATALOG.find(entry => entry.decorKind === 'screen');
    const source = await read('decors/screen.json');
    const screen = createDecorGui(context, source, entry, .2, registry);
    const concert = createConcertGui(context, await read('concerts/concert-1.json'), .2);
    const unregister = registry.registerConcert(concert);
    const surface = () => screen.meshes.find(mesh => mesh.metadata?.category === 'video-surface');
    try {
        assert.equal(surface().material.name, 'concert-feed-1'); assert.equal(concert.feedCount(), 3);
        const saved = screen.getAsset(); saved.content.objects[0].scale[0] = 2;
        const previous = screen.boundsMesh;
        assert.equal(screen.restore(saved), true); assert.ok(previous.isDisposed());
        assert.equal(surface().material.name, 'concert-feed-1'); assert.equal(concert.feedCount(), 3);
        const changed = concert.getAsset(); changed.routing = [2, 2, 2]; changed.stage.content.floor = 'dark';
        concert.restore(changed);
        assert.equal(surface().material.name, 'concert-feed-2'); assert.equal(concert.feedCount(), 1);
        unregister(); assert.notEqual(surface().material.name, 'concert-feed-2');
    } finally { unregister(); await screen.dispose(); await concert.dispose();
        assert.deepEqual(stats(), initial); scene.dispose(); engine.dispose(); }
});
