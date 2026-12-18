import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { DECOR_CATALOG } from '../src/decors/catalog.ts';
import { CONCERT_CATALOG } from '../src/concerts/catalog.ts';
import { STAGE_CATALOG } from '../src/stages/catalog.ts';
const base = process.env.WAM_TEST_URL || 'http://127.0.0.1:5181';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage();
try {
    await page.route('**/aya-thumbnail-tool.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><canvas id="capture"></canvas></body></html>' }));
    await page.goto(base + '/aya-thumbnail-tool.html');
    const manifest = await (await fetch(base + '/.vite/manifest.json')).json();
    const toolURL = base + '/' + manifest['tests/stages/thumbnailEntry.ts'].file;
    console.log('Outil de capture interne WAM prêt.');
    const groups = [['stages', STAGE_CATALOG.slice(1)], ['decors', DECOR_CATALOG], ['concerts', CONCERT_CATALOG.slice(1)]];
    for (const [directory, entries] of groups) for (const entry of entries) {
        const asset = JSON.parse(await readFile(new URL('../public/assets/' + directory + '/' + entry.file, import.meta.url), 'utf8'));
        console.log('Capture : ' + entry.label);
        let timer;
        const png = await Promise.race([page.evaluate(async ({ asset, toolURL }) => {
            const { thumbnail } = await import(toolURL);
            return thumbnail(asset.stage ?? asset);
        }, { asset, toolURL }), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Capture trop longue : ' + entry.label)), 60000); })])
            .finally(() => clearTimeout(timer));
        await writeFile(new URL('../public/assets/' + directory + '/' + entry.thumbnail, import.meta.url), Buffer.from(png.split(',')[1], 'base64'));
        console.log(directory + '/' + entry.thumbnail);
    }
} finally { await browser.close(); }
