import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import type { Engine } from '@babylonjs/core/Engines/engine';
import { renderStageAsset } from '../index';
import type { StageAsset } from '../index';
import {environmentOf,environmentPalette} from '../domain/decors/environmentDefinition';

export async function captureStageThumbnail(engine: Engine, asset: StageAsset): Promise<string> {
  const width=engine.getRenderWidth(),height=engine.getRenderHeight();
  engine.setSize(640,360);
  const scene=new Scene(engine);scene.detachControl();
  scene.clearColor=Color4.FromHexString(environmentPalette(environmentOf(asset.content.environment).mode).horizon+'ff');
  let stage:ReturnType<typeof renderStageAsset>|undefined;
  try {
    stage=renderStageAsset(scene,asset);
    const bounds=stage.root.getHierarchyBoundingVectors();
    const target=bounds.min.add(bounds.max).scale(.5),span=bounds.max.subtract(bounds.min);
    const radius=(Math.max(span.y/(2*Math.tan(.4)),span.x/(2*Math.tan(.4)*(640/360)))+span.z/2)*1.2;
    const camera=new ArcRotateCamera('thumbnail',-Math.PI/2-.15,1.22,radius,target,scene);
    camera.minZ=.1;
    await scene.whenReadyAsync();scene.render();
    const canvas=engine.getRenderingCanvas();if(!canvas)throw new Error('Canvas indisponible.');
    const image=document.createElement('canvas');image.width=640;image.height=360;
    const context=image.getContext('2d');if(!context)throw new Error('Capture impossible.');
    context.drawImage(canvas,0,0,640,360);
    return image.toDataURL('image/png');
  } finally { stage?.dispose();scene.dispose();engine.setSize(width,height); }
}
