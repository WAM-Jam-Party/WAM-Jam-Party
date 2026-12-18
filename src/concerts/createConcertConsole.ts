import type { Node3DGUIContext } from '../node3d/Node3DGUIContext';
import type { Node3DButton } from '../node3d/Node3DButton';
import type { renderConcertEnvironmentAsset } from '@aya/stage-kit';

/** Small local test console; button interaction is supplied by the native Node3D API. */
export function createConcertConsole(context: Node3DGUIContext,
    runtime: ReturnType<typeof renderConcertEnvironmentAsset>, origin: readonly number[]) {
    const { babylon: B, scene } = context;
    const asset = runtime.getAsset(), booth = asset.stage.content.objects.find(object => object.kind === 'booth');
    const root = new B.TransformNode('concert-local-console', scene); root.parent = runtime.root;
    const position = booth?.position ?? [10, 0, -10]; root.position.set(position[0] - origin[0], position[1] - origin[1], position[2] - origin[2]);
    if (booth) { root.rotation.fromArray(booth.rotation); root.scaling.fromArray(booth.scale); }
    const materials: InstanceType<typeof B.StandardMaterial>[] = [], textures: InstanceType<typeof B.DynamicTexture>[] = [];
    const controls: Node3DButton[] = [];
    let selected: number | null = asset.cameras[0].id, disposed = false;
    const extraHeight = Math.max(0, Math.ceil((asset.cameras.length + 1) / 4) - 3) * .49;
    const plate = B.MeshBuilder.CreateBox('concert-console-panel', { width: 4, height: 3.5 + extraHeight, depth: .1 }, scene);
    plate.parent = root; plate.position.set(0, 2.4 + extraHeight / 2, -1.15);
    const background = new B.StandardMaterial('concert-console-background', scene); background.diffuseColor = B.Color3.FromHexString('#132632'); materials.push(background); plate.material = background;
    const label = (name: string, lines: string[], width: number, height: number) => {
        const mesh = B.MeshBuilder.CreatePlane(name, { width, height }, scene); mesh.parent = root;
        const material = new B.StandardMaterial(name + '-material', scene); materials.push(material);
        // StandardMaterial adds emissiveColor to emissiveTexture; keep emissiveColor black so DynamicTexture stays readable.
        material.disableLighting = true; material.diffuseColor = B.Color3.Black(); material.specularColor = B.Color3.Black();
        material.emissiveColor = B.Color3.Black(); material.backFaceCulling = false; mesh.material = material;
        let texture: InstanceType<typeof B.DynamicTexture> | undefined;
        if (scene.getEngine().getRenderingCanvas()) {
            texture = new B.DynamicTexture(name + '-label', { width: 512, height: 256 }, scene, false); textures.push(texture);
            material.emissiveTexture = texture;
        }
        const draw = (value: string[], highlighted = false) => {
            if (!texture) return;
            const ctx = texture.getContext();
            ctx.fillStyle = highlighted ? '#1c4d63' : '#132632';
            ctx.fillRect(0, 0, 512, 256);
            if (highlighted) {
                ctx.strokeStyle = '#64dce9';
                ctx.lineWidth = 14;
                ctx.strokeRect(7, 7, 498, 242);
            }
            ctx.fillStyle = '#e4fbff'; ctx.font = 'bold 42px sans-serif';
            value.forEach((text, index) => {
                ctx.font = index === 0 ? 'bold 42px sans-serif' : 'bold 29px sans-serif';
                ctx.fillText(text, (512 - ctx.measureText(text).width) / 2, 65 + index * 64);
            }); texture.update();
        };
        draw(lines); return { mesh, draw };
    };
    const status = label('concert-console-status', [], 3.8, .9); status.mesh.position.set(0, 3.63 + extraHeight, -1.22); status.mesh.isPickable = false;
    const cameraButtons: { id: number | null; text: string; draw: (value: string[], highlighted?: boolean) => void }[] = [];
    const refresh = () => {
        const routing = runtime.getAsset().routing;
        status.draw([`Caméra : ${selected === null ? 'NOIR' : 'C' + selected}`, routing.map((id, i) => `E${i + 1} : ${id === null ? 'NOIR' : 'C' + id}`).join('   ')]);
        cameraButtons.forEach(button => { button.draw([button.text], button.id === selected); });
    };
    const api = { meshes: [] as typeof runtime.meshes, controls, refresh, onChange: () => {},
        dispose() { if (disposed) return; disposed = true; root.dispose(); textures.forEach(texture => texture.dispose()); materials.forEach(material => material.dispose()); },
    };
    [...asset.cameras.map(camera => camera.id), null].forEach((id, index) => {
        const text = id === null ? 'NOIR' : 'C' + id;
        const button = label('concert-console-camera-' + text, [text], .9, .42);
        button.mesh.position.set((index % 4 - 1.5) * .95, 2.95 + extraHeight - Math.floor(index / 4) * .49, -1.23);
        cameraButtons.push({ id, text, draw: button.draw });
        controls.push({ id: 'concert-camera-' + text, label: text,
            meshes: [button.mesh], color: B.Color3.FromHexString('#64dce9'), press() { selected = id; refresh(); }, release() {} });
    });
    [1, 2, 3].forEach((screen, index) => {
        const button = label('concert-console-screen-' + screen, ['ÉCRAN ' + screen], 1.1, .48);
        button.mesh.position.set((index - 1) * 1.2, 1.28, -1.23);
        controls.push({ id: 'concert-screen-' + screen, label: 'Écran ' + screen,
            meshes: [button.mesh], color: B.Color3.FromHexString('#f0bf6a'), press() {
                const routing = runtime.getAsset().routing; routing[screen - 1] = selected;
                runtime.setRouting(routing); refresh(); api.onChange();
            }, release() {} });
    });
    api.meshes = root.getChildMeshes();
    api.meshes.forEach(mesh => { mesh.metadata = { ...mesh.metadata, category: 'concert-console' }; mesh.layerMask = 2; });
    plate.isPickable = false; refresh(); return api;
}
