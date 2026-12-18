import { validateStageAsset } from './stageAsset';
import type { StageAsset } from './stageAsset';
import { validateDocument } from './domain/decors/decorDocument';
import type { DecorDocument, Triple } from './domain/decors/decorDocument';

export type ExportScope='stage'|'selected'|'assembly'|'lights'|'audience';
export function createConcertAssetDocument(document:DecorDocument, options:{name:string;thumbnail:string;scope:ExportScope;selectedId?:string;performers?:boolean;audience?:boolean}):StageAsset {
  const content=validateDocument(document);
  const stage=options.scope==='stage', crowd=options.scope==='audience';
  if(options.scope==='selected')content.objects=content.objects.filter(o=>o.id===options.selectedId);
  if(options.scope==='lights')content.objects=content.objects.filter(o=>o.kind==='lamp');
  if(crowd)content.objects=[];
  if(!stage&&!crowd&&!content.objects.length)throw new Error('Sélectionnez un ou plusieurs décors à exporter.');
  const used=new Set(content.objects.map(o=>o.textureId));
  if(stage)used.add(content.floorTextureId);
  if(content.textures)content.textures=content.textures.filter(t=>used.has(t.id));
  if(!stage)delete content.floorTextureId;
  const selected=options.scope==='selected'?content.objects[0]:undefined;
  return validateStageAsset({format:'wam-stage',version:2,name:options.name,thumbnail:options.thumbnail,
    kind:stage?'stage':crowd?'audience':selected?'decor':'assembly',
    origin:selected?[selected.position[0],0,selected.position[2]]:[0,0,10],
    include:{stage,performers:stage&&(options.performers??true),audience:crowd||(stage&&(options.audience??false))},content});
}

/** Adds an assembly without flattening its authored rotations/scales or reusing live IDs. */
export function insertConcertAsset(document:DecorDocument,value:StageAsset,idFactory:()=>string,position:Triple=[0,0,0]):DecorDocument {
  const asset=validateStageAsset(value),next=validateDocument(document);
  if(asset.version===1||asset.kind==='stage')return validateDocument(asset.content);
  if(asset.kind==='audience'){next.audience=asset.content.audience;return validateDocument(next);}
  const textureMap=new Map<string,string>(),textures=next.textures??[];
  for(const texture of asset.content.textures??[]) {
    const same=textures.find(t=>t.dataUrl===texture.dataUrl);
    if(same){textureMap.set(texture.id,same.id);continue;}
    const copied={...texture,id:idFactory()};textureMap.set(texture.id,copied.id);textures.push(copied);
  }
  if(textures.length)next.textures=textures;
  const origin=asset.origin??[0,0,10];
  for(const original of asset.content.objects){
    const object=structuredClone(original);object.id=idFactory();
    object.position=object.position.map((v,i)=>v-origin[i]+position[i]) as Triple;
    if(object.textureId)object.textureId=textureMap.get(object.textureId);
    next.objects.push(object);
  }
  return validateDocument(next);
}
