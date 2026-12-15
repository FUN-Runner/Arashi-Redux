// Real-browser check of the standalone build (dist/index.html). Not part of `node --test`:
// it needs a Playwright install, which is not a project dependency.
// Usage: NODE_PATH="$(npm root -g)" node tests/browser-smoke.mjs [chrome|chromium|firefox] [screenshot-dir]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { console.error('Playwright not found. Install it globally and run with NODE_PATH="$(npm root -g)".'); process.exit(2); }
const engine = process.argv[2] || 'chrome', shots = process.argv[3] || '';
if (shots) mkdirSync(shots, { recursive: true });
const url = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url)).split('/').map(encodeURIComponent).join('/') + '?seed=12345';
const browser = engine === 'chrome' ? await playwright.chromium.launch({ channel: 'chrome' })
  : engine === 'chromium' ? await playwright.chromium.launch({ args: ['--disable-gpu'] }) : await playwright[engine].launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 860 } });
const problems = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('willReadFrequently')) problems.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const state = () => page.evaluate(() => {
  const a = window.__arashi, g = a.game;
  return { mode: a.mode, overlay: !document.getElementById('overlay').hidden, heading: document.getElementById('panel-heading').textContent,
    button: document.getElementById('primary').textContent, note: document.getElementById('note').textContent,
    locked: document.pointerLockElement === document.getElementById('screen'),
    ...(g ? { phase: g.phase, frame: g.frameCounter, rawpos: g.hero.rawpos, lane: g.hero.lane, shots: g.shots.length, score: g.hero.score, lives: g.hero.lives, level: g.level.lvNumber, zaps: g.level.plSuperZaps, heroState: g.hero.state, flCount: g.level.flCount } : {}) };
});
const lit = () => page.evaluate(() => { const c = document.getElementById('screen'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) n++; return n; });
const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${engine}-${name}.png` }); };
const waitFor = async (fn, what, ms = 15000) => { const t = Date.now(); for (;;) { const s = await state(); if (fn(s)) return s; if (Date.now() - t > ms) assert.fail('timed out waiting for ' + what + ': ' + JSON.stringify(s)); await page.waitForTimeout(40); } };

await page.goto(url);
let s = await state();
ok(s.mode === 'title' && s.overlay && s.button === 'Start', 'title panel shown');
ok(await page.locator('details pre').first().evaluate((e) => e.textContent.includes('Juri Munkki')), 'MIT notice present in the page');
await shot('1-title');

// Start: the field rides in, then play begins.
await page.click('#primary');
s = await waitFor((x) => x.mode === 'running' && x.phase === 'intro' && x.frame > 8, 'intro');
ok(!s.overlay, 'panel hidden while running');
await shot('2-intro');
s = await waitFor((x) => x.phase === 'play', 'play');
ok(s.lives === 2 && s.level === 1 && s.note.includes('Flippers only, as in the original'), 'level 1 in play with two spare ships');
ok(await lit() > 3000, 'field is drawn');
const capture = s.locked;

// Step rate: about 20 per second of wall time.
const f0 = (await state()).frame, t0 = Date.now();
await page.waitForTimeout(2000);
const rate = ((await state()).frame - f0) / ((Date.now() - t0) / 1000);
ok(rate > 18.5 && rate < 21.5, 'step rate ' + rate.toFixed(2) + ' per second');

// Keyboard movement and fire.
const r0 = (await state()).rawpos;
await page.keyboard.down('KeyD'); await page.waitForTimeout(500); await page.keyboard.up('KeyD');
s = await state();
ok(s.rawpos !== r0, 'D moves the ship');
await page.keyboard.down('Space'); await page.waitForTimeout(450);
s = await state();
ok(s.shots >= 3, 'Space fires repeatedly (' + s.shots + ' shots in flight)');
await shot('3-play');
await page.keyboard.up('Space');

// Mouse: drag when the pointer is not captured; wheel; left button fires.
const box = await page.locator('#screen').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
if (!capture) {
  await page.waitForTimeout(600);
  const before = (await state()).rawpos;
  await page.mouse.move(cx, cy); await page.mouse.move(cx + 80, cy, { steps: 4 }); await page.waitForTimeout(300);
  ok((await state()).rawpos === before, 'mouse without capture or drag does not move the ship');
  await page.mouse.down(); await page.mouse.move(cx + 144, cy, { steps: 4 }); await page.waitForTimeout(500);
  s = await state();
  ok(s.rawpos !== before, 'dragging moves the ship');
  ok(s.shots > 0, 'left button fires');
  await page.mouse.up();
} else {
  const before = (await state()).rawpos;
  await page.mouse.move(cx + 64, cy, { steps: 4 }); await page.waitForTimeout(400);
  ok((await state()).rawpos !== before, 'captured mouse moves the ship');
}
await page.mouse.move(cx, cy);
const w0 = (await state()).rawpos;
await page.mouse.wheel(0, 100); await page.waitForTimeout(250);
ok((await state()).rawpos !== w0, 'wheel moves the ship');

// Pause on P, with held input cleared; nothing advances while paused; manual resume.
await page.keyboard.down('KeyA'); await page.waitForTimeout(150);
await page.keyboard.press('KeyP');
s = await state();
ok(s.mode === 'paused' && s.overlay && s.button === 'Resume', 'P pauses');
const frozen = s.frame;
await page.waitForTimeout(600);
ok((await state()).frame === frozen, 'no steps while paused');
await shot('4-paused');
await page.keyboard.up('KeyA');
await page.keyboard.down('KeyD');                              // held across the resume
await page.click('#primary');
s = await waitFor((x) => x.mode === 'running', 'resume');
const afterResume = s.rawpos;
await page.waitForTimeout(400);
s = await state();
ok(s.frame > frozen && s.frame - frozen < 14, 'resumes without replaying the paused time (' + (s.frame - frozen) + ' steps)');
ok(s.rawpos === afterResume, 'a key held through the pause is not applied until pressed again');
await page.keyboard.up('KeyD');

// Losing focus pauses and stays paused when focus returns.
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
s = await state();
ok(s.mode === 'paused' && /lost focus/.test(await page.textContent('#panel-text')), 'window blur pauses');
await page.evaluate(() => window.dispatchEvent(new Event('focus')));
await page.waitForTimeout(300);
ok((await state()).mode === 'paused', 'stays paused after focus returns');
await page.click('#primary');
await waitFor((x) => x.mode === 'running', 'resume after blur');
await page.keyboard.press('Escape');
s = await waitFor((x) => x.mode === 'paused', 'Escape pause');
ok(true, 'Escape pauses');
await page.click('#primary');
await waitFor((x) => x.mode === 'running', 'resume after Escape');

// Superzapper on the right button (context menu suppressed) or E.
s = await waitFor((x) => x.phase === 'play' && x.heroState === 0, 'ship in play', 20000);
if (s.zaps === 1) {
  await page.mouse.click(cx, cy, { button: 'right' });
  s = await waitFor((x) => x.zaps === 0, 'right-button zap', 3000);
  ok(true, 'right button uses the superzapper');
}

// Options take effect in the running game.
await page.keyboard.press('KeyP');
await page.selectOption('#mouse-mode', 'rim'); await page.selectOption('#sensitivity', '7');
ok(await page.evaluate(() => { const o = window.__arashi.game.options; return o.absMove === false && o.sensitivity === 7; }), 'mouse mode and sensitivity reach the game');
await page.selectOption('#mouse-mode', 'horizontal'); await page.selectOption('#sensitivity', '4');
await page.click('#primary');
await waitFor((x) => x.mode === 'running', 'resume after options');

// Clear a level with the built-in controls: follow the nearest Flipper and hold fire.
await page.keyboard.down('Space');
const pilot = setInterval(() => {
  page.evaluate(() => {
    const g = window.__arashi.game; if (g.phase !== 'play') return 0;
    let best = null; for (const f of g.flippers) if (f.state === 2 && (!best || f.levelF < best.levelF)) best = f;
    if (!best) return 0;
    const n = g.grid.numsegs; let d = best.lane - g.hero.lane; if (d > n / 2) d -= n; if (d < -n / 2) d += n;
    return Math.sign(d);
  }).then(async (dir) => {
    if (dir > 0) { await page.keyboard.up('KeyA'); await page.keyboard.down('KeyD'); }
    else if (dir < 0) { await page.keyboard.up('KeyD'); await page.keyboard.down('KeyA'); }
    else { await page.keyboard.up('KeyA'); await page.keyboard.up('KeyD'); }
  }).catch(() => {});
}, 60);
s = await waitFor((x) => x.phase === 'fly' || x.mode === 'over', 'level cleared', 90000);
clearInterval(pilot);
await page.waitForTimeout(150);
await page.keyboard.up('KeyA'); await page.keyboard.up('KeyD'); await page.keyboard.up('Space');
ok(s.phase === 'fly' && s.score >= 600, 'level 1 cleared by play (score ' + s.score + ')');
await page.waitForTimeout(1400);
await shot('5-flythrough');
s = await waitFor((x) => x.level === 2 && x.phase === 'play', 'level 2', 20000);
ok(s.score >= 700 && /Level 2/.test(s.note), 'level 2 reached with the level bonus');
await shot('6-level2');

// Game over and a new game.
await page.evaluate(() => { const g = window.__arashi.game; g.hero.lives = 0; g.hero.lanestat[g.hero.lane] = 1; });
s = await waitFor((x) => x.mode === 'over', 'game over', 20000);
ok(s.overlay && s.heading === 'Game over' && s.button === 'Play again', 'game over panel');
await shot('7-gameover');
await page.click('#primary');
s = await waitFor((x) => x.mode === 'running' && x.phase === 'intro', 'new game');
ok(s.score === 0 && s.lives === 3 && s.level === 1, 'Play again starts a fresh game');
await waitFor((x) => x.frame > 3, 'first steps of the new game');
ok(await page.evaluate(() => window.__arashi.replay.steps.length > 0 && window.__arashi.replay.seed === 12345), 'input log is being recorded');

const version = browser.version();
await browser.close();
console.log(`${engine} ${version}: ${checks} checks passed; pointer capture ${capture ? 'granted' : 'not granted in this automation run (drag mode exercised)'}; console problems: ${problems.length ? problems.join(' | ') : 'none'}`);
if (problems.length) process.exit(1);
