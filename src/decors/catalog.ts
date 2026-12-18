import { catalog, validateStageAsset, type DecorKind, type LightType } from '@aya/stage-kit';
export type DecorCategory = 'Écrans' | 'Structures' | 'Lumières' | 'Ambiance';
export interface DecorCatalogEntry {
    kind: string; label: string; description: string; file: string; thumbnail: string;
    decorKind?: DecorKind; lightType?: LightType; category: DecorCategory;
}
const category = (kind: DecorKind): DecorCategory => kind === 'screen' || kind === 'cylinder_screen' ? 'Écrans'
    : kind === 'lamp' ? 'Lumières' : ['speaker', 'tower', 'booth', 'stairs', 'pallet'].includes(kind) ? 'Structures' : 'Ambiance';
export const DECOR_CATALOG: readonly DecorCatalogEntry[] = [
    ...Object.entries(catalog).map(([key, label]) => ({ kind: 'aya-decor-' + key, label,
        description: 'Décor de l’atelier Aya, à placer avec les outils WAM.', decorKind: key as DecorKind,
        category: category(key as DecorKind), file: key + '.json', thumbnail: key + '.png' })),
    ...(['point', 'directional', 'hemispheric'] as const).map(type => ({ kind: 'aya-light-' + type,
        label: { point: 'Lumière ponctuelle', directional: 'Lumière directionnelle', hemispheric: 'Lumière ambiante' }[type],
        description: 'Type de lumière réel du catalogue partagé.', decorKind: 'lamp' as const, lightType: type,
        category: 'Lumières' as const, file: 'lamp-' + type + '.json', thumbnail: 'lamp-' + type + '.png' })),
    { kind: 'aya-decor-public', label: 'Public en demi-cercle', description: 'Public figuratif réutilisable.',
        category: 'Ambiance', file: 'audience.json', thumbnail: 'audience.png' },
];
export function decorAssetUrl(file: string, base = import.meta.env.BASE_URL) { return `${base}assets/decors/${file}`; }
export function validateCatalogDecor(value: unknown, entry: DecorCatalogEntry) {
    const asset = validateStageAsset(value);
    if (asset.version !== 2 || (entry.decorKind ? asset.kind !== 'decor' || asset.content.objects[0]?.kind !== entry.decorKind : asset.kind !== 'audience')) {
        throw new Error('Cet asset ne correspond pas au décor choisi.');
    }
    return asset;
}
export async function loadDecorAsset(entry: DecorCatalogEntry) {
    const response = await fetch(decorAssetUrl(entry.file));
    if (!response.ok) throw new Error(`Chargement du décor impossible (${response.status}).`);
    return validateCatalogDecor(await response.json(), entry);
}
