export const lightTypes={spot:'Spot',point:'Ponctuelle',directional:'Directionnelle',hemispheric:'Ambiante hémisphérique'} as const;
export type LightType=keyof typeof lightTypes;
export interface LightDefinition {
 type:LightType; range:number; angle:number; exponent:number; groundColor:string;
}
export const defaultLight:Readonly<LightDefinition>=Object.freeze({type:'spot',range:24,angle:60,exponent:2,groundColor:'#26354b'});
export function lightSettings(value?:LightDefinition):LightDefinition {
 if(value===undefined)return {...defaultLight};
 if(!value||typeof value!=='object'||!Object.hasOwn(lightTypes,value.type)||
  !Number.isFinite(value.range)||value.range<1||value.range>60||
  !Number.isFinite(value.angle)||value.angle<5||value.angle>150||
  !Number.isFinite(value.exponent)||value.exponent<0||value.exponent>16||
  typeof value.groundColor!=='string'||!/^#[a-fA-F0-9]{6}$/.test(value.groundColor))throw new Error('Paramètres de lumière invalides.');
 return structuredClone(value);
}
