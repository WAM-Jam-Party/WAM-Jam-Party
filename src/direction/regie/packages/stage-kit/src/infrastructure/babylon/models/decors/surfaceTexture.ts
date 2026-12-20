import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { TextureDefinition } from '../../../../domain/decors/textureDefinition';

/** Each surface owns a Texture wrapper, so UV repeats never leak to another object. */
export function createSurfaceTexture(scene:Scene,material:StandardMaterial,lookup:(id:string)=>TextureDefinition|undefined,own:(texture:Texture)=>Texture) {
  let url:string|undefined,texture:Texture|undefined;
  return (id:string|undefined,repeat:readonly number[]=[1,1])=>{
    const source=id?lookup(id):undefined;
    if(id&&!source)throw new Error('Texture manquante : '+id);
    if(source?.dataUrl!==url){
      texture?.dispose();texture=undefined;url=source?.dataUrl;
      material.diffuseTexture=null;material.emissiveTexture=null;
      if(source){texture=own(new Texture(source.dataUrl,scene,false,true,Texture.TRILINEAR_SAMPLINGMODE));material.diffuseTexture=texture;}
    }
    if(texture){
      texture.uScale=repeat[0];texture.vScale=repeat[1];material.diffuseColor.setAll(1);
      if(material.disableLighting){material.emissiveTexture=texture;material.emissiveColor.setAll(1);}
    }
  };
}
