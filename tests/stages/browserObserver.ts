// Read-only observer for the separate integration build. Actions use real mouse/keys.
import { Matrix, Vector3 } from '@babylonjs/core';
import { Node3dManager } from '../../src/app/node3d/Node3dManager';
import { SceneManager } from '../../src/app/SceneManager';
import { ShopMenuSystem } from '../../src/app/menu/ShopMenuSystem';
import { InputManager } from '../../src/xr/inputs/InputManager';
import { HandMenuSystem } from '../../src/app/menu/HandMenuSystem';
import { MenuSystem } from '../../src/app/menu/MenuSystem';
import { AvatarSystem } from '../../src/app/social/AvatarSystem';
import { NetworkManager } from '../../src/network/NetworkManager';

function project(point: Vector3) {
    const scene = SceneManager.getInstance().getScene(), engine = scene.getEngine();
    const screen = Vector3.Project(point, Matrix.Identity(), scene.getTransformMatrix(),
        scene.activeCamera!.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight()));
    return { x: screen.x, y: screen.y };
}

export async function snapshot() {
    const scene = SceneManager.getInstance().getScene();
    const nodes = [...Node3dManager.getInstance().getRegistry().nodes.entries()];
    const concerts = await Promise.all(nodes.filter(([, node]) => node.factory.tags.includes('concert')).map(async ([id, node]) => {
        const gui = (node as any).gui;
        const meshes = gui.meshes.filter((mesh: any) => !mesh.isDisposed() && mesh.getTotalVertices());
        meshes.forEach((mesh: any) => mesh.computeWorldMatrix(true));
        return { id, asset: await node.getState('concert'), position: node.boundingBoxMesh.position.asArray(),
            rotation: node.boundingBoxMesh.rotationQuaternion?.asArray(), scale: node.boundingBoxMesh.scaling.x,
            minimumY: Math.min(...meshes.map((mesh: any) => mesh.getBoundingInfo().boundingBox.minimumWorld.y)),
            pitch: node.boundingBoxMesh.rotationQuaternion?.toEulerAngles().x,
            roll: node.boundingBoxMesh.rotationQuaternion?.toEulerAngles().z,
            feeds: gui.feedCount(),
            controls: [...node.buttons.keys()],
        };
    }));
    return {
        animatedGroundPaused: SceneManager.getInstance().isConcertGroundStatic(),
        accessories: await Promise.all(nodes.filter(([, node]) => node.factory.tags.includes('accessory')).map(async ([id, node]) => ({
            id, kind: node.self.kind, asset: await node.getState('decor'), held: node.isHeld,
            position: node.boundingBoxMesh.position.asArray(), rotation: node.boundingBoxMesh.rotationQuaternion?.asArray(),
            screen: project(node.boundingBoxMesh.absolutePosition),
        }))),
        concerts,
        resources: { meshes: scene.meshes.length, materials: scene.materials.length, textures: scene.textures.length,
            cameras: scene.cameras.length, feeds: scene.customRenderTargets.length,
            utilityMeshes: SceneManager.getInstance().getUtilityLayer().utilityLayerScene.meshes.length },
        menuOpen: !!MenuSystem.getInstance().current_menu,
        nodes: [...Node3dManager.getInstance().getRegistry().nodes.entries()]
            .map(([id, node]) => ({ id, kind: node.self.kind, label: node.factory.label, tags: node.factory.tags })),
        stages: [...Node3dManager.getInstance().getRegistry().nodes.entries()]
            .filter(([, node]) => node.factory.tags.includes('stage'))
            .map(([id, node]) => ({ id, label: node.factory.label, kind: node.self.kind, held: node.isHeld,
                rotation: node.boundingBoxMesh.rotationQuaternion?.toEulerAngles().asArray(),
                position: node.boundingBoxMesh.absolutePosition.asArray(),
                size: node.boundingBoxMesh.getBoundingInfo().boundingBox.extendSize.scale(2).multiply(node.boundingBoxMesh.scaling).asArray(),
                worldBounds: node.boundingBoxMesh.getBoundingInfo().boundingBox.extendSizeWorld.scale(2).asArray(),
                screen: project(node.boundingBoxMesh.absolutePosition),
            })),
        target: InputManager.getInstance().right?.pointer.targetMesh?.name,
        camera: scene.activeCamera!.globalPosition.asArray(),
        forward: scene.activeCamera!.getDirection(Vector3.Forward()).asArray(),
        right: scene.activeCamera!.getDirection(Vector3.Right()).asArray(),
    };
}

export function controlPoint(label: string) {
    // Test-only access to the GUI texture; no application control is changed.
    return menuControlPoint(ShopMenuSystem.getInstance().menu, label);
}
export function handControlPoint(label: string) { return menuControlPoint(HandMenuSystem.getInstance().menu, label); }
export function currentControlPoint(label: string) { return menuControlPoint(MenuSystem.getInstance().current_menu, label); }
export function currentMenuCenter() { return project(MenuSystem.getInstance().current_menu!.plane.absolutePosition); }
export function handMenuCenter() { return project(HandMenuSystem.getInstance().menu.plane.absolutePosition); }
function menuControlPoint(value: unknown, label: string) {
    const menu = value as any;
    if (!menu?.isVisible || !menu.texture) return null;
    const controls = menu.texture.rootContainer.getDescendants(false);
    const button = controls.find((control: any) => control.textBlock?.text === label ||
        ((control.name === 'container' || control.getClassName?.() === 'Button') &&
            control.getDescendants(false).some((child: any) => child.text === label)));
    if (!button) return null;
    const measure = button._currentMeasure, size = menu.texture.getSize();
    if (!measure.width || !measure.height) return null;
    const cx = measure.left + measure.width / 2, cy = measure.top + measure.height / 2;
    for (let parent = button.parent; parent; parent = parent.parent) {
        const clip = parent._currentMeasure;
        if (parent.clipChildren && clip && (cx < clip.left || cx > clip.left + clip.width || cy < clip.top || cy > clip.top + clip.height)) return null;
    }
    const local = new Vector3((measure.left + measure.width / 2) / size.width - 0.5,
        0.5 - (measure.top + measure.height / 2) / size.height, 0);
    return project(Vector3.TransformCoordinates(local, menu._plane.computeWorldMatrix(true)));
}

type ConsoleTarget = string | { id?: string; concertId?: string };
function consoleTarget(value: ConsoleTarget) {
    const id = typeof value === 'string' ? value : value.id ?? 'concert-camera-C2';
    const owner = typeof value === 'string' ? undefined : value.concertId;
    const node = [...Node3dManager.getInstance().getRegistry().nodes.entries()]
        .find(([key, node]) => node.factory.tags.includes('concert') && (!owner || key === owner))?.[1];
    return { node, id };
}
export function consolePoint(value: ConsoleTarget) {
    const { node, id } = consoleTarget(value);
    const mesh = node?.buttons.get(id)?.config.meshes[0];
    if (!mesh) return null;
    mesh.computeWorldMatrix(true); return project(mesh.getBoundingInfo().boundingBox.centerWorld);
}
export function consolePose(value: ConsoleTarget = 'concert-camera-C2') {
    const { node, id } = consoleTarget(value);
    const mesh = node?.buttons.get(id)?.config.meshes[0]; if (!mesh) return null;
    mesh.computeWorldMatrix(true);
    return { position: mesh.getBoundingInfo().boundingBox.centerWorld.asArray(),
        front: Vector3.TransformNormal(new Vector3(0, 0, -1), mesh.getWorldMatrix()).normalize().asArray() };
}

export async function videoProbe(screenId = 'screen-1') {
    const scene = SceneManager.getInstance().getScene();
    const mesh = scene.meshes.find(mesh => mesh.metadata?.category === 'video-surface' && mesh.metadata?.decorId === screenId);
    const target = (mesh?.material as any)?.emissiveTexture;
    if (!target?.readPixels) return null;
    const pixels = await target.readPixels(); if (!pixels) return null;
    const bytes = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    let hash = 2166136261, colour = 0;
    for (let index = 0; index < bytes.length; index += 16) {
        hash = Math.imul(hash ^ bytes[index], 16777619) >>> 0; colour += bytes[index] + bytes[index + 1] + bytes[index + 2];
    }
    return { camera: target.activeCamera?.name, cameraPosition: target.activeCamera?.globalPosition.asArray(), fov: target.activeCamera?.fov, hash, colour, bytes: bytes.length };
}

function surfaceStats(mesh: any) {
    if (!mesh) return null;
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    const points = box.vectorsWorld.map((v: Vector3) => project(v));
    const xs = points.map((p: { x: number }) => p.x), ys = points.map((p: { y: number }) => p.y);
    const material = mesh.material as any;
    const texture = material?.emissiveTexture ?? null;
    return {
        name: mesh.name,
        materialName: material?.name ?? null,
        disableLighting: Boolean(material?.disableLighting),
        emissiveColor: material?.emissiveColor?.asArray?.() ?? null,
        diffuseColor: material?.diffuseColor?.asArray?.() ?? null,
        hasEmissiveTexture: Boolean(texture),
        textureReady: Boolean(texture?.isReady?.()),
        uvCount: mesh.getVerticesData?.('uv')?.length ?? 0,
        bounds2d: {
            minX: Math.min(...xs), maxX: Math.max(...xs),
            minY: Math.min(...ys), maxY: Math.max(...ys),
        },
        center2d: project(box.centerWorld),
    };
}

export function videoSurfaceProbe(screenId = 'screen-1') {
    const scene = SceneManager.getInstance().getScene();
    const mesh = scene.meshes.find(mesh => mesh.metadata?.category === 'video-surface' && mesh.metadata?.decorId === screenId);
    return surfaceStats(mesh);
}

export function consoleSurfaceProbe(name = 'concert-console-status') {
    const scene = SceneManager.getInstance().getScene();
    const mesh = scene.meshes.find(mesh => mesh.metadata?.category === 'concert-console' && mesh.name === name);
    return surfaceStats(mesh);
}

/** Read-only world-space measurements for the human-scale walking recipe. */
export function navigationProbe() {
    const scene = SceneManager.getInstance().getScene();
    return scene.meshes.filter(mesh => mesh.name === 'stage-deck' || mesh.name.startsWith('stage-step-') ||
        mesh.metadata?.xrNavigationHelper && mesh.metadata?.performer).map(mesh => {
        mesh.computeWorldMatrix(true);
        const box = mesh.getBoundingInfo().boundingBox;
        return { name: mesh.name, role: mesh.metadata?.navigation,
            min: box.minimumWorld.asArray(), max: box.maximumWorld.asArray(), center: box.centerWorld.asArray() };
    });
}

export function teleportProbe() {
    const scene = SceneManager.getInstance().getScene();
    const ring = scene.getMeshByName('teleport ring');
    return ring ? { enabled: ring.isEnabled(), position: ring.position.asArray(),
        projected: project(ring.position) } : null;
}

/** Observations only: no player pose or shared document is changed by the probe. */
export async function multiplayerProbe() {
    const system = AvatarSystem.getInstance(), network = NetworkManager.getInstance();
    const provider = network.rooms.room.provider as any;
    return {
        playerId: network.playerId, roomName: network.roomName,
        awarenessPlayers: [...network.rooms.getAwareness().getStates().values()].map(state => state.playerId),
        webRtcPeers: provider.room?.webrtcConns?.size ?? 0,
        broadcastPeers: provider.room?.bcConns?.size ?? 0,
        messagePeers: network.rooms.room.peers.size,
        avatars: await Promise.all([...system.manager.entries()].map(async ([id, avatar]) => {
            const value = avatar as any;
            const defaultHead = value.head?.instances?.default?.mesh;
            defaultHead?.computeWorldMatrix(true);
            return { id, playerId: system.manager.getData(id), local: avatar === system.avatar,
                name: avatar.getName(), head: avatar.getHeadPosition().asArray(),
                body: await avatar.getState('body_position'),
                leftHand: await avatar.getState('leftHand_position'),
                rightHand: await avatar.getState('rightHand_position'),
                visible: value.root?.isEnabled(),
                headSize: defaultHead?.getBoundingInfo().boundingBox.extendSizeWorld.scale(2).asArray(),
            };
        })),
    };
}
