import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../../', import.meta.url));
const kit = path.join(root, 'src/stage-kit');

test('a checkout installs without an Aya npm package or a sibling authoring repository', async () => {
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    const lock = JSON.parse(await readFile(path.join(root, 'package-lock.json'), 'utf8'));
    assert.equal(pkg.dependencies['@aya/stage-kit'], undefined);
    assert.equal(lock.packages[''].dependencies['@aya/stage-kit'], undefined);
    assert.equal(lock.packages['node_modules/@aya/stage-kit'], undefined);
    assert.ok(!JSON.stringify(lock).includes('hyppolite-publication-aya'));
    assert.equal(pkg.devDependencies.playwright, lock.packages[''].devDependencies.playwright);
});

test('every internal Stage Kit import resolves to tracked source within WAM, not an external folder', async () => {
    let modules = 0;
    async function check(directory) {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
            const file = path.join(directory, entry.name);
            if (entry.isDirectory()) { await check(file); continue; }
            if (!file.endsWith('.ts')) continue;
            modules++;
            const source = await readFile(file, 'utf8');
            for (const [, specifier] of source.matchAll(/(?:from\s+|import\s*)['"]([^'"]+)['"]/g)) {
                assert.ok(!specifier.includes('@aya/') && !specifier.includes('hyppolite'), file);
                if (!specifier.startsWith('.')) continue;
                const resolved = path.resolve(directory, specifier);
                assert.ok(resolved.startsWith(kit + path.sep), 'import sortant du module : ' + specifier);
                let exists = false;
                for (const candidate of [resolved, resolved + '.ts', path.join(resolved, 'index.ts')]) {
                    try { await access(candidate); exists = true; break; } catch {}
                }
                assert.ok(exists, file + ' → ' + specifier);
            }
        }
    }
    await check(kit); assert.ok(modules >= 53);
});
