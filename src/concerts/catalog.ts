import { parseConcertEnvironmentAsset } from '@aya/stage-kit';

export const CONCERT_KIND = 'aya-concert-1';
export const CONCERT_CATALOG = [{ kind: CONCERT_KIND, label: 'Concert 1 · complet',
    description: 'Plateau, décors, public, lumières, neuf caméras et console locale. Charger un seul ensemble.',
    file: 'concert-1.json', thumbnail: 'concert-1.png' },
    { kind: 'aya-concert-orbit', label: 'Orbit · assemblage sunset', description: 'Scène ronde, écran cylindrique, végétation, caméras et public.', file: 'orbit-sunset.json', thumbnail: 'orbit-sunset.png' },
    { kind: 'aya-concert-prisme', label: 'Prisme · nuit néon', description: 'Cristaux, néons, trois sorties vidéo et régie locale.', file: 'prisme-night.json', thumbnail: 'prisme-night.png' },
    { kind: 'aya-concert-horizon', label: 'Horizon · grand concert', description: 'Scène en croix, tapis, pylônes et caméras de concert.', file: 'horizon-live.json', thumbnail: 'horizon-live.png' },
] as const;
export const isConcertKind = (kind: string) => CONCERT_CATALOG.some(entry => entry.kind === kind);
export function concertAssetUrl(file: string, base = import.meta.env.BASE_URL) { return `${base}assets/concerts/${file}`; }
export async function loadConcertAsset(url: string) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Chargement du concert impossible (${response.status}).`);
    return parseConcertEnvironmentAsset(await response.text());
}
