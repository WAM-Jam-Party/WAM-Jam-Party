import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import type { Light } from '@babylonjs/core/Lights/light';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { DecorObject } from '../../../../domain/decors/decorDocument';
import {lightSettings} from '../../../../domain/decors/lightDefinition';
import type {LightType} from '../../../../domain/decors/lightDefinition';

export function createDecorLight(scene: Scene, root: TransformNode, material: StandardMaterial, object: DecorObject) {
  const housing = CreateCylinder(object.id + '-housing', {height: 0.7, diameter: 0.65, tessellation: 12}, scene);
  housing.parent = root; housing.material = material;
  const beamMaterial = material.clone(object.id + '-beam-material');
  beamMaterial.disableLighting = true; beamMaterial.emissiveColor = Color3.FromHexString(object.color);
  beamMaterial.alpha = 0.075; beamMaterial.backFaceCulling = false; beamMaterial.disableDepthWrite = true;
  const cone = CreateCylinder(object.id + '-beam', {height: 1, diameterTop: 0, diameterBottom: 2, tessellation: 20}, scene);
  cone.parent = root; cone.material = beamMaterial; cone.isPickable = false;
  let light:Light|undefined,type:LightType|undefined,disposed=false;
  const update=(value:DecorObject)=>{
    if(disposed)return;
    const settings=lightSettings(value.light);
    if(settings.type!==type){
      light?.dispose();type=settings.type;
      const name=object.id+'-light';
      light=type==='spot'?new SpotLight(name,Vector3.Zero(),Vector3.Down(),settings.angle*Math.PI/180,settings.exponent,scene):
        type==='point'?new PointLight(name,Vector3.Zero(),scene):
        type==='directional'?new DirectionalLight(name,Vector3.Down(),scene):new HemisphericLight(name,Vector3.Up(),scene);
      light.parent=root;light.renderPriority=5;
    }
    light!.diffuse=Color3.FromHexString(value.color);light!.specular=Color3.FromHexString(value.color);
    light!.intensity=value.intensity;
    if(light instanceof PointLight||light instanceof SpotLight)light.range=settings.range;
    if(light instanceof SpotLight){light.angle=settings.angle*Math.PI/180;light.exponent=settings.exponent;}
    if(light instanceof HemisphericLight){
      light.groundColor=Color3.FromHexString(settings.groundColor);
      light.direction=Vector3.TransformNormal(Vector3.Up(),root.computeWorldMatrix(true)).normalize();
    }
    const length=Math.min(settings.range,8),radius=length*Math.tan(settings.angle*Math.PI/360);
    cone.scaling.set(radius/value.scale[0],length/value.scale[1],radius/value.scale[2]);
    cone.position.y=-length/(2*value.scale[1]);
    cone.setEnabled(type==='spot'&&value.beam&&value.intensity>0);
    beamMaterial.emissiveColor=Color3.FromHexString(value.color);
  };
  update(object);
  return {cone,get light(){return light!;},beamMaterial,update,dispose(){if(disposed)return;disposed=true;light?.dispose();beamMaterial.dispose();}};
}
