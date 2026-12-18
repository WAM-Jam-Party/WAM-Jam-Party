import {validateDocument,parseDocument} from './domain/decors/decorDocument';
import type {DecorDocument} from './domain/decors/decorDocument';
import {MAX_DOCUMENT_BYTES} from './domain/decors/textureDefinition';
import {createConcertAssetDocument} from './assetComposition';

export interface ConcertProjectDocument {
 format:'aya-concert-project';version:1;name:string;savedAt:string;document:DecorDocument;
}
export function validateProjectDocument(value:unknown):ConcertProjectDocument {
 const project=value as ConcertProjectDocument;
 if(!project||project.format!=='aya-concert-project'||project.version!==1||
  typeof project.name!=='string'||!project.name.trim()||project.name.length>80||
  typeof project.savedAt!=='string'||project.savedAt.length>40||!Number.isFinite(Date.parse(project.savedAt)))throw new Error('Projet invalide ou version non prise en charge.');
 return {format:'aya-concert-project',version:1,name:project.name.trim(),savedAt:project.savedAt,document:validateDocument(project.document)};
}
export function createProjectDocument(document:DecorDocument,name:string,savedAt=new Date().toISOString()):ConcertProjectDocument {
 return validateProjectDocument({format:'aya-concert-project',version:1,name,savedAt,document});
}
export function parseProjectDocument(text:string):ConcertProjectDocument {
 if(text.length>MAX_DOCUMENT_BYTES)throw new Error('Projet trop volumineux.');
 const value=JSON.parse(text);
 return value?.format==='aya-decors'?createProjectDocument(parseDocument(text),'Projet importé'):validateProjectDocument(value);
}
export function serializeProjectDocument(project:ConcertProjectDocument):string{return JSON.stringify(validateProjectDocument(project),null,2);}
/** Use the existing renderer/format for a complete environment, including its public. */
export function projectToStageAsset(project:ConcertProjectDocument){
 const valid=validateProjectDocument(project);
 return createConcertAssetDocument(valid.document,{name:valid.name,thumbnail:'thumbnail.png',scope:'stage',performers:true,audience:true});
}
