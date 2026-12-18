import '@babylonjs/core/Meshes/instancedMesh';
import {CreateBox} from '@babylonjs/core/Meshes/Builders/boxBuilder';
import {CreateCylinder} from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import {CreateSphere} from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type {Scene} from '@babylonjs/core/scene';
import type {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import type {Mesh} from '@babylonjs/core/Meshes/mesh';
import {createModelGroup} from '../models/modelGroup';
import {qualityBudget} from '../../../domain/decors/environmentDefinition';
import type {EnvironmentDefinition} from '../../../domain/decors/environmentDefinition';

/** Local, deterministic landscaping. Repeated plants share their geometry and material. */
export function createConcertGround(scene:Scene,parent:TransformNode,settings:EnvironmentDefinition) {
  const group=createModelGroup(scene,'concert-landscape');group.root.parent=parent;
  if(settings.ground==='none')return group;
  const colors={asphalt:'#73818b',grass:'#72a94e',garden:'#69a15a',sand:'#dfc48d',snow:'#dbe9ed'};
  const base=group.material('terrain',colors[settings.ground]);base.specularColor.setAll(.03);
  const floor=CreateBox('concert-terrain',{width:86,height:.16,depth:86},scene);
  floor.parent=group.root;floor.position.y=-.095;floor.material=base;floor.isPickable=false;
  const random=(i:number)=>{const n=Math.sin(i*12.9898+78.233)*43758.5453;return n-Math.floor(n);};
  const setup=(mesh:Mesh)=>{mesh.parent=group.root;mesh.isPickable=false;return mesh;};
  const instance=(source:Mesh,id:string,x:number,y:number,z:number,scale=1)=>{
    const item=source.createInstance(id);item.parent=group.root;item.position.set(x,y,z);item.scaling.setAll(scale);item.isPickable=false;return item;
  };
  const budget=qualityBudget(settings.quality);
  if(settings.ground==='grass'||settings.ground==='garden'){
    const green=group.material('grass','#9cc662');green.specularColor.setAll(0);
    const blade=setup(CreateCylinder('grass-source',{height:.5,diameterTop:0,diameterBottom:.2,tessellation:3},scene));
    blade.material=green;blade.isVisible=false;
    for(let i=0;i<budget.grass;i++){
      const angle=random(i+2)*Math.PI*2,radius=24+random(i+300)*16;
      instance(blade,'grass-'+i,Math.cos(angle)*radius,.2,Math.sin(angle)*radius, .7+random(i+500)*1.3).rotation.y=angle;
    }
  }
  if(settings.ground==='garden'){
    const stone=group.material('path','#c9bea6'),bark=group.material('bark','#9e714f'),foliage=group.material('foliage','#3f8054');
    for(const x of[-28,28]){
      const path=setup(CreateBox('garden-path',{width:3.2,height:.03,depth:74},scene));path.position.set(x,.012,0);path.material=stone;
    }
    for(let i=0;i<10;i++){
      const angle=i*Math.PI*2/10,x=Math.cos(angle)*37,z=Math.sin(angle)*37,height=3+random(i+89)*2;
      const trunk=setup(CreateCylinder('garden-trunk-'+i,{height,diameter:.3,tessellation:6},scene));trunk.position.set(x,height/2,z);trunk.material=bark;
      const crown=setup(CreateSphere('garden-crown-'+i,{diameter:3.8,segments:4},scene));crown.position.set(x,height+.8,z);crown.scaling.y=1.2;crown.material=foliage;
    }
    for(const [color,index]of [['#f6b4d2',0],['#ffe4a0',1]] as const){
      const mat=group.material('petals-'+index,color);
      const flower=setup(CreateSphere('flower-source-'+index,{diameter:.35,segments:3},scene));flower.material=mat;flower.isVisible=false;
      for(let i=0;i<budget.flowers;i++){
        const x=(index===0?-1:1)*(24+random(i+19)*5),z=-33+random(i+90)*62;
        instance(flower,'garden-flower-'+index+'-'+i,x,.32,z, .7+random(i+49));
      }
    }
  }
  if(settings.ground==='asphalt'){
    const trim=group.material('paving-joints','#a4b0b4');
    for(let i=-40;i<=40;i+=8){
      const seam=setup(CreateBox('paving-joint',{width:86,height:.01,depth:.035},scene));seam.position.set(0,.001,i);seam.material=trim;
    }
  }
  if(settings.ground==='sand'||settings.ground==='snow'){
    const mound=group.material('mounds',settings.ground==='sand'?'#ead6a8':'#edf5f5');
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,mesh=setup(CreateSphere('terrain-mound-'+i,{diameter:4+random(i)*5,segments:4},scene));
      mesh.position.set(Math.cos(a)*38,-.2,Math.sin(a)*38);mesh.scaling.y=.15;mesh.material=mound;
    }
  }
  return group;
}
