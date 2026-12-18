import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const require = createRequire(new URL('../../../hyppolite-publication-aya/package.json', import.meta.url));
const { chromium } = require('playwright');
const base = process.env.WAM_TEST_URL || 'http://127.0.0.1:5173';
const output = new URL('../../test-results/concerts/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'] });
let page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const result = { steps: [], pageErrors: [], consoleErrors: [] };
const monitor = () => {
    page.on('pageerror', e => result.pageErrors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') result.consoleErrors.push(m.text()); });
}; monitor();
let observerURL;
async function frames(count = 5) { await page.evaluate(count => new Promise(resolve => {
    let frame = 0; const tick = () => ++frame >= count ? resolve() : requestAnimationFrame(tick);
    requestAnimationFrame(tick);
}), count); }
async function inspect(method = 'snapshot', arg) {
    return page.evaluate(async ({ url, method, arg }) => (await import(url))[method](arg), { url: observerURL, method, arg });
}
async function waitFor(check, timeout = 90000) {
    const start = Date.now(); while (Date.now() - start < timeout) { if (await check()) return; await frames(10); }
    throw new Error('Délai dépassé : ' + check.toString().slice(0, 170));
}
async function clickPoint(point) {
    assert.ok(point && point.x > 0 && point.x < 1440 && point.y > 0 && point.y < 900, 'contrôle visible à l’écran');
    await page.mouse.move(point.x, point.y); await frames(10);
    await page.mouse.down(); await frames(3); await page.mouse.up(); await frames(12);
}
async function shop(label) {
    let point; await waitFor(async () => !!(point = await inspect('controlPoint', label)));
    await clickPoint(point); console.log('Catalogue : ' + label);
}
async function hand(label) {
    let point = await inspect('handControlPoint', label);
    for (let i = 0; !point && i < 12; i++) {
        const center = await inspect('handMenuCenter'); await page.mouse.move(center.x, center.y); await frames(5);
        await page.keyboard.down('ArrowDown'); await frames(15); await page.keyboard.up('ArrowDown'); await frames(5);
        point = await inspect('handControlPoint', label);
    }
    if (!point) throw new Error('Commande native inaccessible : ' + label);
    await clickPoint(point); console.log('Menu : ' + label);
}
async function load(path) {
    await shot('avant-chargement');
    const chooser = page.waitForEvent('filechooser', { timeout: 15000 }); await hand('📂 Charger concert');
    await (await chooser).setFiles(path); console.log('Fichier choisi : ' + path); await frames(20);
}
async function shot(name) { await frames(); await page.screenshot({ path: fileURLToPath(new URL(name + '.png', output)) }); }
async function sampleRenderedSurface(probeName, arg) {
    const info = await inspect(probeName, arg);
    assert.ok(info, 'surface introuvable : ' + (arg ?? probeName));
    const b = info.bounds2d;
    const width = b.maxX - b.minX, height = b.maxY - b.minY;
    const x = Math.max(0, Math.round(b.minX + width * 0.18));
    const y = Math.max(0, Math.round(b.minY + height * 0.18));
    const w = Math.min(1440 - x, Math.max(4, Math.round(width * 0.64)));
    const h = Math.min(900 - y, Math.max(4, Math.round(height * 0.64)));
    const png = await page.screenshot({ clip: { x, y, width: w, height: h } });
    const stats = await page.evaluate(async b64 => {
        const img = new Image();
        await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = 'data:image/png;base64,' + b64; });
        const canvas = document.createElement('canvas');
        canvas.width = img.width; canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let nonWhite = 0, dark = 0, bright = 0, minLuma = 255, maxLuma = 0;
        const total = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i + 1], b = data[i + 2];
            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            if (r < 240 || g < 240 || b < 240) nonWhite++;
            if (luma < 85) dark++;
            if (luma > 160) bright++;
            if (luma < minLuma) minLuma = luma;
            if (luma > maxLuma) maxLuma = luma;
        }
        return { total, nonWhiteRatio: nonWhite / total, darkRatio: dark / total, brightRatio: bright / total, minLuma, maxLuma };
    }, png.toString('base64'));
    return { info, stats };
}
async function walkTo(target) {
    for (let attempt = 0; attempt < 20; attempt++) {
        const state = await inspect(), delta = [target[0] - state.camera[0], target[2] - state.camera[2]];
        if (Math.hypot(...delta) < .25) return;
        const forward = delta[0] * state.forward[0] + delta[1] * state.forward[2];
        const right = delta[0] * state.right[0] + delta[1] * state.right[2];
        const step = Math.abs(forward) >= Math.abs(right) ? ['w', 's', forward] : ['d', 'a', right];
        const key = step[2] > 0 ? step[0] : step[1];
        await page.keyboard.down(key); await frames(Math.max(1, Math.min(60, Math.round(Math.abs(step[2]) / .1))));
        await page.keyboard.up(key); await frames(3);
    }
    throw new Error('La marche native n’a pas atteint la console');
}
async function turnTo(direction) {
    for (let i = 0; i < 8; i++) {
        const state = await inspect();
        let delta = Math.atan2(direction[0], direction[2]) - Math.atan2(state.forward[0], state.forward[2]);
        delta = Math.atan2(Math.sin(delta), Math.cos(delta)); if (Math.abs(delta) < .035) return;
        await page.mouse.move(720, 450); await page.keyboard.down('Shift'); await frames(4);
        await page.mouse.move(720 + Math.max(-600, Math.min(600, delta / .002)), 450, { steps: 10 });
        await page.keyboard.up('Shift'); await frames(8);
    }
    throw new Error('La rotation native n’a pas orienté la vue vers la console');
}
try {
    const fixture = JSON.parse(await readFile(new URL('../../public/assets/concerts/concert-1.json', import.meta.url), 'utf8'));
    const exportPath = fileURLToPath(new URL('atelier.concert.json', output));
    if (!process.env.WAM_REUSE_EXPORT) {
    const sourcePath = fileURLToPath(new URL('source.stage.json', output));
    await writeFile(sourcePath, JSON.stringify(fixture.stage));
    await page.goto('http://127.0.0.1:5184/index.html', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.locator('#concert-file').waitFor({ state: 'attached' });
    await waitFor(async () => page.locator('#concert-file').isEnabled());
    await page.locator('#concert-file').setInputFiles(sourcePath);
    await waitFor(async () => (await page.locator('#concert-workspace-status').innerText()).includes(fixture.stage.name));
    const sourceDownload = page.waitForEvent('download'); await page.locator('#export-concert-wam').click();
    await (await sourceDownload).saveAs(exportPath);
    const exported = JSON.parse(await readFile(exportPath, 'utf8'));
    assert.equal(exported.format, 'aya-concert-environment'); assert.equal(exported.cameras.length, 9);
    assert.match(exported.stage.thumbnail, /^data:image\/png/); assert.equal(exported.stage.content.objects.length, fixture.stage.content.objects.length);
    await shot('01-export-atelier'); result.steps.push('export réel depuis l’atelier : décor, 9 caméras, routage et capture PNG');
    await page.close(); page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); monitor();
    }
    const exported = JSON.parse(await readFile(exportPath, 'utf8'));
    const manifest = await (await fetch(base + '/.vite/manifest.json')).json();
    observerURL = base + '/' + manifest['tests/stages/browserObserver.ts'].file;
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click({ timeout: 240000 });
    await page.getByRole('button', { name: /Temporary Session/ }).click({ timeout: 60000 });
    await page.waitForURL(/app.*session|session.*app/, { timeout: 60000 });
    await page.locator('#renderCanvas').waitFor({ state: 'visible', timeout: 300000 });
    await page.locator('#wj-loading-overlay').waitFor({ state: 'hidden', timeout: 300000 });
    await waitFor(async () => !!(await inspect().catch(() => null)), 300000); await frames(25);
    assert.equal((await inspect()).animatedGroundPaused, false, 'le sol animé est actif avant l’arrivée d’un concert');
    await page.keyboard.press('y'); await shop('Décors'); await shop('Concerts'); await shot('02-catalogue');
    await shop('Concert 1 · complet'); await waitFor(async () => (await inspect()).concerts.length === 1); await frames(45);
    result.catalogue = await inspect();
    assert.equal(result.catalogue.animatedGroundPaused, true, 'le sol animé se met en pause pendant le concert');
    result.steps.push('concert complet instancié par le catalogue natif WAM');
    page.once('dialog', dialog => dialog.accept('notesbox')); await page.keyboard.press('p');
    await waitFor(async () => (await inspect()).nodes.some(node => node.label === 'NoteBox'));
    const instrument = (await inspect()).nodes.find(node => node.label === 'NoteBox').id;
    const previous = (await inspect()).concerts[0].id;
    await load(exportPath); await waitFor(async () => { const s = await inspect(); return s.concerts.length === 1 && s.concerts[0].id !== previous; });
    let state = await inspect(); assert.ok(state.nodes.some(node => node.id === instrument));
    assert.equal(state.animatedGroundPaused, true, 'le sol reste en pause après remplacement');
    assert.deepEqual(state.concerts[0].asset.cameras, exported.cameras);
    assert.ok(Math.abs(state.concerts[0].pitch) < .001 && Math.abs(state.concerts[0].roll) < .001);
    result.steps.push('import du fichier exporté par l’atelier sans retirer la NoteBox');
    const consolePose = await inspect('consolePose');
    await walkTo(consolePose.position.map((v, i) => v + consolePose.front[i] * 5));
    await turnTo(consolePose.front.map(v => -v));
    await page.mouse.move(1400, 100); await shot('03-console-locale');
    const statusRendered = await sampleRenderedSurface('consoleSurfaceProbe', 'concert-console-status');
    assert.deepEqual(statusRendered.info.emissiveColor, [0, 0, 0]);
    assert.ok(statusRendered.stats.darkRatio > 0.3 && statusRendered.stats.brightRatio > 0.01, 'bandeau console lisible (fond sombre + texte clair)');
    const screen1ButtonRendered = await sampleRenderedSurface('consoleSurfaceProbe', 'concert-console-screen-1');
    assert.deepEqual(screen1ButtonRendered.info.emissiveColor, [0, 0, 0]);
    assert.ok(screen1ButtonRendered.stats.darkRatio > 0.3 && screen1ButtonRendered.stats.brightRatio > 0.01, 'bouton ÉCRAN 1 lisible');
    await clickPoint(await inspect('consolePoint', 'concert-camera-C1'));
    await clickPoint(await inspect('consolePoint', 'concert-screen-2')); await frames(15);
    const video1 = await inspect('videoProbe', 'screen-1');
    await clickPoint(await inspect('consolePoint', 'concert-camera-C2'));
    await clickPoint(await inspect('consolePoint', 'concert-screen-2')); await frames(15);
    const video2 = await inspect('videoProbe', 'screen-1');
    assert.ok(video1?.colour > 0 && video2?.colour > 0, 'les rendus caméra contiennent des pixels visibles');
    assert.notEqual(video1.camera, video2.camera); assert.notEqual(video1.hash, video2.hash);
    await clickPoint(await inspect('consolePoint', 'concert-screen-1')); await frames(10);
    state = await inspect(); assert.deepEqual(state.concerts[0].asset.routing.slice(0, 2), [2, 2]);
    assert.ok(state.concerts[0].feeds <= 3); result.video = [video1, video2];
    result.consoleRendered = { status: statusRendered.stats, screenButton: screen1ButtonRendered.stats };
    result.steps.push('console physique : C1 puis C2 sur E2, changement réel des pixels, partage du flux sur E1');
    await page.mouse.move(1400, 100); await shot('04-cameras-ecrans');
    const savedDownload = page.waitForEvent('download'); await hand('💾 Sauver concert');
    const savedPath = fileURLToPath(new URL('concert.wam-concert.json', output)); await (await savedDownload).saveAs(savedPath);
    const saved = JSON.parse(await readFile(savedPath, 'utf8'));
    assert.equal(saved.format, 'wam-concert-project'); assert.deepEqual(saved.graph.nodes[0].data.concert.routing.slice(0, 2), [2, 2]);
    result.steps.push('sauvegarde JSON par le menu natif avec poses, caméras et affectations');
    saved.graph.nodes[0].data.concert.cameras.find(c => c.id === 2).fovDegrees = 62;
    saved.graph.nodes[0].data.concert.stage.name += ' · rechargé';
    const changedPath = fileURLToPath(new URL('concert-modifie.wam-concert.json', output)); await writeFile(changedPath, JSON.stringify(saved));
    const reload = async path => { const id = (await inspect()).concerts[0].id; await load(path);
        await waitFor(async () => { const s = await inspect(); return s.concerts.length === 1 && s.concerts[0].id !== id; });
        await waitFor(async () => !(await inspect()).menuOpen); await frames(20); return inspect(); };
    const after = await reload(changedPath);
    assert.equal(after.concerts[0].asset.cameras.find(c => c.id === 2).fovDegrees, 62);
    assert.ok(after.nodes.some(node => node.id === instrument));
    const repeated = await reload(changedPath);
    assert.deepEqual(repeated.resources, after.resources, 'un second remplacement ne doit pas accumuler les ressources');
    assert.ok(repeated.nodes.some(node => node.id === instrument)); result.restored = repeated;
    result.steps.push('rechargements successifs, caméra modifiée conservée, ressources stables et instrument intact');
    const invalid = structuredClone(saved); invalid.graph.nodes[0].kind = 'external-code';
    const invalidPath = fileURLToPath(new URL('invalide.json', output)); await writeFile(invalidPath, JSON.stringify(invalid));
    await load(invalidPath); await waitFor(async () => !(await inspect()).menuOpen);
    assert.equal((await inspect()).concerts[0].id, repeated.concerts[0].id);
    result.steps.push('fichier invalide refusé sans remplacer le concert');
    await walkTo([0, 1.6, -25]); await turnTo([0, 0, 1]);
    await page.mouse.move(1400, 100); await shot('05-concert-restaure');
    const renderedScreens = {};
    for (const sid of ['screen-0', 'screen-1', 'screen-2']) {
        const s = await sampleRenderedSurface('videoSurfaceProbe', sid);
        assert.deepEqual(s.info.emissiveColor, [0, 0, 0], `${sid} emissiveColor doit être noir`);
        assert.equal(s.info.hasEmissiveTexture, true, `${sid} doit avoir sa texture RTT`);
        assert.ok(s.info.uvCount > 0, `${sid} doit avoir des UV`);
        assert.ok(s.stats.nonWhiteRatio > 0.35 && (s.stats.maxLuma - s.stats.minLuma) > 15, `${sid} affiche une vraie image non blanche dans la vue finale`);
        renderedScreens[sid] = { material: s.info, pixels: s.stats };
    }
    result.renderedScreens = renderedScreens;
    assert.equal((await inspect()).animatedGroundPaused, true, 'le sol reste en pause tant que le concert est présent');
    assert.deepEqual(result.pageErrors, []); result.ok = true; console.log(JSON.stringify({ ok: true, steps: result.steps }));
} catch (error) {
    result.ok = false; result.error = String(error); result.url = page.url();
    if (observerURL) result.failureState = await inspect().catch(() => undefined);
    await shot('failure').catch(() => {}); console.log(JSON.stringify(result)); process.exitCode = 1;
} finally { await writeFile(new URL('result.json', output), JSON.stringify(result, null, 2)); await browser.close(); }
