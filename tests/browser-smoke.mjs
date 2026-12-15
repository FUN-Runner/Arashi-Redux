// Real-browser check of the standalone build (dist/index.html). Not part of `node --test`:
// it needs a Playwright install, which is not a project dependency.
// Usage: NODE_PATH="$(npm root -g)" node tests/browser-smoke.mjs [chrome|chromium|firefox] [screenshot-dir]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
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
const requests = [];
page.on('request', (r) => requests.push(r.url()));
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
ok(s.mode === 'panel' && s.overlay && s.button === 'Start', 'options panel shown (review start)');
ok(await page.locator('details pre').first().evaluate((e) => e.textContent.includes('Juri Munkki')), 'MIT notice present in the page');
await shot('1-title');

// Start: the field rides in, then play begins.
await page.click('#primary');
s = await waitFor((x) => x.mode === 'running' && x.phase === 'intro' && x.frame > 8, 'intro');
ok(!s.overlay, 'panel hidden while running');
await shot('2-intro');
s = await waitFor((x) => x.phase === 'play', 'play');
ok(s.lives === 2 && s.level === 1 && /level 1\b/.test(s.note), 'level 1 in play with two spare ships');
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
await page.selectOption('#mouse-mode', 'directional'); await page.selectOption('#sensitivity', '7');
ok(await page.evaluate(() => { const o = window.__arashi.game.options; return o.absMove === false && o.sensitivity === 7; }), 'mouse mode and sensitivity reach the game');
await page.selectOption('#mouse-mode', 'left-clockwise'); await page.locator('#reverse-keys').check();
ok(await page.evaluate(() => { const a = window.__arashi; return a.game.options.absMove === true && a.game.options.rotationType === 1 && a.input.reverseKeys === true; }), 'rotary direction and reversed keys reach the game');
ok(await page.evaluate(() => JSON.parse(localStorage.getItem('arashi-redux.settings.v5')).mouseMode === 'left-clockwise'), 'control choices are remembered');
await page.click('#primary');
await waitFor((x) => x.mode === 'running' && x.phase === 'play' && x.heroState === 0, 'resume with reversed keys', 20000);
const beforeReverse = (await state()).rawpos;
await page.keyboard.down('KeyD'); await page.waitForTimeout(260); await page.keyboard.up('KeyD');
const afterReverse = (await state()).rawpos;
ok(afterReverse !== beforeReverse && ((beforeReverse - afterReverse + 128) % 128) < 64, 'with Reverse ticked, D turns counter-clockwise (' + beforeReverse + ' to ' + afterReverse + ')');
await page.keyboard.press('KeyP');
await page.selectOption('#mouse-mode', 'right-clockwise'); await page.locator('#reverse-keys').uncheck(); await page.selectOption('#sensitivity', '4');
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
ok(s.score >= 700 && /level 2\b/.test(s.note), 'level 2 reached with the level bonus');
await shot('6-level2');

// Game over and a new game.
await page.evaluate(() => { const g = window.__arashi.game; g.hero.lives = 0; g.hero.lanestat[g.hero.lane] = 1; });
s = await waitFor((x) => x.mode === 'panel' && x.overlay, 'review game over', 20000);
ok(s.overlay && s.heading === 'Review game over' && s.button === 'Play again', 'review game over panel: not recorded');
await shot('7-gameover');
await page.click('#primary');
s = await waitFor((x) => x.mode === 'running' && x.phase === 'intro', 'new game');
ok(s.score === 0 && s.lives === 3 && s.level === 1, 'Play again starts a fresh game');
await waitFor((x) => x.frame > 3, 'first steps of the new game');
ok(await page.evaluate(() => window.__arashi.replay.steps.length > 0 && window.__arashi.replay.seed === 12345), 'input log is being recorded');

// Levels with Tankers, Spikers and spikes: start on level 5 and let a pilot inside the page fly
// it through the real input layer, loop and renderer.
await page.goto(url + '&level=5');
await page.click('#primary');
s = await waitFor((x) => x.phase === 'play' && x.level === 5, 'level 5 in play', 20000);
ok(/level 5\b/.test(s.note), 'level 5 note');
ok(await page.evaluate(() => { const g = window.__arashi.game; return g.spikers.slice(0, g.grid.numsegs).every((sp) => sp.top === 104) && g.level.tk[0].count === 2 && g.level.spProb === 62; }), 'spikes laid at depth 104, two Tankers owed, Spikers enabled');
await page.evaluate(() => {
  const a = window.__arashi, seen = window.__seen = { tankers: 0, spikers: 0, plasma: 0, message: 0, phases: [] };
  a.game.hero.lives = 5;
  a.input.mouseDown(0);                                       // hold fire
  window.__pilot = setInterval(() => {
    const g = a.game, n = g.grid.numsegs, H = g.hero;
    if (a.mode !== 'running') return;
    if (seen.phases[seen.phases.length - 1] !== g.phase + g.level.lvNumber) seen.phases.push(g.phase + g.level.lvNumber);
    seen.tankers = Math.max(seen.tankers, g.activeTankers);
    seen.spikers = Math.max(seen.spikers, g.spikers.slice(0, n).filter((sp) => sp.direction).length);
    seen.plasma = Math.max(seen.plasma, g.spikers.slice(0, n).filter((sp) => (sp.plasmaF >> 16) <= 120).length);
    if (g.phase === 'spikemsg' && g.message) seen.message++;
    let target = null, best = Infinity;
    if (g.phase === 'play') {
      for (const f of g.flippers) if (f.state === 2 && f.levelF < best) { best = f.levelF; target = f.lane; }
      for (const t of g.tankers) if (t.state === 2 && t.levelF < best) { best = t.levelF; target = t.lane; }
    } else if (g.phase === 'fly' || g.phase === 'spikemsg') {
      best = -1;
      for (let i = 0; i < n; i++) if (g.spikers[i].top > best) { best = g.spikers[i].top; target = i; }
    }
    a.input.keyUp('KeyA'); a.input.keyUp('KeyD');
    if (target !== null) { let d = target - H.lane; if (d > n / 2) d -= n; if (d < -n / 2) d += n; if (d > 0) a.input.keyDown('KeyD'); else if (d < 0) a.input.keyDown('KeyA'); }
  }, 25);
});
await page.waitForFunction(() => window.__seen.tankers > 0 || window.__arashi.game.level.lvNumber > 5, null, { timeout: 60000 });
await shot('8-level5-tanker');
await page.waitForFunction(() => window.__seen.spikers > 0 || window.__arashi.game.level.lvNumber > 5, null, { timeout: 60000 });
await shot('9-level5-spiker');
s = await waitFor((x) => x.phase === 'spikemsg' || x.mode === 'over', 'spike warning', 120000);
ok(s.phase === 'spikemsg', 'the "Avoid Spikes" warning comes before the ride on level 5');
await page.waitForTimeout(700);
await shot('10-avoid-spikes');
s = await waitFor((x) => (x.level === 6 && x.phase === 'play') || x.mode === 'over', 'level 6', 60000);
const seen = await page.evaluate(() => { clearInterval(window.__pilot); window.__arashi.input.clear(); return window.__seen; });
ok(s.level === 6 && s.mode === 'running', 'level 5 cleared and ridden through to level 6');
ok(seen.tankers > 0, 'a Tanker was on the field');
ok(seen.spikers > 0 && seen.plasma > 0, 'Spikers and plasma were on the field');
ok(seen.message > 0 && seen.phases.includes('fly5'), 'warning shown, then the ride');
ok(await page.evaluate(() => window.__arashi.game.spikers.slice(0, 15).every((sp) => sp.top === 96)), 'level 6 lays its own spikes at depth 96');
await shot('11-level6');

// Later levels: Fuseballs on level 11, Pulsars on 17, Fuseball Tankers on 33. A pilot inside the
// page flies each for a while through the real input layer, loop and renderer.
for (const [lv, check] of [[11, 'fuseballs'], [17, 'pulsars'], [33, 'fuseTankers']]) {
  await page.goto(url + '&level=' + lv);
  await page.click('#primary');
  s = await waitFor((x) => x.phase === 'play' && x.level === lv, 'level ' + lv + ' in play', 30000);
  ok(new RegExp('level ' + lv + '\\b').test(s.note), 'level ' + lv + ' note');
  await page.evaluate(() => {
    const a = window.__arashi, seen = window.__seen = { fuseballs: 0, pulsars: 0, blanked: 0, fuseKills: 0, pulsKills: 0, fuseTankers: 0, numbers: 0 };
    a.game.hero.lives = 5;
    a.input.mouseDown(0);
    window.__pilot = setInterval(() => {
      const g = a.game, n = g.grid.numsegs, H = g.hero;
      if (a.mode !== 'running' || g.phase !== 'play') return;
      seen.fuseballs = Math.max(seen.fuseballs, g.numBalls);
      seen.pulsars = Math.max(seen.pulsars, g.activePulsars);
      seen.blanked = Math.max(seen.blanked, H.lanemissing.filter(Boolean).length);
      seen.fuseTankers = Math.max(seen.fuseTankers, g.tankers.filter((t) => t.state === 2 && t.tanktype === 1).length);
      seen.numbers = Math.max(seen.numbers, g.staticScene().numbers.length);
      seen.score = g.hero.score;
      let target = null, best = Infinity;
      for (const f of g.flippers) if (f.state === 2 && f.levelF < best) { best = f.levelF; target = f.lane; }
      for (const t of g.tankers) if (t.state === 2 && t.levelF < best) { best = t.levelF; target = t.lane; }
      for (const p of g.pulsars) if (p.state === 2 && p.levelF < best) { best = p.levelF; target = p.lane; }
      for (const b of g.fuseballs) if (b.activeflag && b.mode > 0 && (b.level << 12) < best && b.sublane > 64 && b.sublane < 192) { best = b.level << 12; target = b.lane; }
      a.input.keyUp('KeyA'); a.input.keyUp('KeyD');
      if (target !== null) { let d = target - H.lane; if (g.grid.wraps) { if (d > n / 2) d -= n; if (d < -n / 2) d += n; } if (d > 0) a.input.keyDown('KeyD'); else if (d < 0) a.input.keyDown('KeyA'); }
      if (g.hero.lives < 2) g.hero.lives = 2;
    }, 25);
  });
  await page.waitForFunction((c) => window.__seen[c] > 0, check, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await shot(`${12 + [11, 17, 33].indexOf(lv)}-level${lv}`);
  const seen = await page.evaluate(() => { clearInterval(window.__pilot); window.__arashi.input.clear(); return window.__seen; });
  if (lv === 11) ok(seen.fuseballs > 0, 'Fuseballs appear on level 11');
  if (lv === 17) {
    ok(seen.pulsars > 0, 'Pulsars appear on level 17');
    await page.waitForTimeout(10);
  }
  if (lv === 33) ok(seen.fuseTankers > 0, 'a Fuseball Tanker appears on level 33');
  await page.keyboard.press('KeyP');
}

// ---- The full Classic flow (no review start): title, level select, game, saved game, game over,
// name entry, stored tables, a reload, corrupt storage, Practice. ----
const plain = url.split('?')[0];
const shell = () => page.evaluate(() => { const a = window.__arashi, s = a.screen; return { kind: a.mode, stage: s && s.mainStage, select: s && s.current ? s.current.levelnumber : null, level: a.game ? a.game.level.lvNumber : null, phase: a.game ? a.game.phase : null, go: s && s.stage, score: a.game ? a.game.hero.score : null }; });
const waitShell = async (fn, what, ms = 30000) => { const t = Date.now(); for (;;) { const v = await shell(); if (fn(v)) return v; if (Date.now() - t > ms) assert.fail('timed out waiting for ' + what + ': ' + JSON.stringify(v)); await page.waitForTimeout(40); } };
await page.goto(plain);
await page.evaluate(() => localStorage.clear());
await page.goto(plain);
await page.click('#primary');
let v = await waitShell((x) => x.kind === 'TitleSequence', 'title loop');
await waitShell((x) => x.stage === 3, 'logo sweep done', 30000);
await shot('20-title-logo');
await page.waitForTimeout(400);
ok(await page.evaluate(() => /click or press a key/.test(document.getElementById('note').textContent)), 'title note');
const cb = await page.locator('#screen').boundingBox();
await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
v = await waitShell((x) => x.kind === 'LevelSelect', 'level select');
ok(v.select === 1, 'level select opens on the saved-game slot (level 1)');
await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
v = await shell();
ok(v.select === 3, 'two presses: level 3');
await shot('21-level-select');
await page.keyboard.press('Space');
v = await waitShell((x) => x.kind === 'running' && x.level === 3, 'game on level 3');
ok(await page.evaluate(() => window.__arashi.review === null && window.__arashi.game.restart === 0), 'a normal Arcade game');
await waitShell((x) => x.phase === 'play', 'play');
await page.keyboard.press('KeyP');
ok(await page.evaluate(() => !document.getElementById('save-game').hidden && !document.getElementById('save-game').disabled), 'Save game offered while paused in play');
await page.evaluate(() => { window.__arashi.game.hero.score = 1234; });
await page.click('#save-game');
ok(/Game saved \(Arcade\): level 3, score 1234/.test(await page.textContent('#status')), 'game saved');
await page.evaluate(() => { window.__arashi.game.hero.score = 45000; });
await page.click('#end-game');
v = await waitShell((x) => x.kind === 'GameOver', 'game over sequence');
await waitShell((x) => x.go === 'scroll' || x.go === 'initials', 'score table');
await shot('22-game-over-table');
await waitShell((x) => x.go === 'initials', 'name entry', 30000);
await page.waitForTimeout(800);
await shot('23-name-entry');
for (const k of ['a', 'b', 'c']) { await page.keyboard.press('Key' + k.toUpperCase()); await page.waitForTimeout(120); }
await page.keyboard.press('Enter');
v = await waitShell((x) => x.kind === 'TitleSequence', 'back to the title');
ok(await page.evaluate(() => { const r = JSON.parse(localStorage.getItem('arashi-redux.records.v1')); return r.scores.arcade[1].score === 45000 && r.scores.arcade[1].name === 'ABC   ' && r.saved.arcade.lvnum === 3; }), 'table and saved game stored');
ok(await page.evaluate(() => window.__arashi.screen.texts.some((t) => t.text === 'ABC  ')), 'the top 10 shows the new name');
await shot('24-top10-after-game');
ok(await page.evaluate(() => window.__arashi.highestLastLevel === 2), 'Arcade progress: level 2 completed');
// Reload: the tables and the saved game survive; slot 0 resumes it.
await page.goto(plain);
ok(await page.evaluate(() => window.__arashi.records.scores.arcade[1].name === 'ABC   '), 'tables persist across a reload');
await page.click('#primary');
await waitShell((x) => x.kind === 'TitleSequence', 'title');
await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
v = await waitShell((x) => x.kind === 'LevelSelect', 'level select');
ok(v.select === 3 && await page.evaluate(() => window.__arashi.screen.current.levelbonus) === 1234, 'slot 0 shows the saved game: level 3 with its score');
await page.keyboard.press('Space');
v = await waitShell((x) => x.kind === 'running', 'resumed game');
ok(v.level === 3 && v.score === 1234, 'the saved game resumes with its score');
await page.keyboard.press('KeyP');
await page.click('#end-game');
await waitShell((x) => x.kind === 'GameOver', 'game over');
// Corrupt storage falls back to the defaults and keeps the text aside.
await page.evaluate(() => localStorage.setItem('arashi-redux.records.v1', '{broken'));
await page.goto(plain);
ok(await page.evaluate(() => window.__arashi.records.scores.arcade[1].name === '------' && localStorage.getItem('arashi-redux.records.v1.corrupt') === '{broken'), 'corrupt records: defaults used, text kept');
// Practice: its own list (odd levels to 95) and counters.
await page.selectOption('#game-mode', '1');
await page.click('#primary');
await waitShell((x) => x.kind === 'TitleSequence', 'title');
await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
await waitShell((x) => x.kind === 'LevelSelect', 'level select');
ok(await page.evaluate(() => { const s = window.__arashi.screen; return s.restart === 1 && s.stable[s.stable.length - 1].levelnumber === 95; }), 'Practice lists odd levels to 95');
await page.keyboard.press('Space');
await waitShell((x) => x.phase === 'play', 'practice game');
await page.waitForTimeout(300);
ok(await page.evaluate(() => window.__arashi.game.staticScene().counters.length === 2), 'Practice counters shown');
await shot('25-practice');

// ---- Sound (M3B): unlock on a gesture, the original calls reach the engine, pause/resume, settings,
// volume keys, sound check; no requests beyond the page itself. ----
const audio = () => page.evaluate(() => { const a = window.__arashi.audio; return { state: a.state, ctx: a.ctx ? a.ctx.state : null, time: a.ctx ? a.ctx.currentTime : 0, played: a.played, trace: a.trace.map((t) => t.call + ' -> ' + t.result) }; });
await page.goto(plain);
let au = await audio();
ok(au.state === 'locked' && au.ctx === null, 'no audio context before a gesture: ' + au.state);
ok(/first click or key/.test(await page.textContent('#audio-state')), 'the page says sound starts with the first click');
await page.click('#primary');
await waitShell((x) => x.kind === 'TitleSequence', 'title');
au = await audio();
ok(au.state === 'running' || au.state === 'starting', 'Start click starts the audio context (' + au.state + ', context ' + au.ctx + ')');
const t1 = au.time; await page.waitForTimeout(500); au = await audio();
const audioClockRuns = au.time > t1;
ok(true, 'audio context clock ' + (audioClockRuns ? 'advancing (' + (au.time - t1).toFixed(2) + ' s in 0.5 s)' : 'not advancing in this headless run'));
for (let i = 0; i < 300 && !(await audio()).trace.some((l) => /Blast/.test(l)); i++) await page.waitForTimeout(50);
au = await audio();
ok(au.trace.slice(0, 2).join(' | ') === 'A999 Blast -> A | B999! Blast -> B', 'title lightning: Blast on both channels: ' + au.trace.slice(0, 2).join(' | '));
ok(au.played >= 2, 'sources started: ' + au.played);
ok(await page.evaluate(() => window.__arashi.settings.soundSet === 'original' && document.getElementById('sound-set').value === 'original'), 'original Arashi sounds by default');
ok(await page.evaluate(() => { const b = window.__arashi.audio.buffers.get('Blast'); return !!b && b.length === 34096 && Math.abs(b.sampleRate - 11127.27) < 0.01; }), 'Blast plays the original recording (34096 samples at 11127 Hz)');
await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
await waitShell((x) => x.kind === 'LevelSelect', 'level select');
await page.keyboard.press('Space');
await waitShell((x) => x.phase === 'play', 'game');
au = await audio();
const chosen = au.trace.filter((l) => /^[AB]0 PhazerIn/.test(l));
ok(chosen.length === 2 && chosen[0].startsWith('A0') && chosen[1].startsWith('B0'), 'level chosen: PlayA and PlayB(PhazerIn, 0): ' + chosen.join(' | '));
await page.keyboard.down('Space'); await page.waitForTimeout(400); await page.keyboard.up('Space');
au = await audio();
ok(au.trace.some((l) => l.startsWith('A2 PhazerIn')), 'shots call PlayA(PhazerIn, 2)');
await page.keyboard.press('KeyP');
await page.waitForTimeout(200);
au = await audio();
ok(au.state === 'suspended', 'pause suspends sound (' + au.state + ', context ' + au.ctx + ')');
const pausedPlayed = au.played;
await page.waitForTimeout(400);
ok((await audio()).played === pausedPlayed, 'nothing plays while paused');
await page.locator('#muted').check();
await page.fill('#master-volume', '40');
await page.dispatchEvent('#master-volume', 'input');
ok(await page.evaluate(() => { const st = JSON.parse(localStorage.getItem('arashi-redux.settings.v5')); return st.version === 5 && st.muted === true && st.masterVolume === 40; }), 'sound settings stored (v5)');
ok(/muted/i.test(await page.textContent('#audio-state')), 'the page shows muted');
await shot('26-sound-settings');
await page.locator('#muted').uncheck();
await page.click('#primary');
await waitShell((x) => x.kind === 'running', 'resume');
au = await audio();
ok(au.state === 'running' || au.state === 'starting', 'resume restarts sound (' + au.state + ')');
await page.keyboard.press('Minus');
ok(await page.evaluate(() => window.__arashi.settings.masterVolume) === 38, '- lowers the volume one of eight steps (40 -> 38)');
await page.keyboard.press('Equal'); await page.keyboard.press('Equal');
ok(await page.evaluate(() => window.__arashi.settings.masterVolume) === 63, '= raises it (38 -> 50 -> 63)');
ok((await state()).mode === 'running', 'volume keys do not pause or start anything');
if (shots) writeFileSync(`${shots}/${engine}-sound-trace.txt`, (await audio()).trace.join('\n') + '\n');
await page.keyboard.press('KeyP');
await page.selectOption('#sound-check', 'Springy');
const before = (await audio()).played;
await page.click('#sound-play');
ok(await page.evaluate(() => !!window.__arashi.audio.sources.preview), 'sound check plays the chosen effect');
ok((await audio()).played === before, 'the sound check is outside the game\'s channels');
await page.selectOption('#sound-set', 'authored');
ok(await page.evaluate(() => JSON.parse(localStorage.getItem('arashi-redux.settings.v5')).soundSet === 'authored' && window.__arashi.audio.buffers.size === 0), 'switching to the new effects is stored and reloads the sounds');
await page.click('#sound-play');
ok(await page.evaluate(() => window.__arashi.audio.buffers.get('Springy').length === 7078), 'the new effects play (same length as the original)');
await page.selectOption('#sound-set', 'original');
// ---- Display (M3C, approved): Classic renderer, Dynamic background and title B by default; Redux,
// other backgrounds, the original title and reduced flashing selectable; presets; reduced motion;
// the backing-store cap; then the visual lab page. ----
await page.goto(plain);
ok(await page.evaluate(() => { const st = window.__arashi.settings; return st.look === 'classic' && st.background === 'dynamic' && st.titleTreatment === 'outline' && st.glow === 40 && st.thickness === 125 && st.trails === 0 && st.explicit.length === 0; }), 'approved defaults: Classic, Dynamic, title B (Redux values 40 / 125 / trails off)');
ok(await page.evaluate(() => document.getElementById('glow').disabled && document.getElementById('background').value === 'dynamic' && document.getElementById('title-treatment').value === 'outline'), 'the form shows the defaults; effect sliders off in Classic');
await page.click('#primary');
await waitShell((x) => x.kind === 'TitleSequence', 'title');
for (let i = 0; i < 400 && !(await page.evaluate(() => window.__arashi.brand.lines.length > 0)); i++) await page.waitForTimeout(50);
ok(await page.evaluate(() => window.__arashi.brand.kind === 'outline' && window.__arashi.brand.lines.length > 0 && !!window.__arashi.screen.logo), 'title B appears under the original logo with the Classic renderer');
await page.waitForTimeout(1200);                // let the mark finish its reveal
await shot('30-title-B-default-classic');
for (let i = 0; i < 300 && (await page.evaluate(() => !!window.__arashi.screen.logo)); i++) await page.waitForTimeout(50);
ok(await page.evaluate(() => !window.__arashi.screen.logo && window.__arashi.brand.lines.length === 0), 'the mark goes with the logo');
await page.keyboard.press('KeyP');
const dprBefore = await page.evaluate(() => document.getElementById('screen').width);
await page.selectOption('#look', 'redux');
await page.selectOption('#reduce-flashing', 'strict');
ok(await page.evaluate(() => { const st = JSON.parse(localStorage.getItem('arashi-redux.settings.v5')); return st.look === 'redux' && st.reduceFlashing === 'strict' && st.explicit.includes('look') && st.explicit.includes('reduceFlashing') && !st.explicit.includes('background'); }), 'chosen display settings are stored as chosen (v5); the rest still follow the defaults');
ok(await page.evaluate(() => !document.getElementById('glow').disabled && window.__arashi.display.flashMode === 'strict'), 'Redux sliders on; no full-screen flashes');
ok(await page.evaluate(() => { const c = document.getElementById('screen'), r = c.getBoundingClientRect(); return c.width <= r.width * 2 + 1 && c.width * c.height <= 8.4e6; }), 'Redux backing store within the cap (' + dprBefore + ' px wide before)');
await page.click('#preset-original');
ok(await page.evaluate(() => { const st = window.__arashi.settings; return st.look === 'classic' && st.background === 'black' && st.titleTreatment === 'classic' && ['look', 'background', 'titleTreatment'].every((k) => st.explicit.includes(k)); }), 'Original look preset: Classic, black, original title, kept as chosen');
await page.click('#preset-default');
ok(await page.evaluate(() => { const st = window.__arashi.settings; return st.look === 'classic' && st.background === 'dynamic' && st.titleTreatment === 'outline' && st.reduceFlashing === 'auto' && st.explicit.length === 0; }), 'Default look restores the defaults');
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.waitForTimeout(100);
ok(await page.evaluate(() => window.__arashi.display.prefersReducedMotion && window.__arashi.display.flashMode === 'strict'), 'Auto: no full-screen flashes under the system reduced-motion setting');
await page.emulateMedia({ reducedMotion: 'no-preference' });
await page.waitForTimeout(100);
ok(await page.evaluate(() => window.__arashi.display.flashMode === 'off'), 'Auto without it: flashes as the original');

// The visual lab page.
const lab = 'file://' + fileURLToPath(new URL('../dist/visual-lab.html', import.meta.url)).split('/').map(encodeURIComponent).join('/');
await page.goto(lab + '?scene=level-40&view=looks&look=redux');
await page.waitForFunction(() => window.__lab && window.__lab.ready);
ok(await page.evaluate(() => document.querySelectorAll('canvas.shot').length === 2 && window.__lab.panels[0].settings.title === 'classic' && window.__lab.panels[0].settings.background === 'black' && window.__lab.panels[1].settings.look === 'redux'), 'lab: the Original look beside Redux');
await page.click('#step'); await page.click('#step');
ok(await page.evaluate(() => window.__lab.panels.every((p) => p.steps === 2) && JSON.stringify(window.__lab.panels[0].scene.snapshot()) === JSON.stringify(window.__lab.panels[1].scene.snapshot())), 'lab: both panels step the same game');
await page.selectOption('#scene', 'title-logo'); await page.selectOption('#title', 'segment');
ok(await page.evaluate(() => location.search.includes('scene=title-logo') && location.search.includes('title=segment') && window.__lab.panels[1].brand.lines.length > 0), 'lab: the address follows the settings; candidate C shown');
await page.selectOption('#view', 'flash'); await page.selectOption('#scene', 'superzap');
ok(await page.evaluate(() => { const [a, b] = window.__lab.panels; return a.jump > 0.5 && b.jump <= 0.061 && b.display.flashMode === 'strict'; }), 'lab: the superzap flash, as is and with no full-screen flashes');
await page.click('#play'); await page.waitForTimeout(500); await page.click('#play');
ok(await page.evaluate(() => window.__lab.panels[0].steps > 3), 'lab: play runs the scene');
await shot('31-visual-lab');

const foreign = requests.filter((u) => !u.startsWith('file://') || !/\/dist\/(index|visual-lab)\.html$/.test(u.split('?')[0]));
ok(foreign.length === 0, 'no requests beyond the page itself (' + requests.length + ' page loads; other: ' + foreign.join(', ') + ')');

const version = browser.version();
await browser.close();
console.log(`${engine} ${version}: ${checks} checks passed; audio clock ${audioClockRuns ? 'running' : 'not running'}; pointer capture ${capture ? 'granted' : 'not granted in this automation run (drag mode exercised)'}; console problems: ${problems.length ? problems.join(' | ') : 'none'}`);
if (problems.length) process.exit(1);
