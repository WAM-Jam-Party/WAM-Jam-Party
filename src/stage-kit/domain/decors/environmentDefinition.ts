export const environmentModes={day:'Jour',sunset:'Coucher de soleil',night:'Nuit de concert'} as const;
export const groundKinds={asphalt:'Esplanade',grass:'Gazon',garden:'Jardin fleuri',sand:'Sable',snow:'Neige',none:'Sol du logiciel hôte'} as const;
export const qualityProfiles={performance:'Économique',balanced:'Équilibré',cinematic:'Détaillé'} as const;
export type EnvironmentMode=keyof typeof environmentModes;
export type GroundKind=keyof typeof groundKinds;
export type QualityProfile=keyof typeof qualityProfiles;
export interface EnvironmentDefinition {
  mode:EnvironmentMode;
  ground:GroundKind;
  brightness:number;
  quality:QualityProfile;
}
export const defaultEnvironment:Readonly<EnvironmentDefinition>=Object.freeze({mode:'day',ground:'grass',brightness:1.1,quality:'balanced'});
export function validateEnvironment(value:unknown):EnvironmentDefinition {
  if(!value||typeof value!=='object')throw new Error('Ambiance invalide.');
  const e=value as EnvironmentDefinition;
  if(!Object.hasOwn(environmentModes,e.mode)||!Object.hasOwn(groundKinds,e.ground)||!Object.hasOwn(qualityProfiles,e.quality)||
      !Number.isFinite(e.brightness)||e.brightness<.4||e.brightness>2.2)throw new Error('Réglages d’ambiance hors limites.');
  return {mode:e.mode,ground:e.ground,brightness:e.brightness,quality:e.quality};
}
export function environmentOf(value?:EnvironmentDefinition):EnvironmentDefinition {
  return value?validateEnvironment(value):{...defaultEnvironment};
}
export function environmentPalette(mode:EnvironmentMode) {
  if(mode==='night')return {top:'#10243e',horizon:'#596f91',sun:'#b4d5ff',ambient:'#d5e3ff',bounce:'#6b7b9d',hemisphere:.75,key:.35,sunPosition:[-45,38,28],skyStrength:.65};
  if(mode==='sunset')return {top:'#666aaa',horizon:'#ffc58d',sun:'#ffc190',ambient:'#f5d6c9',bounce:'#8f7e99',hemisphere:.75,key:.55,sunPosition:[-65,16,45],skyStrength:1};
  return {top:'#60a9dc',horizon:'#dfedec',sun:'#fff1d2',ambient:'#fff8eb',bounce:'#8d9fa1',hemisphere:.8,key:.4,sunPosition:[-35,65,-15],skyStrength:1};
}
export function qualityBudget(profile:QualityProfile) {
  if(profile==='performance')return {grass:60,flowers:12,glow:false,pixelRatio:1,maxFPS:30};
  if(profile==='cinematic')return {grass:240,flowers:48,glow:true,pixelRatio:1.5,maxFPS:60};
  return {grass:140,flowers:28,glow:true,pixelRatio:1.25,maxFPS:30};
}
