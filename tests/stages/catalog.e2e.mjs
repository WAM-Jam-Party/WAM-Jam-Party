import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
// Reuse the adjacent editor's test tooling, just as we reuse its Stage Kit.
const require = createRequire(new URL('../../../hyppolite-publication-aya/package.json', import.meta.url));
const { chromium } = require('playwright');
const base = process.env.WAM_TEST_URL || 'http://127.0.0.1:5173';
const output = new URL('../../test-results/stages/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const result = { pageErrors: [], consoleErrors: [], failedRequests: [], steps: [] };
page.on('pageerror', e => result.pageErrors.push(e.message));
page.on('console', m => { if (m.type() === 'error') result.consoleErrors.push(m.text()); });
page.on('requestfailed', r => result.failedRequests.push({ url: r.url(), reason: r.failure()?.errorText }));
async function frames(count = 5) {
    await page.evaluate(count => new Promise(resolve => {
        let frame = 0; const tick = () => ++frame >= count ? resolve() : requestAnimationFrame(tick);
        requestAnimationFrame(tick);
    }), count);
}
async function shot(name) { await frames(); await page.screenshot({ path: fileURLToPath(new URL(name + '.png', output)) }); }
let observerURL;
async function observe() { return page.evaluate(async url => (await import(url)).snapshot(), observerURL); }
async function waitFor(check, timeout = 60000) {
    const start = Date.now();
    while (Date.now() - start < timeout) { if (await check()) return; await frames(10); }
    throw new Error('Délai dépassé pendant le parcours catalogue');
}
async function clickControl(label) {
    let point;
    await waitFor(async () => {
        point = await page.evaluate(async ({ url, label }) => (await import(url)).controlPoint(label), { url: observerURL, label });
        return !!point;
    }).catch(error => { throw new Error(`Bouton introuvable : ${label}. ${error.message}`); });
    await page.mouse.move(point.x, point.y); await frames(8);
    await page.mouse.down(); await frames(3); await page.mouse.up(); await frames(10);
    console.log(`Choisi : ${label}`);
}
try {
    const manifest = await (await fetch(base + '/.vite/manifest.json')).json();
    observerURL = base + '/' + manifest['tests/stages/browserObserver.ts'].file;
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click({ timeout: 240000 });
    await page.getByRole('button', { name: /Temporary Session/ }).click({ timeout: 60000 });
    await page.waitForURL(/app.*session|session.*app/, { timeout: 60000 });
    await page.locator('#wj-loading-overlay').waitFor({ state: 'hidden', timeout: 300000 });
    await page.locator('#renderCanvas').waitFor({ state: 'visible' });
    await frames(20); result.steps.push('session invitée temporaire');
    await page.keyboard.press('y');
    await clickControl('Décors'); await clickControl('Stages'); await frames(15);
    await shot('01-catalogue'); result.steps.push('Décors / Stages et imagette');
    await clickControl('Scène Aya · compacte');
    await waitFor(async () => (await observe()).stages.length === 1);
    await frames(45);
    await page.keyboard.down('s'); await frames(90); await page.keyboard.up('s'); await frames(10);
    const before = await observe(); assert.equal(before.stages.length, 1);
    result.before = before; result.steps.push('instanciation via catalogue et registre natifs');
    await page.mouse.move(1400, 100); await frames(10);
    await shot('02-stage-dans-wam');
    const point = before.stages[0].screen;
    await page.mouse.move(point.x, point.y); await frames(12);
    await page.mouse.down();
    await waitFor(async () => (await observe()).stages[0]?.held, 10000);
    await page.mouse.move(point.x + 95, point.y + 35, { steps: 15 });
    await page.mouse.wheel(0, -320); await frames(20);
    const held = await observe(); assert.equal(held.stages[0].held, true);
    await page.mouse.up(); await frames(20);
    const after = await observe(); assert.equal(after.stages[0].held, false);
    const distance = Math.hypot(...after.stages[0].position.map((v, i) => v - before.stages[0].position[i]));
    assert.ok(distance > 0.1, 'la scène doit se déplacer réellement, pas seulement le curseur');
    after.stages[0].size.forEach((v, i) => assert.ok(Math.abs(v - before.stages[0].size[i]) < 0.001));
    result.after = after; result.displacementMetres = distance;
    result.steps.push('saisie, déplacement souris/molette et relâchement natifs');
    await page.mouse.move(1400, 100); await frames(10);
    await shot('03-stage-deplacee');
    // Exercise WAM's existing P command for the unrelated native instrument.
    // This keeps the regression about object coexistence, independently of
    // pointer overlap in a second opening of the world-space shop.
    await page.keyboard.down('s'); await frames(70); await page.keyboard.up('s'); await frames(10);
    page.once('dialog', dialog => dialog.accept('notesbox'));
    await page.keyboard.press('p');
    await waitFor(async () => (await observe()).nodes.some(node => node.label === 'NoteBox'));
    const withInstrument = await observe();
    assert.equal(withInstrument.stages.length, 1);
    assert.equal(withInstrument.stages[0].id, after.stages[0].id);
    assert.deepEqual(withInstrument.stages[0].position, after.stages[0].position);
    result.withInstrument = withInstrument;
    result.steps.push('NoteBox natif ajouté via la commande P sans remplacer ni déplacer la stage');
    await page.mouse.move(1400, 100); await shot('04-stage-et-notebox');
    assert.deepEqual(result.pageErrors, []);
    result.ok = true; result.url = page.url();
    console.log(JSON.stringify({ ok: true, steps: result.steps, displacementMetres: distance }));
} catch (error) {
    result.ok = false; result.error = String(error); result.url = page.url();
    await shot('failure').catch(() => {}); console.log(JSON.stringify(result)); process.exitCode = 1;
} finally {
    await writeFile(new URL('result.json', output), JSON.stringify(result, null, 2)); await browser.close();
}
