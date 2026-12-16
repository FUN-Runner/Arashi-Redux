// SPDX-License-Identifier: GPL-2.0-only
// M6A design lab in a real browser (headless): loads, every view, transport (play, pause, step,
// back, tick, restart, markers, timeline), keys, reproducible addresses, intensity, reduced motion,
// reduced flashing, canvas size and high DPI, low effects, and no requests beyond the page.
// Usage: NODE_PATH="$(npm root -g)" node tests/m6a-browser.mjs [chrome|firefox]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const playwright = require('playwright');
const engine = process.argv[2] || 'chrome';
const LAB = 'file://' + fileURLToPath(new URL('../dist/m6a-lab.html', import.meta.url)).split('/').map(encodeURIComponent).join('/');

let passed = 0;
const failures = [];
const check = (ok, what) => { if (ok) passed++; else failures.push(what); };

const browser = engine === 'firefox' ? await playwright.firefox.launch() : await playwright.chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
const page = await context.newPage();
const problems = [], requests = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
page.on('request', (r) => requests.push(r.url()));
const load = async (p, q = '') => { await p.goto(LAB + (q ? '?' + q : '')); await p.waitForFunction(() => window.__m6a && window.__m6a.ready); };
const state = (p = page) => p.evaluate(() => ({ step: window.__m6a.session.step, ticks: window.__m6a.session.ticks, n: document.querySelectorAll('canvas.shot').length, s: window.__m6a.settings }));
const images = (p = page) => p.evaluate(() => window.__m6a.images());
const lit = (p = page) => p.evaluate(() => { const c = document.querySelector('canvas.shot'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) n++; return n; });

// Loads with the defaults: one full-size canvas, something drawn, no problems.
await load(page);
let st = await state();
check(st.n === 1 && st.s.left === 'A' && st.s.seq === 'd129-transition', 'default view: one panel, look A, demo 129');
check(await page.evaluate(() => document.querySelector('canvas.shot').width === 1280 && document.querySelector('canvas.shot').height === 960), 'default canvas 1280 x 960');
check((await lit()) > 2000, 'the field is drawn');

// Views.
for (const [view, n] of [['single', 1], ['pair', 2], ['abc', 3], ['all', 6], ['modes', 2]]) {
  await page.selectOption('#view', view);
  st = await state();
  check(st.n === n, `view ${view}: ${n} panels`);
}
const looks = await page.evaluate(() => [...document.querySelectorAll('canvas.shot')].map((c) => c.dataset.look));
check(looks.join() === 'A,A', 'modes view shows the same look twice');
await page.selectOption('#view', 'all');
check((await page.evaluate(() => [...document.querySelectorAll('canvas.shot')].map((c) => c.dataset.look))).join() === 'classic,redux,A,B,C,CA', 'all six looks, same step');
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.keyboard.press('7');
check((await state()).s.left === 'CA', 'key 7 picks C+A');

// Transport.
await load(page, 'seq=l8-zap');
await page.click('#step'); st = await state();
check(st.step === 1 && st.ticks === 3, 'step: one game step = 3 ticks');
await page.click('#tickb'); st = await state();
check(st.ticks === 4, 'tick: one renderer tick');
await page.click('#back'); st = await state();
check(st.step === 0 && st.ticks === 0, 'back one step');
const marks = await page.$$eval('#marks button', (b) => b.map((x) => x.textContent));
check(marks.some((m) => m.startsWith('superzap')), 'markers include the superzap');
await page.click('#marks button:has-text("superzap")');
const zapAt = (await page.evaluate(() => window.__m6a.markers().find((m) => m.type === 'zap').step));
st = await state();
check(st.step === zapAt - 12, 'a marker seeks to 12 steps before its moment');
await page.click('#play');
await page.waitForTimeout(1000);
await page.click('#play');
st = await state();
check(st.step - (zapAt - 12) >= 12 && st.step - (zapAt - 12) <= 26, `play runs at about 20 steps a second (${st.step - (zapAt - 12)} in 1 s)`);
const paused = st.ticks;
await page.waitForTimeout(300);
check((await state()).ticks === paused, 'pause stops the clock');
await page.click('#restart');
check((await state()).ticks === 0, 'restart');
await page.$eval('#time', (el) => { el.value = '50'; el.dispatchEvent(new Event('input')); });
check((await state()).step === 50, 'timeline seeks');

// Keys.
await page.focus('body');
await page.keyboard.press('ArrowRight');
check((await state()).step === 51, 'key → steps');
await page.keyboard.press('6');
check((await state()).s.left === 'C', 'key 6 picks C');

// Reproducible addresses: the link shows exactly the same picture, also after a reload.
await page.click('#tickb');
const link = await page.$eval('#link', (el) => el.value);
check(/t=51/.test(link) && /k=1/.test(link) && /left=C/.test(link), 'the link records step, tick and look');
const before = await images();
const other = await context.newPage();
await other.goto(LAB + link.slice(link.indexOf('?')));
await other.waitForFunction(() => window.__m6a && window.__m6a.ready);
check(JSON.stringify(await images(other)) === JSON.stringify(before), 'the link reproduces the picture exactly');
await other.reload();
await other.waitForFunction(() => window.__m6a && window.__m6a.ready);
check(JSON.stringify(await images(other)) === JSON.stringify(before), 'and again after a reload');
await other.close();

// Intensity: 0 draws no decorations, so the picture differs from 100 % at an effect peak.
await load(page, `seq=l8-zap&t=${zapAt + 1}&left=C`);
const full = await lit();
await load(page, `seq=l8-zap&t=${zapAt + 1}&left=C&int=0`);
const none = await lit();
check(full > none, `intensity 0 removes effects (${full} vs ${none} lit pixels)`);
await load(page, `seq=l8-zap&t=${zapAt + 1}&left=C&int=150`);
check((await page.evaluate(() => window.__m6a.times()[0].stats.particles)) > 0, 'intensity 150 still capped and drawn');

// Reduced motion and no full-screen flashes; low effects.
await load(page, `seq=l8-zap&t=${zapAt + 2}&left=A&motion=reduce&flash=strict`);
const cfg = await page.evaluate(() => { const fx = window.__m6a.session.panels[0].fx; return { rm: fx.opts.reducedMotion, fm: fx.opts.flashMode, moving: fx.pulses.some((p) => p.v) || fx.fronts.some((f) => f.vd) }; });
check(cfg.rm && cfg.fm === 'strict' && !cfg.moving, 'reduced motion: nothing travels; strict flashing set');
await load(page, 'seq=l40-dense&left=C&low=1');
check(await page.evaluate(() => window.__m6a.session.panels[0].fx.caps.particles === 280), 'low effects halves the caps');

// Size and high DPI.
const hi = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });
const hp = await hi.newPage();
hp.on('pageerror', (e) => problems.push(e.message));
await load(hp, 'size=960&dpr=1');
check(await hp.evaluate(() => document.querySelector('canvas.shot').width === 1920 && document.querySelector('canvas.shot').height === 1440), 'high DPI: 960 view backed by 1920 x 1440');
await load(hp, 'size=640');
check(await hp.evaluate(() => document.querySelector('canvas.shot').width === 640), 'device pixels off: 640 backing');
await hi.close();

// Every sequence loads, plays to its end without problems, in every look.
await load(page, 'view=all&size=640');
const seqs = await page.evaluate(() => Object.keys(window.__m6a.sequences()));
for (const seq of seqs) {
  await load(page, `seq=${seq}&view=all&size=640`);
  const done = await page.evaluate(() => { const s = window.__m6a.session; while (s.tick()); window.__m6a.ticks(0); return s.done; });
  check(done, `${seq}: plays to the end in all six looks`);
}

check(problems.length === 0, 'no page errors: ' + problems.join(' | '));
check(requests.every((u) => u.startsWith('file:') || u.startsWith('data:')), 'no network requests: ' + requests.filter((u) => !u.startsWith('file:') && !u.startsWith('data:')).join(' '));

console.log(`${browser.version()} (${engine}): ${passed} checks passed${failures.length ? `, ${failures.length} FAILED:\n  ` + failures.join('\n  ') : ''}`);
await browser.close();
process.exit(failures.length ? 1 : 0);
