import { stagePresets } from './stagePresets';
import type { StagePreset } from './stagePresets';
import { validateAudience } from './audienceDefinition';
import type { AudienceDefinition } from './audienceDefinition';
import { validateTextures, MAX_DOCUMENT_BYTES } from './textureDefinition';
import type { TextureDefinition } from './textureDefinition';
import {validateEnvironment,defaultEnvironment} from './environmentDefinition';
import type {EnvironmentDefinition} from './environmentDefinition';
import {lightSettings,lightTypes} from './lightDefinition';
import type {LightDefinition} from './lightDefinition';

export const catalog = {
  neon_arch: 'Portail néon', led_ring: 'Anneau lumineux', crystals: 'Cristaux facettés',
  plant: 'Végétation', banner: 'Totem signalétique', pallet: 'Palettes industrielles', geometric_totem: 'Sculpture géométrique',
  cylinder_screen: 'Écran cylindrique', carpet: 'Tapis rouge', glowstick: 'Bâton fluorescent',
  screen: 'Écran', speaker: 'Enceinte', tower: 'Pylône', booth: 'Cabine régie', stairs: 'Escalier', lamp: 'Spot',
} as const;
export type DecorKind = keyof typeof catalog;
export type Triple = [number, number, number];
export interface DecorObject {
  id: string; kind: DecorKind; position: Triple; rotation: Triple; scale: Triple;
  color: string; intensity: number; beam: boolean;
  textureId?: string; textureRepeat?: [number,number];
  videoChannel?: 0 | 1 | 2 | 3;
  light?:LightDefinition;
}
export interface DecorDocument {
  format: 'aya-decors'; version: 1; preset: StagePreset; floor: 'dark' | 'wood';
  objects: DecorObject[];
  audience?: AudienceDefinition; textures?: TextureDefinition[]; floorTextureId?: string;
  environment?:EnvironmentDefinition;
}
export function decorLabel(object:DecorObject):string{return object.kind==='lamp'?lightTypes[lightSettings(object.light).type]:catalog[object.kind];}
export function newObject(kind: DecorKind, id: string): DecorObject {
  if (!Object.hasOwn(catalog, kind) || !id) throw new Error('Type ou identifiant de décor invalide.');
  return { id, kind, position: [0, ['stairs','carpet','glowstick','neon_arch','crystals','plant','banner','pallet','geometric_totem'].includes(kind)?0:['cylinder_screen','led_ring'].includes(kind)?5:1.5, 3], rotation: [0, 0, 0], scale: [1, 1, 1],
    color: kind==='plant'?'#4cb87c':kind==='pallet'?'#a57d53':kind==='neon_arch'||kind==='led_ring'?'#58eae2':kind==='crystals'||kind==='geometric_totem'?'#a885eb':kind === 'carpet' ? '#b80f34' : kind === 'glowstick' ? '#50ffcf' : kind === 'cylinder_screen' ? '#865bff' : kind === 'screen' ? '#865bff' : kind === 'lamp' ? '#ff4066' : '#536476', intensity: 3, beam: true };
}
export function validateDocument(value: unknown): DecorDocument {
  if (!value || typeof value !== 'object') throw new Error('Document invalide.');
  const doc = value as DecorDocument;
  if (doc.format !== 'aya-decors' || doc.version !== 1) throw new Error('Format ou version non pris en charge.');
  if (!Object.hasOwn(stagePresets,doc.preset) || !['dark', 'wood'].includes(doc.floor) ||
      !Array.isArray(doc.objects) || doc.objects.length > 100) throw new Error('Configuration invalide (100 décors maximum).');
  const ids = new Set<string>();
  const textures=doc.textures===undefined?[]:validateTextures(doc.textures);
  const textureIds=new Set(textures.map(t=>t.id));
  if(doc.audience!==undefined)validateAudience(doc.audience);
  if(doc.environment!==undefined)validateEnvironment(doc.environment);
  if(doc.floorTextureId!==undefined&&!textureIds.has(doc.floorTextureId))throw new Error('Texture du plateau introuvable.');
  for (const obj of doc.objects) {
    if (!obj || typeof obj !== 'object' || !Object.hasOwn(catalog, obj.kind) ||
        typeof obj.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(obj.id) || ids.has(obj.id)) throw new Error('Décor inconnu ou identifiant dupliqué.');
    ids.add(obj.id);
    if(obj.light!==undefined){if(obj.kind!=='lamp')throw new Error('Réglages de lumière sur un autre décor.');lightSettings(obj.light);}
    if(obj.videoChannel!==undefined&&(!['screen','cylinder_screen'].includes(obj.kind)||![0,1,2,3].includes(obj.videoChannel)))throw new Error('Canal vidéo invalide pour ce décor.');
    if(obj.textureId!==undefined&&!textureIds.has(obj.textureId))throw new Error('Texture du décor introuvable.');
    if(obj.textureRepeat!==undefined&&(!Array.isArray(obj.textureRepeat)||obj.textureRepeat.length!==2||
      obj.textureRepeat.some(n=>!Number.isFinite(n)||n<=0||n>16)))throw new Error('Répétition de texture invalide.');
    for (const field of ['position', 'rotation', 'scale'] as const) {
      if (!Array.isArray(obj[field]) || obj[field].length !== 3 ||
          !obj[field].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 100)) throw new Error('Transformation invalide.');
    }
    if (obj.scale.some(n => n < 0.1 || n > 5) || typeof obj.color !== 'string' ||
        !/^#[a-fA-F0-9]{6}$/.test(obj.color) || !Number.isFinite(obj.intensity) ||
        obj.intensity < 0 || obj.intensity > 10 || typeof obj.beam !== 'boolean') throw new Error('Propriétés hors limites.');
  }
  return structuredClone(doc);
}
export function createPreset(preset: DecorDocument['preset']): DecorDocument {
  const objects: DecorObject[] = [];
  const screenXs = preset === 'festival'||preset==='runway' ? [-17, 17, 0] : preset==='arena'?[]:[0];
  screenXs.forEach((x, i) => {
    const o = newObject('screen', 'screen-' + i); o.position = [x, 7, x === 0 ? 15.5 : 10]; objects.push(o);
  });
  ['#ff4066', '#48ed9d', '#498aff'].forEach((color, i) => {
    const o = newObject('lamp', 'lamp-' + i); o.position = [(i - 1) * 6, 9.5, 7]; o.color = color; objects.push(o);
  });
  if(preset==='arena'){
    const cylinder=newObject('cylinder_screen','auto-orbit-screen');cylinder.position=[0,7.5,10];objects.push(cylinder);
    const ring=newObject('led_ring','auto-orbit-ring');ring.position=[0,10.5,10];ring.rotation=[Math.PI/2,0,0];ring.scale=[2.5,2.5,2.5];objects.push(ring);
  }
  if(preset==='diamond')for(const [i,x] of[-13,13].entries()){
    const crystal=newObject('crystals','auto-prism-'+i);crystal.position=[x,0,10];crystal.color='#e2b9ff';objects.push(crystal);
  }
  return { format: 'aya-decors', version: 1, preset, floor: 'dark', objects,environment:{...defaultEnvironment} };
}
export function duplicateObject(doc: DecorDocument, id: string, newId: string): DecorDocument {
  const next = validateDocument(doc);
  const original = next.objects.find(o => o.id === id);
  if (!original) throw new Error('Sélectionnez un décor.');
  const copy = structuredClone(original); copy.id = newId; copy.position[0] += 2;
  next.objects.push(copy);
  return validateDocument(next);
}
export function serializeDocument(doc: DecorDocument): string { return JSON.stringify(validateDocument(doc), null, 2); }
export function parseDocument(json: string): DecorDocument {
  if (json.length > MAX_DOCUMENT_BYTES) throw new Error('Fichier trop volumineux.');
  return validateDocument(JSON.parse(json));
}
