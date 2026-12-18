import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
const B = { NullEngine, Engine, Scene, Vector3, TransformNode, HemisphericLight, MeshBuilder: { CreateGround, CreateBox } };
import { renderStageAsset, validateStageAsset } from '../../src/stage-kit/index.ts';
import { createStageGui } from '../../src/stages/createStageGui.ts';
import { loadStageAsset, stageAssetUrl, STAGE_CATALOG } from '../../src/stages/catalog.ts';
import { stageNodeFactory } from '../../src/node3d/subs/stages/StageN3D.ts';

const json = await readFile(new URL('../../public/assets/stages/aya-stage-simple.json', import.meta.url), 'utf8');
const asset = validateStageAsset(JSON.parse(json));
function bounds(meshes) {
    const min = new B.Vector3(Infinity, Infinity, Infinity), max = min.negate();
    for (const mesh of meshes) {
        mesh.computeWorldMatrix(true);
        const box = mesh.getBoundingInfo().boundingBox;
        min.minimizeInPlace(box.minimumWorld); max.maximizeInPlace(box.maximumWorld);
    }
    return { min, max, size: max.subtract(min) };
}
function closeVector(a, b) { assert.ok(B.Vector3.Distance(a, b) < 1e-4, `${a} ≠ ${b}`); }

test('catalogue: stage exportée lisible, imagette locale disponible et URL sous préfixe', async () => {
    assert.ok(STAGE_CATALOG.some(entry => entry.kind === 'aya-stage-simple'));
    assert.equal(asset.kind, 'stage'); assert.equal(asset.include.performers, false);
    const png = await readFile(new URL('../../public/assets/stages/' + STAGE_CATALOG[0].thumbnail, import.meta.url));
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(stageAssetUrl(STAGE_CATALOG[0].file, '/wam/'), '/wam/assets/stages/aya-stage-simple.json');
    const loaded = await loadStageAsset('/stage.json', async () => new Response(json));
    assert.deepEqual(loaded, asset);
});

test('chargement: erreurs HTTP, JSON, version et type ne créent pas un objet silencieusement invalide', async () => {
    await assert.rejects(loadStageAsset('/absent', async () => new Response('', { status: 404 })), /404/);
    await assert.rejects(loadStageAsset('/bad', async () => new Response('broken')));
    await assert.rejects(loadStageAsset('/bad', async () => new Response(JSON.stringify({ ...asset, version: 99 }))), /Version/);
    await assert.rejects(loadStageAsset('/bad', async () => new Response(JSON.stringify({ ...asset, version: 1 }))), /version 2/);
});

test('Babylon hôte 8: GUI normalisée, mètres conservés après facteur WAM, déplacement solidaire', async () => {
    const engine = new B.NullEngine(); const scene = new B.Scene(engine);
    try {
        assert.ok(B.Engine.Version.startsWith('8.'), 'The test must run against WAM Babylon, not editor Babylon 9');
        const original = renderStageAsset(scene, asset, { lighting: false });
        const expected = bounds(original.meshes); original.dispose();
        const gui = createStageGui({ scene, babylon: B }, asset, 0.2);
        assert.ok(gui.root instanceof B.TransformNode, 'shared library and host use one Babylon identity');
        const normalized = bounds(gui.meshes);
        assert.ok(Math.max(...normalized.size.asArray()) <= 1.00001);
        closeVector(normalized.min.add(normalized.max), B.Vector3.Zero());
        const host = new B.TransformNode('native-node3d-gui-root', scene);
        gui.root.parent = host; host.scaling.setAll(gui.worldSize * 0.2);
        const before = bounds(gui.meshes); closeVector(before.size, expected.size);
        closeVector(bounds([gui.boundsMesh]).size, expected.size);
        host.position.set(6, 2, -3);
        const after = bounds(gui.meshes);
        closeVector(after.min.subtract(before.min), host.position); closeVector(after.size, before.size);
        await gui.dispose(); host.dispose();
    } finally { scene.dispose(); engine.dispose(); }
});

test('cycle de vie: deux stages indépendantes, sans supprimer les objets ni les lumières de WAM', async () => {
    const engine = new B.NullEngine(); const scene = new B.Scene(engine);
    try {
        const floor = B.MeshBuilder.CreateGround('host-floor', {}, scene);
        const light = new B.HemisphericLight('host-light', B.Vector3.Up(), scene);
        // Babylon lazily owns one fallback material when a mesh is first built.
        void scene.defaultMaterial;
        const initial = { meshes: scene.meshes.length, materials: scene.materials.length, nodes: scene.transformNodes.length };
        const first = createStageGui({ scene, babylon: B }, asset, 0.2);
        const second = createStageGui({ scene, babylon: B }, asset, 0.2);
        await first.dispose(); await first.dispose();
        assert.ok(second.meshes.every(mesh => !mesh.isDisposed() && scene.materials.includes(mesh.material)));
        assert.ok(!floor.isDisposed()); assert.deepEqual(scene.lights, [light]);
        await second.dispose();
        assert.equal(scene.meshes.length, initial.meshes);
        assert.equal(scene.materials.length, initial.materials);
        assert.equal(scene.transformNodes.length, initial.nodes);
        assert.throws(() => createStageGui({ scene, babylon: B }, asset, 0), /Échelle/);
    } finally { scene.dispose(); engine.dispose(); }
});

test('factory: une seule boîte englobe le décor pour la saisie WAM, sans recalcul natif par pièce', async () => {
    const engine = new B.NullEngine(); const scene = new B.Scene(engine);
    try {
        const factory = stageNodeFactory(STAGE_CATALOG[0], async context => createStageGui(context, asset, 0.2));
        const gui = await factory.createGUI({ scene, babylon: B });
        const nativeBox = [];
        const node = await factory.create({ addToBoundingBox: mesh => nativeBox.push(mesh) }, gui);
        assert.deepEqual(nativeBox, [gui.boundsMesh]);
        closeVector(bounds(nativeBox).size, bounds(gui.meshes).size);
        assert.ok(factory.tags.includes('stage')); assert.deepEqual(node.getStateKeys(), []);
        await node.dispose(); await gui.dispose();
    } finally { scene.dispose(); engine.dispose(); }
});
