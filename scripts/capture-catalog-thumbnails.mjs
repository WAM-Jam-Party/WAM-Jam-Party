import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { DECOR_CATALOG } from '../src/decors/catalog.ts';
import { CONCERT_CATALOG } from '../src/concerts/catalog.ts';
import { STAGE_CATALOG } from '../src/stages/catalog.ts';
const require = createRequire(new URL('../../hyppolite-publication-aya/package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage();
try {
    await page.route('**/aya-thumbnail-tool.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><canvas id="capture"></canvas></body></html>' }));
    await page.goto('http://127.0.0.1:5184/aya-thumbnail-tool.html');
    // Reuse Vite's exact optimized Engine module, not a second raw Babylon copy.
    const runtimeCode = await (await fetch('http://127.0.0.1:5184/src/infrastructure/babylon/engine/createDecorRuntime.ts')).text();
    const engineURL = runtimeCode.match(/import \{ Engine \} from "([^"]+)"/)[1];
    await page.evaluate(async engineURL => {
        const { Engine } = await import(engineURL);
        window.ayaThumbnailEngine = new Engine(document.querySelector('canvas'), true, { preserveDrawingBuffer: true });
    }, engineURL);
    console.log('Moteur de capture initialisé.');
    const groups = [['stages', STAGE_CATALOG.slice(1)], ['decors', DECOR_CATALOG], ['concerts', CONCERT_CATALOG.slice(1)]];
    for (const [directory, entries] of groups) for (const entry of entries) {
        const asset = JSON.parse(await readFile(new URL('../public/assets/' + directory + '/' + entry.file, import.meta.url), 'utf8'));
        console.log('Capture : ' + entry.label);
        let timer;
        const png = await Promise.race([page.evaluate(async asset => {
            const { captureStageThumbnail } = await import('/src/infrastructure/babylon/engine/captureStageThumbnail.ts');
            return captureStageThumbnail(window.ayaThumbnailEngine, asset.stage ?? asset);
        }, asset), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Capture trop longue : ' + entry.label)), 60000); })])
            .finally(() => clearTimeout(timer));
        await writeFile(new URL('../public/assets/' + directory + '/' + entry.thumbnail, import.meta.url), Buffer.from(png.split(',')[1], 'base64'));
        console.log(directory + '/' + entry.thumbnail);
    }
    await page.evaluate(() => window.ayaThumbnailEngine.dispose());
} finally { await browser.close(); }
