import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { measureFrameBounds } from '../../src/node3d/instance/utils/measureFrameBounds.ts';

const close = (a, b) => assert.ok(Vector3.Distance(a, b) < 1e-4, `${a} ≠ ${b}`);
test('bounds refresh keeps local dimensions through rotation, translation and scaling instead of inflating a world AABB', () => {
    const engine = new NullEngine(), scene = new Scene(engine);
    try {
        const root = new TransformNode('native-frame', scene);
        root.position.set(6, 2, -3); root.scaling.setAll(2);
        root.rotationQuaternion = Quaternion.FromEulerAngles(.3, .8, -.2);
        const box = CreateBox('concert-proxy', { width: 10, height: 4, depth: 6 }, scene);
        box.parent = root; box.isVisible = false;
        const measured = measureFrameBounds([box], root.computeWorldMatrix(true));
        close(measured.size, new Vector3(10, 4, 6)); close(measured.center, root.position);
        const before = box.getWorldMatrix().clone();
        close(measureFrameBounds([box], root.getWorldMatrix()).size, measured.size);
        assert.deepEqual(box.getWorldMatrix().asArray(), before.asArray());
        box.scaling.z = 1.5; box.position.set(1, 0, 0);
        const changed = measureFrameBounds([box], root.getWorldMatrix());
        close(changed.size, new Vector3(10, 4, 9));
        close(changed.center, Vector3.TransformCoordinates(box.position, root.getWorldMatrix()));
    } finally { scene.dispose(); engine.dispose(); }
});

test('removed geometry does not create infinite bounds', () => {
    const engine = new NullEngine(), scene = new Scene(engine);
    try {
        assert.equal(measureFrameBounds([]), null);
        const box = CreateBox('removed', {}, scene); box.dispose();
        assert.equal(measureFrameBounds([box]), null);
    } finally { scene.dispose(); engine.dispose(); }
});
