import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const require = createRequire(new URL('../../../hyppolite-publication-aya/package.json', import.meta.url));
const { chromium } = require('playwright');
const base = process.env.WAM_TEST_URL || 'http://127.0.0.1:5181';
const output = new URL('../../test-results/navigation/', import.meta.url); await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const result = { pageErrors: [], steps: [] }; page.on('pageerror', e => result.pageErrors.push(e.message));
let observerURL;
const frames = (n = 8) => page.evaluate(n => new Promise(resolve => { let i = 0;
    function tick() { if (++i >= n) resolve(); else requestAnimationFrame(tick); } requestAnimationFrame(tick);
}), n);
const inspect = (method = 'snapshot', arg) => page.evaluate(async ({ url, method, arg }) => (await import(url))[method](arg), { url: observerURL, method, arg });
async function until(check, timeout = 120000) { const start = Date.now(); while (Date.now() - start < timeout) {
    if (await check()) return; await frames(5); } throw new Error('Délai : ' + check.toString()); }
async function click(point) { assert.ok(point); await page.mouse.move(point.x, point.y); await frames(5);
    await page.mouse.down(); await frames(2); await page.mouse.up(); await frames(8); }
async function shop(label) { let point; await until(async () => !!(point = await inspect('controlPoint', label))); await click(point); }
async function walkTo(x, z) {
    for (let i = 0; i < 140; i++) {
        const s = await inspect(), dx = x - s.camera[0], dz = z - s.camera[2];
        if (Math.hypot(dx, dz) < .13) return s;
        const f = dx * s.forward[0] + dz * s.forward[2], r = dx * s.right[0] + dz * s.right[2];
        const a = Math.abs(f) > Math.abs(r) ? ['w', 's', f] : ['d', 'a', r], key = a[2] > 0 ? a[0] : a[1];
        await page.keyboard.down(key); await frames(Math.max(1, Math.min(12, Math.floor(Math.abs(a[2]) / .1))));
        await page.keyboard.up(key); await frames(2);
    }
    throw new Error('Marche bloquée vers ' + [x, z] + ': ' + JSON.stringify((await inspect()).camera));
}
async function shot(name) { await page.screenshot({ path: fileURLToPath(new URL(name + '.png', output)) }); }
try {
    const manifest = await (await fetch(base + '/.vite/manifest.json')).json();
    observerURL = base + '/' + manifest['tests/stages/browserObserver.ts'].file;
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click({ timeout: 240000 });
    await page.getByRole('button', { name: /Temporary Session/ }).click({ timeout: 90000 });
    await page.waitForURL(/app.*session/); await page.locator('#wj-loading-overlay').waitFor({ state: 'hidden', timeout: 300000 });
    await until(async () => !!(await inspect().catch(() => null)), 300000);
    result.initialEyes = (await inspect()).camera; assert.ok(Math.abs(result.initialEyes[1] - .1) < .02);
    await page.keyboard.press('y'); await shop('Décors'); await shop('Concerts'); await shop('Concert 1 · complet');
    await until(async () => (await inspect()).concerts.length === 1); await frames(15);
    const geometry = await inspect('navigationProbe'); result.geometry = geometry;
    const stairs = geometry.filter(m => m.name.startsWith('stage-step-')).sort((a, b) => a.max[1] - b.max[1]);
    assert.equal(stairs.length, 4);
    const first = stairs[0], last = stairs.at(-1), deck = geometry.find(m => m.name === 'stage-deck');
    const dx = last.center[0] - first.center[0], dz = last.center[2] - first.center[2], length = Math.hypot(dx, dz);
    const forward = [dx / length, dz / length], side = [forward[1], -forward[0]];
    const lane = (step, distance = 0) => [step.center[0] + side[0] * .65 + forward[0] * distance,
        step.center[2] + side[1] * .65 + forward[1] * distance];
    const onStage = (await inspect()).camera[1] > .8;
    if (onStage) await walkTo(...lane(last, .7));
    else {
        await walkTo(...lane(first, -.8));
        for (const step of stairs) await walkTo(...lane(step));
        await walkTo(...lane(last, .7));
    }
    let s = await inspect(); assert.ok(Math.abs(s.camera[1] - deck.max[1] - 1.6) < .03);
    await shot('01-sur-le-plateau');
    const descending = [];
    for (const step of [...stairs].reverse()) {
        s = await walkTo(...lane(step)); descending.push(s.camera);
        assert.ok(Math.abs(s.camera[1] - step.max[1] - 1.6) < .03, 'descente ' + step.name);
    }
    s = await walkTo(...lane(first, -.8)); assert.ok(Math.abs(s.camera[1] - .1) < .03);
    result.descending = descending; await shot('02-au-pied-escalier');
    const ascending = [];
    for (const step of stairs) { s = await walkTo(...lane(step)); ascending.push(s.camera);
        assert.ok(Math.abs(s.camera[1] - step.max[1] - 1.6) < .03, 'montée ' + step.name); }
    s = await walkTo(...lane(last, .7)); assert.ok(Math.abs(s.camera[1] - deck.max[1] - 1.6) < .03);
    result.ascending = ascending;
    result.steps.push('Départ à 1,60 m du sol ; descente et montée des quatre marches avec les touches natives ; yeux à 1,60 m au-dessus du plateau.');
    assert.equal((await inspect()).menuOpen, false, 'la marche A ne doit pas ouvrir le menu des outils');
    const standing = geometry.find(m => m.name.includes('guitarist'));
    assert.ok(standing && standing.max[1] - standing.min[1] > 1.7 && standing.max[1] - standing.min[1] < 1.9);
    const before = (await inspect()).forward;
    await page.mouse.move(720, 450); await page.keyboard.down('Shift'); await frames(3);
    await page.mouse.move(950, 450, { steps: 10 }); await page.keyboard.up('Shift'); await frames();
    const after = await inspect(); assert.ok(Math.abs(after.forward[0] - before[0]) + Math.abs(after.forward[2] - before[2]) > .1);
    assert.ok(Math.abs(after.camera[1] - deck.max[1] - 1.6) < .03);
    await shot('03-hauteur-humaine');
    result.steps.push('Rotation du regard sans changer la hauteur ; musiciens à environ 1,82 m en unités monde.');
    await walkTo(...lane(first, -.8));
    // Choose the existing native tool via the simulated controller's A button (E).
    await page.keyboard.press('e'); await frames(10);
    let point;
    for (let i = 0; i < 12; i++) {
        point = await inspect('currentControlPoint', 'Teleport'); if (point) break;
        const center = await inspect('currentMenuCenter'); await page.mouse.move(center.x, center.y);
        await page.keyboard.down('ArrowDown'); await frames(12); await page.keyboard.up('ArrowDown'); await frames(6);
    }
    await click(point); await until(async () => !(await inspect()).menuOpen);
    let view = await inspect();
    let turn = Math.atan2(forward[0], forward[1]) - Math.atan2(view.forward[0], view.forward[2]);
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    await page.mouse.move(720, 450); await page.keyboard.down('Shift'); await frames(3);
    await page.mouse.move(720 + turn / .002, 650, { steps: 12 }); await page.keyboard.up('Shift'); await frames(8);
    let landing;
    for (const y of [300, 400, 500, 600, 700, 800]) {
        for (const x of [720, 650, 790]) {
            await page.mouse.move(x, y); await frames(4);
            const ring = await inspect('teleportProbe');
            if (ring?.enabled && ring.position[1] > -.9) { landing = ring; break; }
        }
        if (landing) break;
    }
    assert.ok(landing, 'arc natif sur une marche haute ou le plateau');
    await page.mouse.down(); await frames(2); await page.mouse.up(); await frames(6);
    view = await inspect();
    assert.ok(Math.abs(view.camera[1] - (landing.position[1] - .03 + 1.6)) < .03);
    assert.ok(Math.hypot(view.camera[0] - landing.position[0], view.camera[2] - landing.position[2]) < .03);
    result.teleport = { landing: landing.position, eyes: view.camera };
    result.steps.push('Outil Teleport choisi dans le menu natif, arc posé en hauteur et clic réel : pieds sur la marche, hauteur des yeux conservée.');
    await shot('04-teleportation-en-hauteur');
    assert.deepEqual(result.pageErrors, []); result.ok = true;
} catch (error) { result.ok = false; result.error = String(error); result.state = await inspect().catch(() => null);
    await shot('failure').catch(() => {}); process.exitCode = 1;
} finally { await writeFile(new URL('result.json', output), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result)); await browser.close(); }
