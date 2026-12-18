// Authoring data only: all geometry and validation come from the ONE Stage Kit.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createPreset, newObject, createConcertAssetDocument, createConcertEnvironmentAsset,
    defaultLight, validateConcertEnvironmentAsset } from '../src/stage-kit/index.ts';
import { DECOR_CATALOG } from '../src/decors/catalog.ts';
import { CONCERT_CATALOG } from '../src/concerts/catalog.ts';
const root = new URL('../public/assets/', import.meta.url);
for (const directory of ['stages', 'decors', 'concerts']) await mkdir(new URL(directory + '/', root), { recursive: true });
const save = (path, asset) => writeFile(new URL(path, root), JSON.stringify(asset, null, 2) + '\n');
for (const preset of ['festival', 'arena', 'runway', 'crescent', 'diamond']) {
    await save('stages/' + preset + '.json', createConcertAssetDocument(createPreset(preset), {
        name: { festival: 'Festival', arena: 'Orbit circulaire', runway: 'Horizon en croix', crescent: 'Luna', diamond: 'Prisme' }[preset],
        thumbnail: 'assets/stages/' + preset + '.png', scope: 'stage', performers: false, audience: false,
    }));
}
for (const entry of DECOR_CATALOG) {
    const doc = createPreset('compact'); doc.objects = [];
    if (entry.decorKind) {
        const object = newObject(entry.decorKind, 'catalog-' + entry.decorKind);
        if (entry.lightType) object.light = { ...defaultLight, type: entry.lightType };
        if (['screen', 'cylinder_screen'].includes(entry.decorKind)) object.videoChannel = 1;
        doc.objects.push(object);
    } else doc.audience = { layout: 'semicircle', count: 24, radius: 16, spacing: 1.8, color: '#445b78' };
    await save('decors/' + entry.file, createConcertAssetDocument(doc, {
        name: entry.label, thumbnail: 'assets/decors/' + entry.thumbnail,
        scope: entry.decorKind ? 'selected' : 'audience', selectedId: doc.objects[0]?.id,
    }));
}
for (const entry of CONCERT_CATALOG.slice(1)) {
    const preset = entry.kind.endsWith('orbit') ? 'arena' : entry.kind.endsWith('prisme') ? 'diamond' : 'runway';
    const doc = createPreset(preset);
    doc.environment = { mode: preset === 'diamond' ? 'night' : 'sunset', ground: preset === 'runway' ? 'asphalt' : 'grass', brightness: 1, quality: 'performance' };
    doc.floor = preset === 'runway' ? 'wood' : 'dark';
    doc.audience = { layout: 'semicircle', count: 24, radius: preset === 'runway' ? 23 : 18, spacing: 1.8, color: '#42516c' };
    const add = (kind, id, position, color) => { const object = newObject(kind, id); object.position = position;
        if (color) object.color = color; doc.objects.push(object); return object; };
    add('booth', 'regie-locale', [15, 0, -14]);
    add('stairs', 'escalier-gauche', [-8, 0, 1]); add('stairs', 'escalier-droit', [8, 0, 1]);
    if (preset !== 'runway') {
        add('screen', 'lateral-gauche', [-15, 6, 8]).videoChannel = 2;
        add('screen', 'lateral-droit', [15, 6, 8]).videoChannel = 3;
        doc.objects.find(o => o.kind === 'screen' || o.kind === 'cylinder_screen').videoChannel = 1;
    }
    if (preset === 'arena') {
        for (const x of [-14, 14]) { add('plant', 'jardin-' + (x < 0 ? 'gauche' : 'droit'), [x, 0, -3]); }
        add('neon_arch', 'portail-entree', [0, 0, -14], '#ffbb80');
    } else {
        for (const [i, x] of [-14, -10, 10, 14].entries()) {
            add(preset === 'diamond' ? 'glowstick' : 'tower', 'structure-' + i, [x, 0, 5], i % 2 ? '#f74dbd' : '#59f0e2');
        }
        add('carpet', 'tapis-accueil', [0, preset === 'runway' ? 1.52 : .03, -10]);
        if (preset === 'diamond') add('neon_arch', 'portail-neon', [0, 0, 17]);
    }
    const asset = createConcertEnvironmentAsset(createConcertAssetDocument(doc, { name: entry.label,
        thumbnail: 'assets/concerts/' + entry.thumbnail, scope: 'stage', performers: true, audience: true }));
    // Secondary assemblies start with one shared camera feed across their screens.
    // Their consoles can select further cameras, up to three distinct feeds each.
    asset.routing = [1, 1, 1];
    await save('concerts/' + entry.file, validateConcertEnvironmentAsset(asset));
}
// Ensure the original authored fixture remains readable; do not overwrite it.
validateConcertEnvironmentAsset(JSON.parse(await readFile(new URL('concerts/concert-1.json', root), 'utf8')));
console.log('Catalogue généré : 6 plateaux, 4 concerts et ' + DECOR_CATALOG.length + ' décors/lumières/public.');
