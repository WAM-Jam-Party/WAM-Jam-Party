import {HemisphericLight} from '@babylonjs/core/Lights/hemisphericLight';
import {DirectionalLight} from '@babylonjs/core/Lights/directionalLight';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import {Vector3} from '@babylonjs/core/Maths/math.vector';
import {Color3,Color4} from '@babylonjs/core/Maths/math.color';
import {GlowLayer} from '@babylonjs/core/Layers/glowLayer';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import type {Scene} from '@babylonjs/core/scene';
import {environmentOf,environmentPalette,qualityBudget} from '../../../domain/decors/environmentDefinition';
import type {EnvironmentDefinition} from '../../../domain/decors/environmentDefinition';
import {createConcertGround} from './createConcertGround';
import {createConcertSky} from './createConcertSky';

/** The caller owns this world decoration; imported stages never own the host environment. */
export function createConcertEnvironment(scene:Scene,initial?:EnvironmentDefinition,groundHeight=0) {
  const root=new TransformNode('aya-concert-environment',scene);root.position.y=groundHeight;
  const previousColor=scene.clearColor.clone();
  const ambient=new HemisphericLight('concert-fill',Vector3.Up(),scene);
  const sunlight=new DirectionalLight('concert-key',new Vector3(.3,-1,.3),scene);
  const sky=createConcertSky(scene,root);
  let settings=environmentOf(initial),ground:ReturnType<typeof createConcertGround>|undefined,groundKey='',glow:GlowLayer|undefined,disposed=false;
  function update(value?:EnvironmentDefinition) {
    settings=environmentOf(value);const palette=environmentPalette(settings.mode),budget=qualityBudget(settings.quality);
    scene.clearColor=Color4.FromHexString(palette.horizon+'ff');
    ambient.intensity=palette.hemisphere*settings.brightness;ambient.diffuse=Color3.FromHexString(palette.ambient);ambient.groundColor=Color3.FromHexString(palette.bounce);
    const sun=Vector3.FromArray(palette.sunPosition);sunlight.position.copyFrom(sun);sunlight.direction.copyFrom(sun.scale(-1).normalize());
    sunlight.intensity=palette.key*settings.brightness;sunlight.diffuse=Color3.FromHexString(palette.sun);sky.update(settings.mode);
    const next=JSON.stringify([settings.ground,settings.quality]);
    if(next!==groundKey){ground?.dispose();ground=createConcertGround(scene,root,settings);groundKey=next;}
    if(budget.glow&&scene.getEngine().getRenderingCanvas()){
      if(!glow){
        glow=new GlowLayer('concert-halo',scene,{mainTextureRatio:.35,blurKernelSize:24});
        glow.customEmissiveColorSelector=(_mesh,_sub,material,result)=>{
          if(material instanceof StandardMaterial&&material.metadata?.concertGlow)result.set(material.emissiveColor.r,material.emissiveColor.g,material.emissiveColor.b,1);
          else result.set(0,0,0,0);
        };
      }
      glow.intensity=settings.mode==='day'?.15:settings.mode==='sunset'?.3:.45;
    }else{glow?.dispose();glow=undefined;}
  }
  update(settings);
  return {root,ambient,sunlight,get settings(){return {...settings};},update,
    dispose(){if(disposed)return;disposed=true;glow?.dispose();ground?.dispose();sky.dispose();ambient.dispose();sunlight.dispose();root.dispose();scene.clearColor=previousColor;}};
}
