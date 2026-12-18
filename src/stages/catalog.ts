import { parseStageAsset, type StageAsset } from '@aya/stage-kit';

/** Stable kinds travel through WAM's normal node/network registry. */
export const STAGE_CATALOG = [{
    kind: 'aya-stage-simple',
    label: 'Scène Aya · compacte',
    description: 'Première scène de concert Aya. Saisir et placer avec les outils WAM habituels.',
    file: 'aya-stage-simple.json',
    thumbnail: 'aya-stage-simple.png',
},
{ kind: 'aya-stage-festival', label: 'Festival · trois écrans', description: 'Plateau festival de l’atelier Aya.', file: 'festival.json', thumbnail: 'festival.png' },
{ kind: 'aya-stage-orbit', label: 'Orbit · scène circulaire', description: 'Plateau rond, écran cylindrique et anneau lumineux.', file: 'arena.json', thumbnail: 'arena.png' },
{ kind: 'aya-stage-horizon', label: 'Horizon · scène en croix', description: 'Longue avancée de concert en croix.', file: 'runway.json', thumbnail: 'runway.png' },
{ kind: 'aya-stage-luna', label: 'Luna · scène en éventail', description: 'Plateau ouvert en éventail.', file: 'crescent.json', thumbnail: 'crescent.png' },
{ kind: 'aya-stage-prisme', label: 'Prisme · scène en losange', description: 'Plateau géométrique et cristaux.', file: 'diamond.json', thumbnail: 'diamond.png' },
] as const;

export function stageAssetUrl(file: string, base = import.meta.env.BASE_URL): string {
    return `${base}assets/stages/${file}`;
}

export async function loadStageAsset(url: string, fetchAsset: typeof fetch = fetch): Promise<StageAsset> {
    const response = await fetchAsset(url);
    if (!response.ok) throw new Error(`Chargement de la scène impossible (${response.status}) : ${url}`);
    const asset = parseStageAsset(await response.text());
    if (asset.version !== 2 || asset.kind !== 'stage') throw new Error('Ce catalogue attend une stage exportée en version 2.');
    return asset;
}
