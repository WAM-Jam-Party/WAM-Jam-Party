import type { Scene } from '@babylonjs/core/scene';
import type { Material } from '@babylonjs/core/Materials/material';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { ScreenId } from '../../../domain/direction/screenRouting';
import type { DecorObject } from '../../../../packages/stage-kit/src/domain/decors/decorDocument';
import type { DecorDisplay } from '../../../../packages/stage-kit/src/infrastructure/babylon/models/decors/displaySurface';
import { decorScreenSlots } from '../../../domain/concert/decorScreens';

export interface DecorVideoItem { object: DecorObject; display: DecorDisplay }
/** Panel screen of a decor display: `channel` 0 = colour or texture only. */
export interface DecorScreenChannel { readonly id: string; readonly channel: 0 | ScreenId; readonly mesh: AbstractMesh }

/**
 * Decor screens on the panel (17 December 2026, « tous indépendants »): video screen n of the decor is panel screen n.
 * Screens 1 to 3 borrow the material of the régie's screen of the same number, transition shaders included (no new
 * feed). Screens 4 to 6 are left to `attachDecorScreens`, which gives each one its own material; their overlays are
 * hidden here too. Colour/texture screens keep their decor look.
 */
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
      // Screens 4 to 6 have no borrowed source: their adopted material is left alone.
      const source=channel===0?undefined:sources.get(channel);
      if(!source||item.display.mesh.isDisposed())continue;
      const material=source();
      if(item.display.mesh.material!==material)item.display.mesh.material=material;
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
      const channels=decorScreenSlots(items.map((item)=>item.object));
      clear();
      bindings=items.map((item,index)=>({item,channel:channels[index],material:item.display.mesh.material,overlays:item.display.overlays.map(mesh=>mesh.isEnabled(false))}));
      for(const binding of bindings)if(binding.channel!==0)binding.item.display.overlays.forEach(mesh=>mesh.setEnabled(false));
      refresh();
    },
    refresh,dispose,
    channels:():DecorScreenChannel[]=>bindings.map(({item,channel})=>({id:item.object.id,channel,mesh:item.display.mesh})),
  };
}
