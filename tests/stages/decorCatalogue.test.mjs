import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DECOR_CATALOG, validateCatalogDecor } from '../../src/decors/catalog.ts';
import { CONCERT_CATALOG } from '../../src/concerts/catalog.ts';
import { STAGE_CATALOG } from '../../src/stages/catalog.ts';
import { catalog, validateStageAsset, validateConcertEnvironmentAsset } from '../../src/stage-kit/index.ts';
const read = async path => JSON.parse(await readFile(new URL('../../public/assets/' + path, import.meta.url), 'utf8'));
test('WAM carries every existing workshop object and all six plateaux with distinct stable native kinds', async () => {
    assert.equal(STAGE_CATALOG.length, 6); assert.equal(CONCERT_CATALOG.length, 4);
    for (const kind of Object.keys(catalog)) assert.ok(DECOR_CATALOG.some(entry => entry.decorKind === kind));
    const kinds = [...STAGE_CATALOG, ...CONCERT_CATALOG, ...DECOR_CATALOG].map(entry => entry.kind);
    assert.equal(new Set(kinds).size, kinds.length);
    for (const [directory, entries] of [['stages', STAGE_CATALOG], ['concerts', CONCERT_CATALOG], ['decors', DECOR_CATALOG]]) {
        for (const entry of entries) {
            const png = await readFile(new URL('../../public/assets/' + directory + '/' + entry.thumbnail, import.meta.url));
            assert.equal(png.subarray(1, 4).toString(), 'PNG');
        }
    }
    for (const entry of DECOR_CATALOG) validateCatalogDecor(await read('decors/' + entry.file), entry);
    const presets = new Set();
    for (const entry of STAGE_CATALOG) presets.add(validateStageAsset(await read('stages/' + entry.file)).content.preset);
    assert.equal(presets.size, 6); assert.ok(presets.has('arena'));
});
test('complete assemblies preserve cameras, local booth, audience and the three logical outputs', async () => {
    for (const entry of CONCERT_CATALOG) {
        const asset = validateConcertEnvironmentAsset(await read('concerts/' + entry.file));
        assert.equal(asset.cameras.length, 9); assert.equal(asset.routing.length, 3);
        assert.equal(asset.stage.include.audience, true); assert.ok(asset.stage.content.objects.some(object => object.kind === 'booth'));
        assert.equal(asset.stage.content.objects.filter(object => ['screen', 'cylinder_screen'].includes(object.kind)).length, 3);
    }
});
