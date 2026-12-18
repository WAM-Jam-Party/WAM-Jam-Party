import '@babylonjs/core/Meshes/instancedMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { createModelGroup } from '../modelGroup';
import { createAudiencePositions,defaultAudience } from '../../../../domain/decors/audienceDefinition';
import type { AudienceDefinition } from '../../../../domain/decors/audienceDefinition';
import type { StageDefinition } from '../../../../domain/concert/concertLayout';
import { createNavigationCollider } from '../navigationCollider';
export function createDecorAudience(scene: Scene,definition:AudienceDefinition=defaultAudience,stage?:StageDefinition) {
  const group=createModelGroup(scene,'decor-audience');
  const shirt=group.material('shirt',definition.color), skin=group.material('skin','#bd977c');
  const body=CreateBox('audience-body',{width:0.48,height:1,depth:0.3},scene);
  const head=CreateSphere('audience-head',{diameter:0.35,segments:6},scene);
  body.material=shirt;head.material=skin;body.isVisible=false;head.isVisible=false;
  body.parent=group.root;head.parent=group.root;body.isPickable=false;head.isPickable=false;
  const spectators:Mesh[]=[];
  createAudiencePositions(definition,stage).forEach(({x,z,rotation},i)=>{
    const person=new Mesh('spectator-'+i,scene);person.parent=group.root;person.position.set(x,0,z);person.rotation.y=rotation;person.isPickable=false;spectators.push(person);
    const b=body.createInstance('public-'+i);b.parent=person;b.position.set(0,0.85,0);b.isPickable=false;
    const h=head.createInstance('public-head-'+i);h.parent=person;h.position.set(0,1.55,0);h.isPickable=false;
    for(const mesh of [b,h])mesh.metadata={category:'concert',theme:'audience'};
    createNavigationCollider(scene,person,'audience-collision-'+i,[.52,1.75,.4],[0,.875,0]);
  });
  return {...group,spectators};
}
