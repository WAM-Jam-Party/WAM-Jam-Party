import { parseConcertEnvironmentAsset } from '@aya/stage-kit';

export const CONCERT_KIND = 'aya-concert-1';
export const CONCERT_CATALOG = [{ kind: CONCERT_KIND, label: 'Concert 1 · complet',
    description: 'Plateau, décors, public, lumières, neuf caméras et console locale. Charger un seul ensemble.',
    file: 'concert-1.json', thumbnail: 'concert-1.png' }] as const;
export function concertAssetUrl(file: string, base = import.meta.env.BASE_URL) { return `${base}assets/concerts/${file}`; }
export async function loadConcertAsset(url: string) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Chargement du concert impossible (${response.status}).`);
    return parseConcertEnvironmentAsset(await response.text());
}
