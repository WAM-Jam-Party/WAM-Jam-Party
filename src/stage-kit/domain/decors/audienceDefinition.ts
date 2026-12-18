import type { StageDefinition } from '../concert/concertLayout';
import { stageLayout } from '../concert/concertLayout';
import { isInsideStage } from './stagePresets';

export interface AudienceDefinition {
  layout: 'rows' | 'semicircle' | 'scattered';
  count: number;
  radius: number;
  spacing: number;
  color: string;
}
export const defaultAudience: Readonly<AudienceDefinition> = Object.freeze({layout:'rows',count:60,radius:18,spacing:1.6,color:'#445b78'});
export function validateAudience(value: unknown): AudienceDefinition {
  if(!value||typeof value!=='object')throw new Error('Public invalide.');
  const a=value as AudienceDefinition;
  if(!['rows','semicircle','scattered'].includes(a.layout)||!Number.isInteger(a.count)||a.count<0||a.count>240||
    !Number.isFinite(a.radius)||a.radius<8||a.radius>40||!Number.isFinite(a.spacing)||a.spacing<.8||a.spacing>3||
    typeof a.color!=='string'||!/^#[0-9a-f]{6}$/i.test(a.color))throw new Error('Paramètres du public hors limites.');
  return {...a};
}
export function createAudiencePositions(value: AudienceDefinition = defaultAudience, stage: StageDefinition = stageLayout) {
  const a=validateAudience(value), positions:{x:number;z:number;rotation:number}[]=[];
  let seed=123456;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  if(a.layout==='semicircle'){
    for(let ring=0;positions.length<a.count&&ring<100;ring++){
      const radius=a.radius+ring*a.spacing,number=Math.min(a.count-positions.length,Math.max(8,Math.floor(Math.PI*radius/a.spacing)));
      for(let j=0;j<number;j++){
        const angle=-Math.PI/2+(j+.5)*Math.PI/number,x=Math.sin(angle)*radius,z=stage.centerZ-Math.cos(angle)*radius;
        if(!isInsideStage(x,z,stage))positions.push({x,z,rotation:Math.atan2(-x,stage.centerZ-z)});
      }
    }
    if(positions.length!==a.count)throw new Error('Public trop dense.');
    return positions;
  }
  for(let i=0;positions.length<a.count&&i<3000;i++) {
    let x:number,z:number;
    {
      x=(i%16-7.5)*a.spacing;z=-3-Math.floor(i/16)*a.spacing;
      if(a.layout==='scattered'){x+=(random()-.5)*a.spacing*.6;z+=(random()-.5)*a.spacing*.6;}
    }
    if(!isInsideStage(x,z,stage))positions.push({x,z,rotation:Math.atan2(-x,stage.centerZ-z)});
  }
  if(positions.length!==a.count)throw new Error('Impossible de placer tout le public.');
  return positions;
}
