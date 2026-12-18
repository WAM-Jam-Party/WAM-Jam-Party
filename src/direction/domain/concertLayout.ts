// Copied from the VirtualCam director (packages/stage-kit/src/domain/concert/concertLayout.ts, integration-regie-decors 00c1506).
// Keep it identical to the original so both sides stay compatible: change it there first.
import type { ScreenDefinition } from './screenDefinition.ts';
import { validateScreens } from './screenDefinition.ts';

export interface StageDefinition {
  shape?: 'rectangle' | 'runway' | 'circle' | 'crescent' | 'diamond';
  width: number;
  depth: number;
  height: number;
  centerZ: number;
  roofY: number;
  groundSize: number;
}

export const stageLayout: Readonly<StageDefinition> = Object.freeze({
  width: 20, depth: 12, height: 1.5, centerZ: 10, roofY: 11, groundSize: 80,
});

export const screenLayout: readonly ScreenDefinition[] = [
  { id: 1, name: 'GAUCHE', width: 8, height: 4.5, position: { x: -17, y: 7, z: 10 } },
  { id: 2, name: 'DROITE', width: 8, height: 4.5, position: { x: 17, y: 7, z: 10 } },
  { id: 3, name: 'CENTRE', width: 6.4, height: 3.6, position: { x: 0, y: 8, z: 15.7 } },
];

export function validateConcertLayout(stage: StageDefinition, screens: readonly ScreenDefinition[]): void {
  if (![stage.width,stage.depth,stage.height,stage.centerZ,stage.roofY,stage.groundSize].every(Number.isFinite) ||
      [stage.width, stage.depth, stage.height, stage.roofY, stage.groundSize].some((value) => value <= 0) ||
      stage.roofY <= stage.height || stage.groundSize < Math.max(stage.width, stage.depth)) {
    throw new Error('Dimensions de scène invalides.');
  }
  validateScreens(screens);
}

export function drumRiserLayout(stage: StageDefinition) {
  return { width: 5, depth: 3, height: 0.6, centerZ: stage.centerZ + stage.depth / 2 - (stage.shape==='diamond'?3.5:2.5) };
}
