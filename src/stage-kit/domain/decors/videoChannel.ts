import type { DecorObject } from './decorDocument';

/** Three programme outputs, shared by as many physical screens as the concert contains. */
export function videoChannel(object: DecorObject, screenIndex: number): 0 | 1 | 2 | 3 {
  if(!['screen','cylinder_screen'].includes(object.kind))throw new Error('Ce décor ne possède pas de surface vidéo.');
  if(!Number.isSafeInteger(screenIndex)||screenIndex<0)throw new Error('Indice écran invalide.');
  return object.videoChannel??((screenIndex%3)+1) as 1|2|3;
}
