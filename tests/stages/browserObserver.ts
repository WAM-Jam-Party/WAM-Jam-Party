// Read-only observer for the separate integration build. Actions use real mouse/keys.
import { Matrix, Vector3 } from '@babylonjs/core';
import { Node3dManager } from '../../src/app/node3d/Node3dManager';
import { SceneManager } from '../../src/app/SceneManager';
import { ShopMenuSystem } from '../../src/app/menu/ShopMenuSystem';
import { InputManager } from '../../src/xr/inputs/InputManager';

function project(point: Vector3) {
    const scene = SceneManager.getInstance().getScene(), engine = scene.getEngine();
    const screen = Vector3.Project(point, Matrix.Identity(), scene.getTransformMatrix(),
        scene.activeCamera!.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight()));
    return { x: screen.x, y: screen.y };
}

export function snapshot() {
    const scene = SceneManager.getInstance().getScene();
    return {
        nodes: [...Node3dManager.getInstance().getRegistry().nodes.entries()]
            .map(([id, node]) => ({ id, label: node.factory.label, tags: node.factory.tags })),
        stages: [...Node3dManager.getInstance().getRegistry().nodes.entries()]
            .filter(([, node]) => node.factory.tags.includes('stage'))
            .map(([id, node]) => ({ id, label: node.factory.label, held: node.isHeld,
                position: node.boundingBoxMesh.absolutePosition.asArray(),
                size: node.boundingBoxMesh.getBoundingInfo().boundingBox.extendSize.scale(2).multiply(node.boundingBoxMesh.scaling).asArray(),
                worldBounds: node.boundingBoxMesh.getBoundingInfo().boundingBox.extendSizeWorld.scale(2).asArray(),
                screen: project(node.boundingBoxMesh.absolutePosition),
            })),
        target: InputManager.getInstance().right?.pointer.targetMesh?.name,
        camera: scene.activeCamera!.globalPosition.asArray(),
    };
}

export function controlPoint(label: string) {
    // Test-only access to the GUI texture; no application control is changed.
    const menu = ShopMenuSystem.getInstance().menu as any;
    if (!menu?.isVisible || !menu.texture) return null;
    const controls = menu.texture.rootContainer.getDescendants(false);
    const button = controls.find((control: any) => control.textBlock?.text === label ||
        (control.name === 'container' && control.getDescendants(false).some((child: any) => child.text === label)));
    if (!button) return null;
    const measure = button._currentMeasure, size = menu.texture.getSize();
    if (!measure.width || !measure.height) return null;
    const local = new Vector3((measure.left + measure.width / 2) / size.width - 0.5,
        0.5 - (measure.top + measure.height / 2) / size.height, 0);
    return project(Vector3.TransformCoordinates(local, menu._plane.computeWorldMatrix(true)));
}
