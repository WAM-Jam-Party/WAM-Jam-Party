import type { Scene } from '@babylonjs/core/scene';
import type { Material } from '@babylonjs/core/Materials/material';
type ScreenId = 1 | 2 | 3;
import type { DecorObject } from '../../../domain/decors/decorDocument';
import type { DecorDisplay } from '../models/decors/displaySurface';
import { videoChannel } from '../../../domain/decors/videoChannel';

export interface DecorVideoItem { object: DecorObject; display: DecorDisplay }
/** Borrow the director's materials, including its transition shaders. Never allocate another feed. */
export function createDecorVideoOutputs(scene:Scene,sources:ReadonlyMap<ScreenId,()=>Material|null>) {
  let bindings:{item:DecorVideoItem;channel:0|ScreenId;material:Material|null;overlays:boolean[]}[]=[];
  let disposed=false;
  const clear=()=>{
    for(const {item,material,overlays} of bindings){
      if(!item.display.mesh.isDisposed())item.display.mesh.material=material;
      item.display.overlays.forEach((mesh,i)=>{if(!mesh.isDisposed())mesh.setEnabled(overlays[i]);});
    }
    bindings=[];
  };
  const refresh=()=>{
    for(const {item,channel} of bindings){
      if(channel===0||item.display.mesh.isDisposed())continue;
      const source=sources.get(channel)?.()??null;
      if(item.display.mesh.material!==source)item.display.mesh.material=source;
    }
  };
  const before=scene.onBeforeRenderObservable.add(refresh);
  const dispose=()=>{
    if(disposed)return;disposed=true;clear();scene.onBeforeRenderObservable.remove(before);scene.onDisposeObservable.remove(end);
  };
  const end=scene.onDisposeObservable.add(dispose);
  return {
    sync(items:readonly DecorVideoItem[]){
      if(disposed)return;
      const channels=items.map((item,index)=>videoChannel(item.object,index));
      clear();
      bindings=items.map((item,index)=>({item,channel:channels[index],material:item.display.mesh.material,overlays:item.display.overlays.map(mesh=>mesh.isEnabled(false))}));
      for(const binding of bindings)if(binding.channel!==0)binding.item.display.overlays.forEach(mesh=>mesh.setEnabled(false));
      refresh();
    },
    refresh,dispose,
    channels:()=>bindings.map(({item,channel})=>({id:item.object.id,channel})),
  };
}
