import { availableTransitionModes, transitionNames } from './basicTransitions';

export type AvailableTransitionMode = typeof availableTransitionModes[number];
export type TransitionFamily = 'Essentiels' | 'Grilles' | 'Graphiques' | 'Trajet';

export interface TransitionCatalogEntry {
  readonly mode: AvailableTransitionMode;
  readonly name: string;
  readonly family: TransitionFamily;
  /** One sentence for the director: what the audience sees between the two images. */
  readonly description: string;
}

const details: Record<AvailableTransitionMode, Pick<TransitionCatalogEntry, 'family' | 'description'>> = {
  cut: { family: 'Essentiels', description: 'La nouvelle image remplace l’ancienne instantanément.' },
  dissolve: { family: 'Essentiels', description: 'L’ancienne image s’efface pendant que la nouvelle apparaît.' },
  'dip-black': { family: 'Essentiels', description: 'L’ancienne image descend au noir, puis la nouvelle en sort.' },
  wipe: { family: 'Essentiels', description: 'La nouvelle image se découvre depuis un bord.' },
  'rolling-cubes': { family: 'Grilles', description: 'Des blocs tournent d’un quart de tour pour montrer la nouvelle image.' },
  mosaic: { family: 'Grilles', description: 'La nouvelle image se révèle case par case, par petits fondus.' },
  'grid-morph': { family: 'Grilles', description: 'Chaque case se déforme pendant que la nouvelle image arrive.' },
  glitch: { family: 'Graphiques', description: 'Des bandes horizontales se décalent pendant que la nouvelle image arrive.' },
  zoom: { family: 'Graphiques', description: 'Les images se rapprochent de leur centre pendant le fondu.' },
  'luma-wipe': { family: 'Graphiques', description: 'La nouvelle image apparaît d’abord dans les zones claires d’un masque.' },
  split: { family: 'Graphiques', description: 'Les deux images côte à côte, puis la nouvelle prend tout l’écran.' },
  'drone-spiral': { family: 'Trajet', description: 'Un tour complet autour de l’artiste descend sur le public, puis avance jusqu’à la caméra choisie.' },
  'virtual-travel': { family: 'Trajet', description: 'Un point de vue se déplace en 3D, de l’ancienne caméra à la nouvelle.' },
};

/** Every effect of the gallery, in display order. */
export const transitionCatalog: readonly TransitionCatalogEntry[] = availableTransitionModes.map((mode) => ({ mode, name: transitionNames[mode]!, ...details[mode] }));

export function isAvailableTransitionMode(value: unknown): value is AvailableTransitionMode {
  return typeof value === 'string' && (availableTransitionModes as readonly string[]).includes(value);
}
