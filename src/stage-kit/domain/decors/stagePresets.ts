import { stageLayout } from '../concert/concertLayout';
import type { StageDefinition } from '../concert/concertLayout';

export const stagePresets = {
  festival: 'Festival · trois écrans', compact: 'Club · un écran',
  runway: 'Horizon · scène en croix et longue avancée',
  arena: 'Orbit · scène circulaire', crescent: 'Luna · plateau en éventail',
  diamond: 'Prisme · plateau en losange',
} as const;
export type StagePreset = keyof typeof stagePresets;
export function getStageLayout(preset: StagePreset): StageDefinition {
  return { ...stageLayout, width: preset === 'compact' ? 16 : preset === 'festival' ? 24 : preset==='diamond'?28:20,
    depth:preset==='arena'||preset==='diamond'?20:12,
    shape: preset === 'arena' ? 'circle' : preset === 'crescent' ? 'crescent' : preset === 'diamond' ? 'diamond' : preset === 'runway' ? 'runway' : 'rectangle' };
}

export function isInsideStage(x: number, z: number, stage: StageDefinition, margin = 1): boolean {
  const dz=z-stage.centerZ;
  if(stage.shape==='circle')return Math.hypot(x,dz)<stage.width/2+margin;
  if(stage.shape==='diamond')return Math.abs(x)/(stage.width/2+margin)+Math.abs(dz)/(stage.depth/2+margin)<1;
  if(stage.shape==='runway' && ((Math.abs(x)<2+margin&&z>-20-margin&&z<stage.centerZ) ||
    (Math.abs(x)<9+margin&&z>-16-margin&&z<-12+margin)))return true;
  return Math.abs(x)<stage.width/2+margin&&Math.abs(dz)<stage.depth/2+margin;
}
