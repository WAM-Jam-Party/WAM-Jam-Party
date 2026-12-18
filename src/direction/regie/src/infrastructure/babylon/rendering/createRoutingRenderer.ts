import { feedSizeFor } from '../../../domain/rendering/feedQuality';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Scene } from '@babylonjs/core/scene';
import type { createScreens, ScreenSurface } from '../models/screens/createScreens';
import type { createCaptureCameras } from '../cameras/createCaptureCameras';
import { createTestPattern } from '../models/screens/testPattern';
import { FeedRouter } from '../../../application/commands/feedRouter';
import type { RoutingTable, ScreenId } from '../../../domain/direction/screenRouting';
import type { ScreenTexturePort } from '../../../application/ports/cameraFeed';
import { createCameraFeed } from './createCameraFeed';
import { watchSceneReadiness } from '../engine/watchSceneReadiness';
import { createTransitionComposition } from './createTransitionComposition';
import { createTransitionDriver } from './createTransitionDriver';
import type { TransitionCompositionPort } from '../../../application/ports/transition';
import { createTravelCameraFeed } from '../cameras/createTravelCameraFeed';
import { createTravelComposition } from './createTravelComposition';
import type { TransitionSurfaces } from './createTransitionComposition';

interface RoutingRendererDependencies {
  createFeed: typeof createCameraFeed;
  waitForPresentation: typeof watchSceneReadiness;
  createComposition?: (scene: Scene, screens: TransitionSurfaces) => TransitionCompositionPort<BaseTexture>;
}

export function createRoutingRenderer(scene: Scene, screens: ReturnType<typeof createScreens>, cameras: ReturnType<typeof createCaptureCameras>, dependencies: RoutingRendererDependencies = { createFeed: createCameraFeed, waitForPresentation: watchSceneReadiness }) {
  // Live list shared with the compositions: screens added by other code join it (16 December 2026).
  const surfaces: ScreenSurface[] = [...screens.screens];
  const live: TransitionSurfaces = { screens: surfaces };
  const previous = new Map<ScreenId, BaseTexture | null>(), fallbacks = new Map<ScreenId, RawTexture>();
  const ports = new Map<ScreenId, ScreenTexturePort<BaseTexture>>();
  /** Shows « sans signal » on the screen and returns its texture port. */
  const connect = (screen: ScreenSurface): ScreenTexturePort<BaseTexture> => {
    const { id, name } = screen.definition;
    previous.set(id, screen.material.emissiveTexture);
    const texture = RawTexture.CreateRGBATexture(createTestPattern(id, name, true), 512, 288, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
    texture.name = `screen-${id}-no-signal`;
    fallbacks.set(id, texture);
    screen.material.emissiveTexture = texture;
    const port: ScreenTexturePort<BaseTexture> = { getTexture: () => screen.material.emissiveTexture, setTexture: (next) => { screen.material.emissiveTexture = next; } };
    ports.set(id, port);
    return port;
  };
  surfaces.forEach(connect);
  let quality = 'standard';
  const router = new FeedRouter<BaseTexture>({
    screens: ports,
    createFeed: (id) => dependencies.createFeed(scene, cameras.rigs.get(id)!.camera, feedSizeFor(quality)),
    createTemporary: (pose) => createTravelCameraFeed(scene, cameras.root, pose, feedSizeFor(quality), dependencies.createFeed),
    waitForPresentation: () => dependencies.waitForPresentation(scene),
  });
  let disposed = false;
  const forget = (id: ScreenId) => { ports.delete(id); previous.delete(id); fallbacks.get(id)?.dispose(); fallbacks.delete(id); };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    scene.onDisposeObservable.remove(onDispose);
    router.dispose();
    for (const screen of surfaces) screen.material.emissiveTexture = previous.get(screen.definition.id) ?? null;
    fallbacks.forEach((texture) => texture.dispose());
  };
  const onDispose = scene.onDisposeObservable.add(dispose);
  return {
    createTravelComposition: (surfaces: TransitionSurfaces) => createTravelComposition(scene, surfaces, router, dependencies.waitForPresentation),
    createTransitionDriver: (document: Document) => createTransitionDriver(scene, document, router, (dependencies.createComposition ?? createTransitionComposition)(scene, live), createTravelComposition(scene, live, router, dependencies.waitForPresentation)),
    /** Screens present, built-in ones first. */
    screens: () => surfaces.map((screen) => screen.definition),
    /** A screen added by other code: « sans signal », then routable like the others. */
    addScreen(screen: ScreenSurface) {
      if (disposed) throw new Error('La régie est arrêtée.');
      if (ports.has(screen.definition.id)) throw new Error(`L’écran ${screen.definition.id} existe déjà.`);
      const port = connect(screen);
      try { router.addScreen(screen.definition.id, port); }
      catch (error) { forget(screen.definition.id); throw error; }
      surfaces.push(screen);
    },
    /** Its mesh is gone (or no longer a screen): unrouted, its own image given back. */
    removeScreen(id: ScreenId) {
      if (disposed || !ports.has(id)) return;
      router.removeScreen(id);
      const index = surfaces.findIndex((screen) => screen.definition.id === id), screen = surfaces[index];
      if (index >= 0) surfaces.splice(index, 1);
      if (screen && !screen.surface.isDisposed()) screen.material.emissiveTexture = previous.get(id) ?? null;
      forget(id);
    },
    prepare: (routes: RoutingTable, signal?: AbortSignal) => router.prepare(routes, signal),
    stats: () => router.stats(),
    retain: router.retain.bind(router),
    retainTemporary: router.retainTemporary.bind(router),
    referenceTexture: (id: ScreenId) => ports.get(id)?.getTexture() ?? null,
    async setQuality(next: string) {
      const size = feedSizeFor(next);
      if (disposed) throw new Error('La régie est arrêtée.');
      if (next === quality) return;
      await router.replaceFeeds((id) => dependencies.createFeed(scene, cameras.rigs.get(id)!.camera, size));
      quality = next;
    },
    dispose,
  };
}
