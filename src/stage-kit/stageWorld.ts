import { validateStageAsset } from './stageAsset';
import type { StageAsset } from './stageAsset';
export interface StageWorldEntry {asset:StageAsset;position:[number,number,number];rotation:[number,number,number,number];scale:number}
export interface StageWorldDocument {format:'aya-wam-world';version:1;name:string;models:StageWorldEntry[]}
export const MAX_WORLD_BYTES=20_000_000;
export function validateStageWorld(value:unknown):StageWorldDocument {
  if(!value||typeof value!=='object')throw new Error('Sauvegarde de décors invalide.');
  const world=value as StageWorldDocument;
  if(world.format!=='aya-wam-world'||world.version!==1||typeof world.name!=='string'||!world.name.trim()||world.name.length>100||
    !Array.isArray(world.models)||world.models.length>24)throw new Error('Format de monde inconnu ou trop de modèles (24 maximum).');
  const models=world.models.map(entry=>{
    if(!entry||!Array.isArray(entry.position)||entry.position.length!==3||!entry.position.every(v=>Number.isFinite(v)&&Math.abs(v)<=10000)||
      !Array.isArray(entry.rotation)||entry.rotation.length!==4||!entry.rotation.every(Number.isFinite)||Math.abs(Math.hypot(...entry.rotation)-1)>.01||
      !Number.isFinite(entry.scale)||entry.scale<.01||entry.scale>20)throw new Error('Transformation de modèle invalide.');
    return {asset:validateStageAsset(entry.asset),position:[...entry.position] as StageWorldEntry['position'],rotation:[...entry.rotation] as StageWorldEntry['rotation'],scale:entry.scale};
  });
  const result={format:'aya-wam-world' as const,version:1 as const,name:world.name.trim(),models};
  if(JSON.stringify(result).length>MAX_WORLD_BYTES)throw new Error('Sauvegarde trop volumineuse (20 Mo maximum).');
  return result;
}
export function parseStageWorld(text:string):StageWorldDocument {
  if(text.length>MAX_WORLD_BYTES)throw new Error('Sauvegarde trop volumineuse.');
  return validateStageWorld(JSON.parse(text));
}
