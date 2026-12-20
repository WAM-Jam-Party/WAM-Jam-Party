import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { StageDefinition } from '../../../../domain/concert/concertLayout';
import { drumRiserLayout } from '../../../../domain/concert/concertLayout';
import { createModelGroup } from '../modelGroup';
import { stageGeometry } from './stageGeometry';
import { createTruss } from './createTruss';
import { markNavigation } from '../navigation';

/** Convex extruded fan, with independent UVs for a user-supplied floor image. */
function fanPlatform(scene:Scene,layout:StageDefinition) {
  const points:Vector3[]=[];
  for(let i=0;i<=24;i++){const a=Math.PI+i*Math.PI/24;points.push(new Vector3(Math.cos(a)*layout.width/2,0,Math.sin(a)*layout.depth/2));}
  points.push(new Vector3(layout.width/2,0,layout.depth/2),new Vector3(-layout.width/2,0,layout.depth/2));
  const positions:number[]=[],indices:number[]=[],uvs:number[]=[];
  const triangle=(a:Vector3,b:Vector3,c:Vector3)=>{for(const p of[a,b,c]){indices.push(positions.length/3);positions.push(p.x,p.y,p.z);uvs.push(p.x/layout.width+.5,p.z/layout.depth+.5);}};
  const top=new Vector3(0,layout.height,0),bottom=Vector3.Zero();
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],at=new Vector3(a.x,layout.height,a.z),bt=new Vector3(b.x,layout.height,b.z);
    triangle(top,at,bt);triangle(bottom,b,a);triangle(a,b,bt);triangle(a,bt,at);
  }
  const mesh=new Mesh('stage-deck',scene),data=new VertexData(),normals:number[]=[];
  VertexData.ComputeNormals(positions,indices,normals);data.positions=positions;data.indices=indices;data.normals=normals;data.uvs=uvs;data.applyToMesh(mesh);
  mesh.position.z=layout.centerZ;return mesh;
}

export function createSculptedStage(scene:Scene,layout:StageDefinition,options:{ground?:boolean}={}) {
  const group=createModelGroup(scene,'stage'),geometry=stageGeometry(scene,group.root);
  const deck=group.material('deck','#303a52'),black=group.material('black','#101725');
  const steel=group.material('steel','#71859e'),neon=group.material('rim','#43e7e1',true);
  const ground=group.material('ground','#202d30');
  if(options.ground!==false)geometry.box('festival-ground',[layout.groundSize,.2,layout.groundSize],[0,-.12,0],ground);
  let platform:Mesh;
  if(layout.shape==='crescent')platform=fanPlatform(scene,layout);
  else {
    platform=CreateCylinder('stage-deck',{height:layout.height,diameter:2,tessellation:layout.shape==='diamond'?4:48},scene);
    platform.scaling.set(layout.width/2,1,layout.depth/2);platform.position.set(0,layout.height/2,layout.centerZ);
  }
  platform.parent=group.root;platform.material=deck;platform.isPickable=false;
  platform.metadata={category:'concert',theme:'stage'};
  markNavigation(platform, 'walkable');
  const rim:Vector3[]=[];
  const sides=layout.shape==='diamond'?4:48;
  for(let i=0;i<=sides;i++){const a=i*Math.PI*2/sides;rim.push(new Vector3(Math.cos(a)*layout.width/2,layout.height+.03,layout.centerZ+Math.sin(a)*layout.depth/2));}
  const edge=CreateTube('stage-luminous-rim',{path:rim,radius:.055,tessellation:6},scene);edge.parent=group.root;edge.material=neon;edge.isPickable=false;
  const rearZ=layout.centerZ+layout.depth/2;
  if(layout.shape==='diamond') {
    for(const sign of[-1,1])createTruss(geometry,'prism-roof-'+sign,new Vector3(sign*layout.width/2,layout.height,layout.centerZ),new Vector3(0,layout.roofY,rearZ-2),steel);
    createTruss(geometry,'prism-back',new Vector3(0,layout.height,rearZ-2),new Vector3(0,layout.roofY,rearZ-2),steel);
  }else{
    const arc:Vector3[]=[];
    for(let i=0;i<=32;i++){
      const a=i*Math.PI/32;
      arc.push(new Vector3(Math.cos(a)*layout.width*.55,layout.height+Math.sin(a)*9,layout.centerZ+3));
    }
    const arch=CreateTube('luna-overhead-arch',{path:arc,radius:.18,tessellation:8},scene);arch.parent=group.root;arch.material=neon;arch.isPickable=false;
    if(layout.shape==='circle'){
      const path=Array.from({length:49},(_,i)=>new Vector3(Math.cos(i*Math.PI/24)*9,layout.roofY,layout.centerZ+Math.sin(i*Math.PI/24)*9));
      const halo=CreateTube('orbit-halo',{path,radius:.16,tessellation:8},scene);halo.parent=group.root;halo.material=neon;halo.isPickable=false;
      for(const x of[-7,7])createTruss(geometry,'orbit-tower-'+x,new Vector3(x,layout.height,layout.centerZ+6),new Vector3(x,layout.roofY,layout.centerZ+6),steel);
    }
  }
  for(let i=0;i<4;i++)geometry.box('stage-step-'+i,[2,layout.height*(i+1)/4,.6],[0,layout.height*(i+1)/8,layout.centerZ-layout.depth/2-2+i*.6],deck,'walkable');
  const riser=drumRiserLayout(layout);geometry.box('drum-riser',[riser.width,riser.height,riser.depth],[0,layout.height+riser.height/2,riser.centerZ],deck,'walkable');
  for(const x of[-layout.width/2-1,layout.width/2+1]){
    geometry.box('stage-speaker',[1.5,5,1.3],[x,2.5,layout.centerZ],black);
    geometry.box('speaker-glow',[.07,5,.05],[x,2.5,layout.centerZ-.67],neon);
  }
  return {...group,deckMaterial:deck};
}
