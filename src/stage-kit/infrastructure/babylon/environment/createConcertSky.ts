import '@babylonjs/core/Meshes/instancedMesh';
import {CreateSphere} from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {ShaderMaterial} from '@babylonjs/core/Materials/shaderMaterial';
import {Color3} from '@babylonjs/core/Maths/math.color';
import type {Scene} from '@babylonjs/core/scene';
import type {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import type {InstancedMesh} from '@babylonjs/core/Meshes/instancedMesh';
import {createModelGroup} from '../models/modelGroup';
import {environmentPalette} from '../../../domain/decors/environmentDefinition';
import type {EnvironmentMode} from '../../../domain/decors/environmentDefinition';

export function createConcertSky(scene:Scene,parent:TransformNode) {
  const group=createModelGroup(scene,'concert-sky');group.root.parent=parent;
  const sphere=CreateSphere('concert-sky-dome',{diameter:300,segments:16,sideOrientation:Mesh.BACKSIDE},scene);
  sphere.parent=group.root;sphere.isPickable=false;sphere.infiniteDistance=true;
  const shader=new ShaderMaterial('concert-sky-gradient',scene,{
    vertexSource:'precision highp float; attribute vec3 position; uniform mat4 worldViewProjection; varying float elevation; void main(){elevation=position.y/140.0;gl_Position=worldViewProjection*vec4(position,1.0);}',
    fragmentSource:'precision highp float; varying float elevation; uniform vec3 zenith; uniform vec3 horizon; void main(){float t=smoothstep(-0.02,0.82,elevation);gl_FragColor=vec4(mix(horizon,zenith,t),1.0);}'
  },{attributes:['position'],uniforms:['worldViewProjection','zenith','horizon']});
  shader.backFaceCulling=false;shader.disableDepthWrite=true;sphere.material=shader;
  const orb=CreateSphere('concert-sun-moon',{diameter:5,segments:12},scene);
  orb.parent=group.root;orb.isPickable=false;const orbMaterial=group.material('solar-disc','#fff1d2',true);orb.material=orbMaterial;
  const stars=CreateSphere('night-star-source',{diameter:.35,segments:2},scene);stars.parent=group.root;stars.isVisible=false;stars.isPickable=false;
  stars.material=group.material('starlight','#e9f2ff',true);
  const constellation:InstancedMesh[]=[];
  for(let i=0;i<48;i++){
    const a=i*2.399963,alt=.2+(i%13)/16,star=stars.createInstance('night-star-'+i);
    star.parent=group.root;star.position.set(Math.cos(a)*110,20+alt*100,Math.sin(a)*110);star.isPickable=false;constellation.push(star);
  }
  const update=(mode:EnvironmentMode)=>{
    const palette=environmentPalette(mode);
    shader.setColor3('zenith',Color3.FromHexString(palette.top));shader.setColor3('horizon',Color3.FromHexString(palette.horizon));
    orb.position.fromArray(palette.sunPosition);orbMaterial.emissiveColor=Color3.FromHexString(palette.sun);
    constellation.forEach(star=>star.setEnabled(mode==='night'));
  };
  update('day');
  return {root:group.root,update,dispose(){shader.dispose();group.dispose();}};
}
