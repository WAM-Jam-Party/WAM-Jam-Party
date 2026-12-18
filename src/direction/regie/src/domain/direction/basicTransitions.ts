import type { TransitionMode, WipeDirection } from './transitionDefinition';

export const basicTransitionModes = ['cut', 'dissolve', 'dip-black', 'wipe'] as const;
export const availableTransitionModes = [...basicTransitionModes, 'rolling-cubes', 'mosaic', 'grid-morph', 'glitch', 'zoom', 'luma-wipe', 'split', 'drone-spiral', 'virtual-travel'] as const;
export const transitionNames: Partial<Record<TransitionMode, string>> = { cut: 'Coupe', dissolve: 'Fondu enchaîné', 'dip-black': 'Fondu au noir', wipe: 'Volet', 'rolling-cubes': 'Rolling Cubes', mosaic: 'Mosaïque', 'grid-morph': 'Grid Morph', glitch: 'Glitch', zoom: 'Zoom', 'luma-wipe': 'Volet de luminance', split: 'Écran partagé', 'drone-spiral': 'Spirale aérienne', 'virtual-travel': 'Trajet virtuel' };
export const wipeDirections: readonly WipeDirection[] = ['left', 'right', 'up', 'down'];
export const wipeNames: Record<WipeDirection, string> = { left: 'Depuis la gauche', right: 'Depuis la droite', up: 'Depuis le haut', down: 'Depuis le bas' };

/** Half width of the soft wipe edge, in image fractions. */
export const wipeFeather = 0.04;
/** Smoothstep, as GLSL: the basic effects start and end gently instead of at constant speed. */
export const basicEase = (value: number) => value * value * (3 - 2 * value);

/** Reference weights for validation; UV uses the mesh convention (Y grows upwards). Mirrored by the shader. */
export function basicTransitionWeights(mode: TransitionMode, progress: number, uv: readonly [number, number] = [0.5, 0.5], direction: WipeDirection = 'left'): readonly [number, number] {
  if (!Number.isFinite(progress) || progress < 0 || progress > 1 || !uv.every(Number.isFinite)) throw new Error('Progression de transition invalide.');
  if (progress === 0) return [1, 0];
  if (progress === 1 || mode === 'cut') return [0, 1];
  const eased = basicEase(progress);
  if (mode === 'dissolve') return [1 - eased, eased];
  if (mode === 'dip-black') return eased < 0.5 ? [1 - eased * 2, 0] : [0, eased * 2 - 1];
  if (mode === 'wipe') {
    const coordinate = direction === 'left' ? uv[0] : direction === 'right' ? 1 - uv[0] : direction === 'up' ? 1 - uv[1] : uv[1];
    // The soft edge enters and leaves the image entirely: exact A at 0 and exact B at 1.
    const edge = eased * (1 + 2 * wipeFeather) - wipeFeather;
    const weight = basicEase(Math.min(1, Math.max(0, (edge + wipeFeather - coordinate) / (2 * wipeFeather))));
    return [1 - weight, weight];
  }
  throw new Error('Effet fondamental indisponible.');
}
