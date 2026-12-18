import { validateDocument } from './domain/decors/decorDocument';
import type { DecorDocument } from './domain/decors/decorDocument';
import { MAX_ASSET_BYTES } from './domain/decors/textureDefinition';

export interface StageAsset {
  format: 'wam-stage';
  version: 1 | 2;
  name: string;
  thumbnail: string;
  include: { performers: boolean; audience: boolean; stage?: boolean };
  kind?: 'stage' | 'decor' | 'assembly' | 'audience';
  origin?: [number,number,number];
  content: DecorDocument;
}

export function validateStageAsset(value: unknown): StageAsset {
  if (!value || typeof value !== 'object') throw new Error('Stage invalide.');
  const a = value as StageAsset;
  if (a.format !== 'wam-stage' || ![1,2].includes(a.version)) throw new Error('Version de stage non prise en charge.');
  if (typeof a.name !== 'string' || !a.name.trim() || a.name.length > 120) throw new Error('Nom de stage invalide.');
  // A self-contained PNG/JPEG or a local asset path; never executable URLs.
  if (typeof a.thumbnail !== 'string' || a.thumbnail.length > 2000000 ||
      !(/^(data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+)$/.test(a.thumbnail) ||
        /^(\.?\.?\/|\/)?[a-zA-Z0-9_./-]+\.(png|jpe?g|webp)$/.test(a.thumbnail))) {
    throw new Error('Imagette invalide (image locale, PNG ou JPEG).');
  }
  if (!a.include || typeof a.include.performers !== 'boolean' || typeof a.include.audience !== 'boolean') {
    throw new Error('Options de stage invalides.');
  }
  if(a.version===2 && (!['stage','decor','assembly','audience'].includes(a.kind??'')||
    typeof a.include.stage!=='boolean'||(a.kind==='stage')!==a.include.stage||
    !Array.isArray(a.origin)||a.origin.length!==3||!a.origin.every(n=>Number.isFinite(n)&&Math.abs(n)<=100))) {
    throw new Error('Composition ou origine invalide.');
  }
  const content=validateDocument(a.content);
  if(a.version===2&&a.kind==='decor'&&(content.objects.length!==1||a.include.performers||a.include.audience))throw new Error('Un décor isolé doit contenir exactement un élément.');
  if(a.version===2&&a.kind==='audience'&&(!a.include.audience||a.include.performers||content.objects.length))throw new Error('Export du public invalide.');
  if(a.version===2&&a.kind==='audience'&&content.audience?.count===0)throw new Error('Le public est vide.');
  if(a.version===2&&a.kind==='assembly'&&!content.objects.length&&!a.include.audience&&!a.include.performers)throw new Error('Assemblage vide.');
  return { format: 'wam-stage', version: a.version, name: a.name.trim(), thumbnail: a.thumbnail,
    include: { ...a.include }, content,
    ...(a.version===2?{kind:a.kind,origin:[...a.origin!] as [number,number,number]}:{}) };
}

export function createStageAssetDocument(content: DecorDocument, thumbnail: string,
  name = 'Stage Aya', include = { performers: true, audience: false }): StageAsset {
  return validateStageAsset({ format: 'wam-stage', version: 1, name, thumbnail, include, content });
}

export function parseStageAsset(text: string): StageAsset {
  if (text.length > MAX_ASSET_BYTES) throw new Error('Stage trop volumineuse.');
  return validateStageAsset(JSON.parse(text));
}

export function serializeStageAsset(asset: StageAsset): string {
  return JSON.stringify(validateStageAsset(asset), null, 2);
}
