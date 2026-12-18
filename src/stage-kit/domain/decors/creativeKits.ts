import { createPreset,newObject } from './decorDocument';
import type { DecorKind } from './decorDocument';
import { createConcertAssetDocument } from '../../assetComposition';

export const creativeKits={neon:'Portail Cyberpulse',garden:'Salon végétal',gala:'Entrée de gala'} as const;
export function createCreativeKit(kind:keyof typeof creativeKits) {
  const document=createPreset('festival');document.objects=[];
  const add=(type:DecorKind,x:number,y:number,z:number,color:string,scale=1)=>{
    const object=newObject(type,kind+'-'+document.objects.length);object.position=[x,y,z];object.color=color;object.scale=[scale,scale,scale];document.objects.push(object);return object;
  };
  if(kind==='neon'){
    add('neon_arch',0,1.5,15,'#58f4ee');
    for(const x of[-8,8])add('crystals',x,1.5,12,'#ba74ff');
    for(const x of[-4,4])add('glowstick',x,1.5,14,'#ffe071',1.4);
  }else if(kind==='garden'){
    add('booth',-21,0,10,'#b68c64');
    for(const x of[-24,-18])add('plant',x,0,11,'#4fc77f',1.2);
    for(const x of[-24,-18])add('pallet',x,0,7,'#a67a4c');
    add('banner',-22,0,6,'#cfb37b');
  }else{
    add('carpet',0,0,-10,'#be173d');add('neon_arch',0,0,-15,'#ffde9a');
    for(const x of[-4,4]){add('banner',x,0,-11,'#9b2043');add('geometric_totem',x,0,-16,'#e4b85d',.6);}
  }
  return createConcertAssetDocument(document,{scope:'assembly',name:creativeKits[kind],thumbnail:'thumbnail.png'});
}
