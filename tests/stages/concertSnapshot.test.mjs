import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createConcertSnapshot, parseConcertFile, snapshotFromEnvironment, serializeConcertSnapshot } from '../../src/concerts/concertSnapshot.ts';

const asset = JSON.parse(await readFile(new URL('../../public/assets/concerts/concert-1.json', import.meta.url), 'utf8'));
test('one project round trip preserves authored objects, cameras, routes and the native instance pose', () => {
    const source = snapshotFromEnvironment(asset, [8, 5, -3]);
    source.graph.nodes[0].data.position.scale = 1.2;
    source.graph.nodes[0].data.concert.routing = [2, 2, null];
    const result = parseConcertFile(serializeConcertSnapshot(source));
    assert.deepEqual(result, source);
    assert.equal(result.graph.nodes.length, 1);
    assert.equal(result.graph.nodes[0].data.concert.cameras.length, 9);
    assert.equal(result.graph.nodes[0].data.concert.stage.include.audience, true);
});

test('an authored full environment can be loaded without creating its components individually', () => {
    const project = parseConcertFile(JSON.stringify(asset));
    assert.equal(project.name, 'Concert 1');
    assert.equal(project.graph.nodes[0].kind, 'aya-concert-1');
    assert.deepEqual(project.graph.nodes[0].data.concert, asset);
});

for (const [label, damage] of [
    ['executable kind', node => { node.kind = 'external:https://example.com/plugin.js'; }],
    ['unknown camera', node => { node.data.concert.routing[1] = 99; }],
    ['infinite scale', node => { node.data.position.scale = Infinity; }],
    ['zero rotation', node => { node.rotation = [0, 0, 0, 0]; }],
    ['wrong position shape', node => { node.position = [1, 2]; }],
]) test(`invalid ${label} is rejected before touching WAM`, () => {
    const project = snapshotFromEnvironment(asset); damage(project.graph.nodes[0]);
    assert.throws(() => createConcertSnapshot(project.graph));
});

test('several concert assemblies round trip together while links to other graph nodes remain rejected', () => {
    const project = snapshotFromEnvironment(asset);
    project.graph.nodes.push(structuredClone(project.graph.nodes[0]));
    project.graph.nodes[1].position = [30, 4, 0];
    const saved = parseConcertFile(serializeConcertSnapshot(createConcertSnapshot(project.graph)));
    assert.equal(saved.graph.nodes.length, 2); assert.deepEqual(saved.graph.nodes[1].position, [30, 4, 0]);
    const linked = snapshotFromEnvironment(asset);
    linked.graph.connections.push({ from: 0, to: 0 });
    assert.throws(() => createConcertSnapshot(linked.graph));
});
test('a project preserves added screens and stage templates as whitelisted native nodes with their own poses', async () => {
    const project = snapshotFromEnvironment(asset);
    const decor = JSON.parse(await readFile(new URL('../../public/assets/decors/screen.json', import.meta.url), 'utf8'));
    project.graph.nodes.push({ kind: 'aya-decor-screen', position: [8, 3, 5], rotation: [0, 0, 0, 1], data: { decor } });
    project.graph.nodes.push({ kind: 'aya-stage-orbit', position: [-10, 0, 8], rotation: [0, 0, 0, 1], data: {} });
    const restored = parseConcertFile(serializeConcertSnapshot(project));
    assert.equal(restored.graph.nodes.length, 3);
    assert.deepEqual(restored.graph.nodes[1].position, [8, 3, 5]);
    assert.deepEqual(restored.graph.nodes[1].data.decor, decor);
    restored.graph.nodes[1].kind = 'aya-decor-speaker';
    assert.throws(() => createConcertSnapshot(restored.graph), /correspond/);
});
test('a project made only of stage templates and accessories can also be saved without a complete concert', async () => {
    const decor = JSON.parse(await readFile(new URL('../../public/assets/decors/plant.json', import.meta.url), 'utf8'));
    const project = createConcertSnapshot({ nodes: [
        { kind: 'aya-stage-orbit', position: [0, 0, 0], rotation: [0, 0, 0, 1], data: {} },
        { kind: 'aya-decor-plant', position: [12, 0, 2], rotation: [0, 0, 0, 1], data: { decor } },
    ], connections: [] });
    assert.equal(parseConcertFile(serializeConcertSnapshot(project)).graph.nodes.length, 2);
});
