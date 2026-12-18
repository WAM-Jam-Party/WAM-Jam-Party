import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { createModelGroup } from '../modelGroup';
import { createDecorLight } from '../lighting/createDecorLight';
import { createCreativeDecor } from './createCreativeDecor';
import { createSurfaceTexture } from './surfaceTexture';
import type { TextureDefinition } from '../../../../domain/decors/textureDefinition';
import type { DecorObject } from '../../../../domain/decors/decorDocument';
import { markNavigation, navigationRole } from '../navigation';
import { createCylinderScreen } from './createCylinderScreen';
import type { DecorDisplay } from './displaySurface';

export function createDecorObject(scene: Scene, object: DecorObject, initialTextures:readonly TextureDefinition[]=[]) {
  const group = createModelGroup(scene, object.id,true);
  const primary = group.material('primary', object.color);
  const dark = group.material('dark', '#111827');
  const steel = group.material('steel', '#8894ab');
  let textures=initialTextures;
  const applyTexture=createSurfaceTexture(scene,primary,id=>textures.find(t=>t.id===id),texture=>group.ownTexture(texture));
  const box = (name: string, dimensions: number[], position: number[], material = primary) => {
    const m = CreateBox(object.id + '-' + name, {width:dimensions[0],height:dimensions[1],depth:dimensions[2]}, scene);
    m.parent=group.root; m.position.set(position[0],position[1],position[2]); m.material=material;
    return m;
  };
  let lighting: ReturnType<typeof createDecorLight> | undefined;
  let display: DecorDisplay | undefined;
  if (createCreativeDecor(scene,group.root,object.kind,primary,dark,steel)) {
    // Theme geometry is owned by this same group.
  } else if (object.kind === 'screen') {
    box('frame',[7.5,4.4,0.4],[0,0,0],dark);
    const surface=CreatePlane(object.id+'-surface',{width:7,height:3.94},scene);
    surface.parent=group.root;surface.position.z=-.24;surface.material=primary;
    primary.disableLighting=true; primary.emissiveColor=Color3.FromHexString(object.color);
    const overlays=[];
    for (let i=-3;i<=3;i++) overlays.push(box('graphic-'+i,[0.08,2.6-Math.abs(i)*0.5,0.02],[i*0.65,0,-0.28],steel));
    display={id:object.id,kind:'flat',mesh:surface,overlays};
    surface.metadata={decorId:object.id};
  } else if (object.kind === 'speaker') {
    box('cabinet',[1.8,3.6,1.4],[0,1.8,0],dark);
    for (const y of [0.9,2.6]) {
      const cone=CreateCylinder(object.id+'-woofer-'+y,{height:0.08,diameter:1.3,tessellation:16},scene);
      cone.parent=group.root;cone.position.set(0,y,-0.74);cone.rotation.x=Math.PI/2;cone.material=primary;
    }
  } else if (object.kind === 'tower') {
    for (const x of [-0.4,0.4]) for (const z of [-0.4,0.4]) box('upright',[0.12,8,0.12],[x,4,z],steel);
    for (let y=0;y<=8;y++) {box('brace-x',[0.95,0.08,0.12],[0,y,-0.4]);box('brace-z',[0.12,0.08,0.95],[-0.4,y,0]);}
    box('foot',[1.4,0.15,1.4],[0,0.075,0],dark);
  } else if (object.kind === 'booth') {
    box('desk',[4,0.25,2],[0,1.2,0],dark);
    for(const x of [-1.6,1.6])box('leg',[0.15,1.2,1.7],[x,0.6,0],steel);
    box('console',[3.2,0.12,1.3],[0,1.4,0]);
    for(let i=0;i<8;i++)box('fader',[0.06,0.08,0.5],[-1.2+i*0.34,1.51,0],steel);
  } else if (object.kind === 'stairs') {
    for(let i=0;i<4;i++)markNavigation(box('step-'+i,[2,(i+1)*0.375,0.6],[0,(i+1)*0.1875,i*0.6],primary),'walkable');
  } else if (object.kind === 'cylinder_screen') {
    display={id:object.id,kind:'cylindrical',mesh:createCylinderScreen(scene,group.root,primary,dark),overlays:[]};
  } else if (object.kind === 'carpet') {
    markNavigation(box('carpet',[3,.035,9],[0,.02,0]),'walkable');
    box('border-left',[.08,.04,9],[-1.46,.02,0],steel);
    box('border-right',[.08,.04,9],[1.46,.02,0],steel);
  } else if (object.kind === 'glowstick') {
    const tube=CreateCylinder(object.id+'-tube',{height:2,diameter:.14,tessellation:8},scene);
    tube.parent=group.root;tube.material=primary;tube.position.y=1;
    primary.disableLighting=true;
    box('base',[.45,.12,.45],[0,.06,0],dark);
  } else lighting=createDecorLight(scene,group.root,primary,object);
  for(const mesh of group.root.getChildMeshes()) {
    mesh.metadata={...mesh.metadata,category:mesh.metadata?.xrNavigationHelper?'navigation-helper':mesh===display?.mesh?'video-surface':'concert',theme:'decors'};
    if(mesh.name.endsWith('-beam'))continue;
    mesh.metadata={...mesh.metadata,decorId:object.id};mesh.isPickable=!mesh.metadata.xrNavigationHelper;
    if(!navigationRole(mesh))markNavigation(mesh,'obstacle');
  }
  function update(o: DecorObject, nextTextures:readonly TextureDefinition[]=textures) {
    textures=nextTextures;
    group.root.position.fromArray(o.position);
    group.root.rotationQuaternion=Quaternion.FromEulerAngles(...o.rotation);
    group.root.scaling.fromArray(o.scale);
    primary.diffuseColor=Color3.FromHexString(o.color);
    if(['screen','glowstick','neon_arch','led_ring'].includes(o.kind))primary.emissiveColor=Color3.FromHexString(o.color);
    if(o.kind==='cylinder_screen')primary.emissiveColor=Color3.FromHexString(o.color).scale(.12);
    applyTexture(o.textureId,o.textureRepeat);
    if(lighting) {
      lighting.update(o);
    }
  }
  update(object);
  let disposed=false;
  return {root:group.root, display, update, dispose() {
    if(disposed)return;disposed=true;
    lighting?.dispose();group.dispose();
  }};
}
export function decorIdFromNode(node: TransformNode | null): string | undefined {
  while(node) {
    if(typeof node.metadata?.decorId==='string')return node.metadata.decorId;
    node=node.parent instanceof TransformNode ? node.parent : null;
  }
  return undefined;
}
