export interface TextureDefinition { id:string; name:string; dataUrl:string; width:number; height:number }
export const MAX_DOCUMENT_BYTES=6_000_000;
export const MAX_ASSET_BYTES=8_000_000;
export function validateTextures(value:unknown):TextureDefinition[] {
  if(!Array.isArray(value)||value.length>8)throw new Error('8 textures maximum.');
  const ids=new Set<string>();let total=0;
  return value.map(value=>{
    const t=value as TextureDefinition;
    if(!t||typeof t.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(t.id)||ids.has(t.id)||
      typeof t.name!=='string'||!t.name.trim()||t.name.length>100||
      !Number.isInteger(t.width)||t.width<1||t.width>1024||!Number.isInteger(t.height)||t.height<1||t.height>1024||
      typeof t.dataUrl!=='string'||t.dataUrl.length>700000||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(t.dataUrl))throw new Error('Texture invalide (PNG/JPEG/WebP, 1024 px maximum).');
    total+=t.dataUrl.length;if(total>MAX_DOCUMENT_BYTES-100000)throw new Error('Textures trop volumineuses.');
    ids.add(t.id);return {...t};
  });
}
