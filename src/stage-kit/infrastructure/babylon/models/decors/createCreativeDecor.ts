import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { DecorKind } from '../../../../domain/decors/decorDocument';

export function createCreativeDecor(scene:Scene,root:TransformNode,kind:DecorKind,primary:StandardMaterial,dark:StandardMaterial,steel:StandardMaterial):boolean {
  const box=(name:string,size:number[],position:number[],material=primary)=>{
    const mesh=CreateBox(root.name+'-'+name,{width:size[0],height:size[1],depth:size[2]},scene);
    mesh.parent=root;mesh.position.fromArray(position);mesh.material=material;return mesh;
  };
  const tube=(name:string,path:Vector3[],radius:number)=>{
    const mesh=CreateTube(root.name+'-'+name,{path,radius,tessellation:8},scene);mesh.parent=root;mesh.material=primary;return mesh;
  };
  if(kind==='neon_arch'||kind==='led_ring'){
    primary.disableLighting=true;
    if(kind==='neon_arch'){
      box('left-pillar',[.3,3,.35],[-3,1.5,0]);box('right-pillar',[.3,3,.35],[3,1.5,0]);
      tube('arch',Array.from({length:25},(_,i)=>{const a=i*Math.PI/24;return new Vector3(Math.cos(a)*3,3+Math.sin(a)*3,0);}),.16);
      for(const x of[-3,3])box('foot',[1,.16,1],[x,.08,0],dark);
    }else{
      tube('ring',Array.from({length:33},(_,i)=>{const a=i*Math.PI/16;return new Vector3(Math.cos(a)*3,Math.sin(a)*3,0);}),.13);
      tube('inner-ring',Array.from({length:33},(_,i)=>{const a=i*Math.PI/16;return new Vector3(Math.cos(a)*2.65,Math.sin(a)*2.65,0);}),.045);
    }
  }else if(kind==='crystals'||kind==='geometric_totem'){
    primary.specularColor.setAll(.85);primary.specularPower=96;
    for(let i=0;i<(kind==='crystals'?5:3);i++){
      const height=kind==='crystals'?2.8+Math.sin(i*2)*1.1:2.1;
      const mesh=CreateSphere(root.name+'-facet-'+i,{diameter:2,segments:2},scene);
      mesh.parent=root;mesh.material=primary;
      mesh.scaling.set(kind==='crystals'?.5:1.2,height/2,kind==='crystals'?.5:1.2);
      mesh.position.set(kind==='crystals'?(i-2)*.7:0,kind==='crystals'?height/2:1.2+i*1.8,kind==='crystals'?Math.sin(i)*.6:0);
      mesh.rotation.y=i*.6;mesh.rotation.z=kind==='crystals'?(i-2)*.12:Math.PI/4;
      mesh.computeWorldMatrix(true);mesh.position.y+=Math.max(0,.18-mesh.getBoundingInfo().boundingBox.minimumWorld.y);
    }
    box('plinth',[3.8,.2,2.2],[0,.1,0],dark);
  }else if(kind==='plant'){
    const pot=CreateCylinder(root.name+'-pot',{height:.8,diameterTop:1.2,diameterBottom:.9,tessellation:8},scene);pot.parent=root;pot.position.y=.4;pot.material=dark;
    const trunk=CreateCylinder(root.name+'-trunk',{height:2.1,diameter:.14,tessellation:6},scene);trunk.parent=root;trunk.position.y=1.8;trunk.material=steel;
    for(let i=0;i<7;i++){
      const a=i*Math.PI*2/7,leaf=CreateSphere(root.name+'-leaf-'+i,{diameter:1,segments:4},scene);
      leaf.parent=root;leaf.material=primary;leaf.scaling.set(.5,.2,2.8);leaf.rotation.y=a;
      leaf.position.set(Math.sin(a)*.9,2.7+Math.sin(i)*.2,Math.cos(a)*.9);
    }
  }else if(kind==='banner'){
    box('pole',[.12,5,.12],[0,2.5,0],steel);box('flag',[2.4,3.2,.08],[1.15,3.3,0]);
    box('symbol-up',[1,.12,.08],[1.15,3.5,-.06],dark);box('symbol-stem',[.12,1.1,.08],[1.15,3.1,-.06],dark);
    box('base',[1,.18,1],[0,.09,0],dark);
  }else if(kind==='pallet'){
    for(let level=0;level<3;level++){
      for(let i=0;i<5;i++)box('slat',[2.4,.1,.24],[0,.22+level*.38,-.75+i*.38]);
      for(const x of[-.9,.9])box('support',[.18,.25,1.9],[x,.1+level*.38,0],dark);
    }
  }else return false;
  return true;
}
