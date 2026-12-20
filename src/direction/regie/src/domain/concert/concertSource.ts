import { validateStageAsset,parseStageAsset } from '../../../packages/stage-kit/src/stageAsset';
import type { StageAsset } from '../../../packages/stage-kit/src/stageAsset';
import { createPreset,validateDocument } from '../../../packages/stage-kit/src/domain/decors/decorDocument';
import type { DecorDocument } from '../../../packages/stage-kit/src/domain/decors/decorDocument';
import { insertConcertAsset } from '../../../packages/stage-kit/src/assetComposition';
import { getStageLayout } from '../../../packages/stage-kit/src/domain/decors/stagePresets';
import { MAX_ASSET_BYTES } from '../../../packages/stage-kit/src/domain/decors/textureDefinition';
import { videoChannel } from '../../../packages/stage-kit/src/domain/decors/videoChannel';
import {parseProjectDocument,projectToStageAsset} from '../../../packages/stage-kit/src/projectDocument';

export function prepareConcertSource(value:StageAsset):StageAsset {
  const asset=validateStageAsset(value);let index=0;
  for(const object of asset.content.objects)if(['screen','cylinder_screen'].includes(object.kind))object.videoChannel=videoChannel(object,index++);
  return asset;
}
export function sourceFromDocument(document:DecorDocument,name='Concert Aya',include={performers:true,audience:true}):StageAsset {
  const content=validateDocument(document);
  return prepareConcertSource({format:'wam-stage',version:2,kind:'stage',name,thumbnail:'thumbnail.png',
    origin:[0,0,getStageLayout(content.preset).centerZ],include:{stage:true,...include},content});
}
export function parseConcertSource(text:string):StageAsset {
  if(text.length>MAX_ASSET_BYTES)throw new Error('Fichier de concert trop volumineux.');
  const value=JSON.parse(text);
  if(value?.format==='aya-concert-project')return projectToStageAsset(parseProjectDocument(text));
  return value?.format==='aya-decors'?sourceFromDocument(value):parseStageAsset(text);
}
/** A stage replaces the world; individual decors and assemblies augment it with new identifiers. */
export function combineConcertSource(current:StageAsset|undefined,value:StageAsset,id:()=>string):StageAsset {
  const next=prepareConcertSource(value);
  if(next.version===1||next.include.stage)return next;
  const base=current??sourceFromDocument(createPreset('festival'));
  const content=insertConcertAsset(base.content,next,id,[0,0,getStageLayout(base.content.preset).centerZ]);
  return prepareConcertSource({...base,content,include:{...base.include,performers:base.include.performers||next.include.performers,audience:base.include.audience||next.include.audience}});
}
