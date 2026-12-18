import type { Scene } from '@babylonjs/core/scene';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { TravelSourcePort } from '../../../application/ports/transition';
import { createTravelPass } from '../../../application/commands/createTravelPass';
import { watchSceneReadiness } from '../engine/watchSceneReadiness';
import type { TransitionSurfaces } from './createTransitionComposition';

export function createTravelComposition(scene: Scene, surfaces: TransitionSurfaces, sources: TravelSourcePort<BaseTexture>, waitForPresentation = watchSceneReadiness) {
  // Looked up at each passage: the list of screens follows the screens added or removed by other code.
  const find = (id: number) => surfaces.screens.find((screen) => screen.definition.id === id);
  return createTravelPass({ sources,
    surfaces: {
      has: (id) => !!find(id),
      get: (id) => {
        const screen = find(id);
        return screen && {
          getTexture: () => screen.material.emissiveTexture,
          setTexture: (texture: BaseTexture | null) => { screen.material.emissiveTexture = texture; screen.surface.material = screen.material; },
        };
      },
    },
    waitForPresentation: () => waitForPresentation(scene),
  });
}
