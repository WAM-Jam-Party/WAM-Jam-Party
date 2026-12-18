import type { Scene } from '@babylonjs/core/scene';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { validateConcertEnvironmentAsset, validateConcertRouting, type ConcertEnvironmentAsset } from './concertEnvironmentAsset';
import { renderStageAsset } from './renderStageAsset';
import { createPortableCaptureRig, disposePortableCaptureRig, type CaptureRig } from './infrastructure/babylon/cameras/createPortableCaptureRig';
import { createDecorVideoOutputs, type DecorVideoItem } from './infrastructure/babylon/rendering/createDecorVideoOutputs';
import { createConcertGround } from './infrastructure/babylon/environment/createConcertGround';
import { environmentOf } from './domain/decors/environmentDefinition';

/** One complete authored concert in an existing scene; never creates an engine or player camera. */
export function renderConcertEnvironmentAsset(scene: Scene, value: ConcertEnvironmentAsset,
  options: { captureMeshes?: () => readonly AbstractMesh[]; video?: boolean } = {}) {
  const asset = validateConcertEnvironmentAsset(value);
  const hostCamera = scene.activeCamera;
  const hostLights = new Set(scene.lights);
  const rendered = renderStageAsset(scene, asset.stage, { retainBarriers: true });
  const cameraRoot = new TransformNode('concert-cameras', scene); cameraRoot.parent = rendered.root;
  const origin = asset.stage.origin ?? [0, 0, 10]; cameraRoot.position.set(-origin[0], -origin[1], -origin[2]);
  const landscapeRoot = new TransformNode('concert-local-landscape', scene); landscapeRoot.parent = rendered.root;
  // Keep the host floor/sky and locomotion intact. The authored terrain sits
  // 1 cm above its floor to avoid z-fighting with WAM's own world floor.
  landscapeRoot.position.set(-origin[0], .025 - origin[1], -origin[2]);
  const landscape = createConcertGround(scene, landscapeRoot, environmentOf(asset.stage.content.environment));
  rendered.meshes.push(...landscape.root.getChildMeshes());
  // The host keeps its lighting; the concert uses its authored local lighting.
  // Restore only the exclusions we add, so disposing a concert changes no host setting.
  const excluded = [...hostLights].map(light => {
    const added = rendered.meshes.filter(mesh => !light.excludedMeshes.includes(mesh));
    light.excludedMeshes.push(...added); return { light, added: new Set(added) };
  });
  for (const light of scene.lights) if (!hostLights.has(light)) light.includedOnlyMeshes = rendered.meshes;
  for (const mesh of rendered.meshes) if (mesh.material instanceof StandardMaterial) mesh.material.maxSimultaneousLights = 8;
  const rigs = new Map<number, CaptureRig>();
  const materials: StandardMaterial[] = [];
  const feeds = new Map<number, { target: RenderTargetTexture; material: StandardMaterial }>();
  const ids = new Set(asset.cameras.map(camera => camera.id));
  const screenMeshes = new Set<AbstractMesh>(rendered.displays.map(item => item.display.mesh));
  let disposed = false;
  let videoEnabled = options.video !== false;
  const material = (name: string, color: string) => {
    const result = new StandardMaterial(name, scene); result.diffuseColor = Color3.FromHexString(color);
    materials.push(result); return result;
  };
  const captureMeshes = () => [...(options.captureMeshes?.() ?? rendered.meshes)].filter(mesh =>
    !mesh.isDisposed() && mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0 &&
    !screenMeshes.has(mesh) && !['camera-helper', 'video-surface', 'concert-console'].includes(mesh.metadata?.category));
  const releaseFeed = (id: number) => {
    const feed = feeds.get(id); if (!feed) return;
    const index = scene.customRenderTargets.indexOf(feed.target);
    if (index >= 0) scene.customRenderTargets.splice(index, 1);
    feed.material.dispose(); feed.target.dispose(); feeds.delete(id);
  };
  const refreshFeeds = () => {
    const wanted = new Set(videoEnabled ? asset.routing.filter((id): id is number => id !== null) : []);
    for (const id of feeds.keys()) if (!wanted.has(id)) releaseFeed(id);
    for (const id of wanted) if (!feeds.has(id)) {
      const target = new RenderTargetTexture(`concert-camera-${id}`, { width: 512, height: 288 }, scene, false, false);
      target.activeCamera = rigs.get(id)!.camera; target.renderList = captureMeshes();
      const displayMaterial = new StandardMaterial(`concert-feed-${id}`, scene);
      displayMaterial.disableLighting = true; displayMaterial.diffuseColor = Color3.Black();
      // StandardMaterial adds emissiveColor to emissiveTexture; keep it black so the feed is never washed white.
      displayMaterial.specularColor = Color3.Black(); displayMaterial.emissiveColor = Color3.Black();
      displayMaterial.emissiveTexture = target; displayMaterial.backFaceCulling = false;
      feeds.set(id, { target, material: displayMaterial }); scene.customRenderTargets.push(target);
    }
  };
  const black = material('concert-screen-off', '#000000'); black.disableLighting = true;
  const providers = new Map<1 | 2 | 3, () => StandardMaterial | null>([1, 2, 3].map(channel => [channel as 1 | 2 | 3, () => {
    const id = asset.routing[channel - 1]; return id === null ? black : feeds.get(id)?.material ?? null;
  }]));
  const binding = createDecorVideoOutputs(scene, providers);
  const externalDisplays = new Set<DecorVideoItem>();
  const syncDisplays = () => { if (!disposed) binding.sync([...rendered.displays, ...externalDisplays]); };
  let lastRenderList: AbstractMesh[] = [];
  const before = scene.onBeforeRenderObservable.add(() => {
    if (!feeds.size) return;
    const meshes = captureMeshes();
    const changed = meshes.length !== lastRenderList.length || meshes.some((mesh, index) => lastRenderList[index] !== mesh);
    if (!changed && [...feeds.values()].every(feed => feed.target.renderList === lastRenderList)) return;
    lastRenderList = meshes;
    for (const feed of feeds.values()) feed.target.renderList = lastRenderList;
  });
  const dispose = () => {
    if (disposed) return; disposed = true;
    externalDisplays.clear();
    scene.onBeforeRenderObservable.remove(before); binding.dispose();
    for (const { light, added } of excluded) light.excludedMeshes = light.excludedMeshes.filter(mesh => !added.has(mesh));
    for (const id of [...feeds.keys()]) releaseFeed(id);
    for (const rig of rigs.values()) disposePortableCaptureRig(rig);
    rigs.clear(); cameraRoot.dispose(); landscape.dispose(); landscapeRoot.dispose(); materials.forEach(item => item.dispose()); rendered.dispose();
  };
  try {
    const shell = material('concert-camera-shell', '#477685'), lens = material('concert-camera-lens', '#10232f');
    const handle = material('concert-camera-handle', '#a8b7c2');
    for (const definition of asset.cameras) {
      const rig = createPortableCaptureRig(scene, cameraRoot, definition, { shell, lens, handle });
      rig.root.getChildMeshes().forEach(mesh => { mesh.isPickable = false; }); rig.label.isPickable = false;
      rigs.set(definition.id, rig);
    }
    refreshFeeds(); syncDisplays(); scene.activeCamera = hostCamera;
    return {
      root: rendered.root, meshes: rendered.meshes, displays: rendered.displays, rigs,
      getAsset: () => validateConcertEnvironmentAsset(asset),
      feedCount: () => feeds.size,
      setTerrainDepthBias(value: number) {
        if (disposed || !Number.isFinite(value)) return;
        for (const mesh of landscape.root.getChildMeshes()) if (mesh.material) mesh.material.zOffset = -value;
      },
      attachDisplays(items: readonly DecorVideoItem[]) {
        if (disposed || !items.length) return () => {};
        const added = items.filter(item => !externalDisplays.has(item));
        added.forEach(item => externalDisplays.add(item));
        syncDisplays();
        let detached = false;
        return () => {
          if (detached) return; detached = true;
          added.forEach(item => externalDisplays.delete(item));
          syncDisplays();
        };
      },
      setVideoEnabled(enabled: boolean) { if (!disposed) { videoEnabled = enabled; refreshFeeds(); binding.refresh(); } },
      setRouting(value: unknown) {
        if (disposed) return;
        asset.routing = validateConcertRouting(value, ids); refreshFeeds(); binding.refresh();
      },
      getFeed: (id: number) => feeds.get(id)?.target,
      dispose,
    };
  } catch (error) { dispose(); scene.activeCamera = hostCamera; throw error; }
}
