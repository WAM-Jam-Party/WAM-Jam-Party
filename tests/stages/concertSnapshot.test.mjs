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

test('multiple root concerts and links to other graph nodes are not accepted as a single concert file', () => {
    const project = snapshotFromEnvironment(asset);
    project.graph.nodes.push(structuredClone(project.graph.nodes[0]));
    assert.throws(() => createConcertSnapshot(project.graph));
    const linked = snapshotFromEnvironment(asset);
    linked.graph.connections.push({ from: 0, to: 0 });
    assert.throws(() => createConcertSnapshot(linked.graph));
});
