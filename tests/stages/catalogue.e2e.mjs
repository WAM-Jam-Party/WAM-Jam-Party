import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const require = createRequire(new URL('../../../hyppolite-publication-aya/package.json', import.meta.url));
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:5173', output = new URL('../../test-results/catalogue/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'] });
let context, page, observerURL;
const result = { steps: [], pageErrors: [] };
const frames = async (count = 8) => page.evaluate(count => new Promise(resolve => {
    let n = 0; const tick = () => ++n >= count ? resolve() : requestAnimationFrame(tick); requestAnimationFrame(tick);
}), count);
const inspect = (method = 'snapshot', arg) => page.evaluate(async ({ url, method, arg }) => (await import(url))[method](arg), { url: observerURL, method, arg });
async function waitFor(check, timeout = 90000) { const start = Date.now();
    while (Date.now() - start < timeout) { if (await check()) return; await frames(10); }
    throw new Error('Délai dépassé : ' + check.toString().slice(0, 180));
}
async function click(point) {
    assert.ok(point && point.x > 0 && point.x < 1440 && point.y > 0 && point.y < 900, 'bouton visible');
    await page.mouse.move(point.x, point.y); await frames(10); await page.mouse.down(); await frames(3); await page.mouse.up(); await frames(12);
}
async function shop(label) { let point; await waitFor(async () => !!(point = await inspect('controlPoint', label)));
    await click(point); console.log('Catalogue : ' + label); }
async function openShop(category) {
    await waitFor(async () => !(await inspect()).menuOpen); await page.keyboard.press('y');
    await shop('Décors'); await shop(category);
}
async function hand(label) {
    let point = await inspect('handControlPoint', label);
    for (let n = 0; !point && n < 15; n++) {
        const center = await inspect('handMenuCenter'); await page.mouse.move(center.x, center.y); await frames();
        await page.keyboard.down('ArrowDown'); await frames(15); await page.keyboard.up('ArrowDown'); await frames();
        point = await inspect('handControlPoint', label);
    }
    await click(point);
}
async function shot(name) { await page.mouse.move(1400, 100); await frames();
    await page.screenshot({ path: fileURLToPath(new URL(name + '.png', output)) }); }
async function start() {
    await context?.close(); context = await browser.newContext({ viewport: { width: 1440, height: 900 } }); page = await context.newPage();
    page.on('pageerror', error => result.pageErrors.push(error.message));
    const manifest = await (await fetch(base + '/.vite/manifest.json')).json(); observerURL = base + '/' + manifest['tests/stages/browserObserver.ts'].file;
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click({ timeout: 240000 });
    await page.getByRole('button', { name: /Temporary Session/ }).click({ timeout: 60000 });
    await page.waitForURL(/app.*session/); await page.locator('#renderCanvas').waitFor({ state: 'visible', timeout: 300000 });
    await page.locator('#wj-loading-overlay').waitFor({ state: 'hidden', timeout: 300000 });
    await waitFor(async () => !!(await inspect().catch(() => null)), 300000); await frames(20);
}
async function walkTo(target) {
    for (let n = 0; n < 25; n++) {
        const s = await inspect(), dx = target[0] - s.camera[0], dz = target[2] - s.camera[2];
        if (Math.hypot(dx, dz) < .25) return;
        const f = dx * s.forward[0] + dz * s.forward[2], r = dx * s.right[0] + dz * s.right[2];
        const pair = Math.abs(f) > Math.abs(r) ? ['w', 's', f] : ['d', 'a', r], key = pair[2] > 0 ? pair[0] : pair[1];
        await page.keyboard.down(key); await frames(Math.max(1, Math.min(60, Math.round(Math.abs(pair[2]) / .1)))); await page.keyboard.up(key); await frames(3);
    }
    throw new Error('Marche native : cible non atteinte');
}
async function face(direction) {
    for (let n = 0; n < 8; n++) {
        const s = await inspect(); let d = Math.atan2(direction[0], direction[2]) - Math.atan2(s.forward[0], s.forward[2]);
        d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < .035) return;
        await page.mouse.move(720, 450); await page.keyboard.down('Shift'); await frames(4);
        await page.mouse.move(720 + Math.max(-600, Math.min(600, d / .002)), 450, { steps: 10 }); await page.keyboard.up('Shift'); await frames();
    }
    throw new Error('Orientation native : cible non atteinte');
}
async function frontShot(name, id) { const c = (await inspect()).concerts.find(c => !id || c.id === id);
    await walkTo([c.position[0], 1.6, c.position[2] - 25]); await face([0, 0, 1]); await shot(name); }
try {
    await start(); await openShop('Stages'); await shot('01-six-plateaux'); await shop('Orbit · scène circulaire');
    await waitFor(async () => (await inspect()).stages.length === 1); let s = await inspect();
    assert.equal(s.stages[0].kind, 'aya-stage-orbit'); assert.ok(Math.abs(s.stages[0].rotation[0]) < .001 && Math.abs(s.stages[0].rotation[2]) < .001);
    await page.keyboard.down('s'); await frames(230); await page.keyboard.up('s'); await shot('02-plateau-circulaire');
    result.steps.push('plateau circulaire sélectionné dans les six stages, horizontal et visible');
    await start(); await openShop('Concerts'); await shot('03-quatre-assemblages'); await shop('Concert 1 · complet');
    await waitFor(async () => (await inspect()).concerts.length === 1);
    const original = (await inspect()).concerts[0];
    page.once('dialog', dialog => dialog.accept('notesbox')); await page.keyboard.press('p');
    await waitFor(async () => (await inspect()).nodes.some(node => node.label === 'NoteBox'));
    const instrument = (await inspect()).nodes.find(node => node.label === 'NoteBox').id;
    await walkTo([30, 1.6, 0]); await face([0, 0, 1]);
    await openShop('Concerts'); await shop('Orbit · assemblage sunset');
    await waitFor(async () => (await inspect()).concerts.length === 2);
    const orbit = (await inspect()).concerts.find(c => c.asset.stage.content.preset === 'arena'); assert.ok(orbit);
    assert.deepEqual((await inspect()).concerts.find(c => c.id === original.id).position, original.position);
    await frontShot('04-orbit-sunset', orbit.id);
    await walkTo([-30, 1.6, 0]); await face([0, 0, 1]); await openShop('Concerts'); await shop('Prisme · nuit néon');
    await waitFor(async () => (await inspect()).concerts.length === 3);
    const prism = (await inspect()).concerts.find(c => c.asset.stage.content.preset === 'diamond'); assert.ok(prism);
    assert.ok((await inspect()).nodes.some(node => node.id === instrument)); await frontShot('05-prisme-neon', prism.id);
    result.steps.push('Concert 1 conservé à sa place, Orbit et Prisme ajoutés côte à côte, NoteBox conservée');
    await openShop('Écrans'); await shot('06-ecrans-ajoutables'); await shop('Écran');
    await waitFor(async () => (await inspect()).accessories.length === 1);
    const before = (await inspect()).accessories[0];
    await page.keyboard.down('s'); await frames(80); await page.keyboard.up('s');
    const point = (await inspect()).accessories[0].screen; await page.mouse.move(point.x, point.y); await frames(); await page.mouse.down();
    await waitFor(async () => (await inspect()).accessories[0].held, 10000);
    await page.mouse.move(point.x + 330, point.y, { steps: 15 }); await page.mouse.wheel(0, -250); await frames(15); await page.mouse.up(); await frames(15);
    const moved = (await inspect()).accessories[0];
    assert.ok(Math.hypot(...moved.position.map((v, i) => v - before.position[i])) > .1);
    const video = await inspect('videoProbe', 'catalog-screen'); assert.ok(video?.colour > 0);
    assert.equal((await inspect()).concerts.find(c => c.id === prism.id).feeds, 1);
    await openShop('Écrans'); await shop('Écran cylindrique'); await waitFor(async () => (await inspect()).accessories.length === 2);
    await openShop('Ambiance'); await shot('07-ambiance'); await shop('Végétation'); await waitFor(async () => (await inspect()).accessories.length === 3);
    result.steps.push('écran, écran cylindrique et végétation ajoutés ; écran déplacé avec les outils natifs et branché sans flux supplémentaire');
    const pose = await inspect('consolePose', { concertId: prism.id }); await walkTo(pose.position.map((v, i) => v + pose.front[i] * 5)); await face(pose.front.map(v => -v));
    await click(await inspect('consolePoint', { concertId: prism.id, id: 'concert-camera-C2' }));
    await click(await inspect('consolePoint', { concertId: prism.id, id: 'concert-screen-1' })); await frames(15);
    assert.equal((await inspect('videoProbe', 'catalog-screen')).camera, 'capture-camera-2');
    assert.equal((await inspect('videoProbe', 'catalog-cylinder_screen')).camera, 'capture-camera-2');
    assert.ok((await inspect('videoProbe', 'catalog-screen')).cameraPosition[0] < -20, 'la source vient du Prisme voisin, pas d’une autre régie');
    const saving = page.waitForEvent('download', { timeout: 60000 }); await hand('💾 Sauver concert');
    const path = fileURLToPath(new URL('prisme-personnalise.wam-concert.json', output)); await (await saving).saveAs(path);
    const file = JSON.parse(await readFile(path, 'utf8')); assert.equal(file.graph.nodes.length, 6);
    const old = (await inspect()).concerts[0].id;
    const choosing = page.waitForEvent('filechooser', { timeout: 60000 }); await hand('📂 Charger concert'); await (await choosing).setFiles(path);
    await waitFor(async () => { const c = (await inspect()).concerts; return c.length === 3 && c.every(c => c.id !== old); });
    s = await inspect(); assert.equal(s.accessories.length, 3); assert.ok(s.nodes.some(node => node.id === instrument)); assert.equal(s.animatedGroundPaused, true);
    for (const extra of s.accessories) {
        const saved = file.graph.nodes.find(node => node.kind === extra.kind); assert.ok(saved);
        extra.position.forEach((v, i) => assert.ok(Math.abs(v - saved.position[i]) < .001));
    }
    assert.equal((await inspect('videoProbe', 'catalog-screen')).camera, 'capture-camera-2');
    assert.equal(s.concerts.length, 3);
    for (const concert of s.concerts) {
        const saved = file.graph.nodes.find(node => node.kind === s.nodes.find(node => node.id === concert.id)?.kind);
        if (saved) concert.position.forEach((v, i) => assert.ok(Math.abs(v - saved.position[i]) < .001));
    }
    result.steps.push('sauvegarde et recharge des trois assemblages ET de leurs trois ajouts, poses et vidéo conservées, instrument intact');
    await walkTo([0, 1.6, -45]); await face([0, 0, 1]); await shot('08-assemblages-ensemble');
    await start(); await openShop('Concerts'); await shop('Horizon · grand concert');
    await waitFor(async () => (await inspect()).concerts.length === 1);
    assert.equal((await inspect()).concerts[0].asset.stage.content.preset, 'runway'); await frontShot('09-horizon');
    result.steps.push('Horizon également disponible dans le catalogue, sans modifier les autres modèles');
    assert.deepEqual(result.pageErrors, []); result.ok = true; console.log(JSON.stringify(result));
} catch (error) { result.ok = false; result.error = String(error); result.state = await inspect().catch(() => null);
    await shot('failure').catch(() => {}); process.exitCode = 1; console.log(JSON.stringify(result));
} finally { await writeFile(new URL('result.json', output), JSON.stringify(result, null, 2)); await browser.close(); }
