import test from 'node:test';
import assert from 'node:assert/strict';
import { TitleSequence } from '../src/shell/title.mjs';
import { polygonSegments, scaleSegments, LogoSweep, HORIZONTAL, VERTICAL } from '../src/shell/logo.mjs';
import { Fractals } from '../src/shell/vector.mjs';
import { VARandomGenerator } from '../src/core/rng.mjs';
import { data } from './helpers.mjs';

// The stages of one loop: [stage, event] changes with the step they happen on.
function trace(seed, steps = 1200) {
  const t = new TitleSequence(data, { rngSeed: seed }), out = [];
  let last = '';
  for (let i = 0; i < steps; i++) {
    t.step();
    const k = `${t.mainStage}/${t.specialEvent}${t.demo ? 'D' : ''}${t.logo ? 'L' : ''}`;
    if (k !== last) { out.push([i, k]); last = k; }
  }
  return { t, out };
}

test('the logos are the original pictures: 77 title segments, 150 game-over segments', () => {
  assert.equal(polygonSegments(data.logos.title).length, 84 - 7);
  assert.equal(polygonSegments(data.logos.gameOver).length, 160 - 10);
  const segs = scaleSegments(polygonSegments(data.logos.title), { left: 80, top: 60, right: 560, bottom: 420 });
  assert.ok(segs.every((s) => s.x >= 80 && s.x <= 560 && s.y >= 60 && s.y <= 420), 'fitted inside the inset frame');
});

test('the title loop runs the original stages in order', () => {
  const { out } = trace(7, 1100);
  const order = out.map(([, k]) => k);
  const expect = ['1/7', '1/0', '2/1', '2/0', '2/0L', '3/7', '3/0', '4/0', '5/1', '5/0', '5/0D', '6/0', '7/6', '7/0', '8/7', '8/0', '9/6', '9/0', '10/7', '10/0', '11/6', '11/0', '12/7', '12/0', '13/6', '13/0', '14/7', '14/0', '15/6', '15/0', '16/7', '16/0', '0/0', '1/7'];
  assert.deepEqual(order.slice(0, expect.length), expect);
  const at = (k) => out.find(([, x]) => x === k)[0];
  assert.equal(at('1/0') - at('1/7'), 22, 'a pause is 22 steps (loop += 5 up to 110)');
  assert.equal(at('8/0') - at('8/7'), 22, 'each text page stays 22 steps');
  assert.equal(at('15/0') - at('15/6'), 20, 'the zoom box takes 20 steps to reach its new place');
  assert.ok(at('6/0') - at('5/0D') > 150, 'a demo game plays');
  assert.equal(at('0/0') - at('16/7'), 107, 'the top 10 with fireworks: about 110 steps (+1 per step)');
});

test('the loop is deterministic for a seed and different for another', () => {
  const a = trace(11, 900), b = trace(11, 900), c = trace(12, 900);
  assert.deepEqual(a.out, b.out);
  assert.notDeepEqual(a.out, c.out);
});

test('the demo is one of the four recordings for levels 16 to 22 and ignores everything but a start', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const t = new TitleSequence(data, { rngSeed: seed });
    while (!t.demo) t.step();
    assert.ok([128, 129, 130, 131].includes(t.demoId));
    assert.equal(t.demo.level.lvNumber, data.demos[t.demoId].levelNumber);
    for (let i = 0; i < 30; i++) assert.equal(t.step({}), null);
    assert.equal(t.step({ start: true }), 'start', 'a key or click during the demo ends it and starts a game');
    assert.equal(t.demo, null);
  }
});

test('text pages: the four TEXT resources inside the zoom box, double-struck in red', () => {
  const t = new TitleSequence(data, { rngSeed: 3 });
  while (!(t.mainStage === 8 && t.specialEvent === 7)) t.step();
  const lines = t.texts.filter((x) => x.page === 0).map((x) => x.text);
  assert.deepEqual([...new Set(lines)], ['Copyright 1991-1995', 'Project STORM Team', 'All rights reserved']);
  assert.ok(t.texts.every((x) => x.color === 8 && x.scale === 2));
  const first = t.texts.find((x) => x.page === 0);
  assert.deepEqual([first.x, first.y], [t.zoom.left + 13, t.zoom.top + 26 + 2 * 20], 'two blank lines first, 20 pixels apart');
  assert.ok(t.zoom.right - t.zoom.left === 198 && t.zoom.bottom - t.zoom.top === 160);
  while (t.mainStage !== 10) t.step();
  assert.ok(t.texts.some((x) => x.text === 'Stormtroopers'));
  assert.ok(!t.texts.some((x) => x.page === 0), 'the previous page is erased');
});

test('the top-10 page shows entries 1 to 10 of the current table; Practice has its own header', () => {
  const table = data.scoreTables.arcade.map((e, i) => ({ score: 100000 - i * 100, name: ('N' + i).padEnd(6, ' ') }));
  const t = new TitleSequence(data, { rngSeed: 3, scoreTable: table });
  t.highMain();
  assert.deepEqual(t.numbers.map((n) => n.value), table.slice(1, 11).map((e) => e.score));
  assert.deepEqual(t.texts.filter((x) => /^N/.test(x.text)).map((x) => x.text), table.slice(1, 11).map((e) => e.name.slice(0, 5)));
  assert.ok(t.texts.some((x) => x.text === 'Alltime top 10 Highscores'));
  const p = new TitleSequence(data, { rngSeed: 3, restart: 1 });
  p.highMain();
  assert.ok(p.texts.some((x) => x.text === 'Alltime top 10 Practice Highscores'));
});

test('after a game the table stays up 44 steps, then the loop starts again', () => {
  const t = new TitleSequence(data, { rngSeed: 3 });
  t.afterGame(data.scoreTables.arcade);
  assert.equal(t.numbers.length, 10);
  let steps = 0;
  while (t.mainStage !== 0) { t.step(); steps++; }
  assert.equal(steps, 44 + 1);
  assert.deepEqual([t.texts, t.numbers], [[], []]);
});

test('start and quit come back from step(); the lightning flashes the background', () => {
  const t = new TitleSequence(data, { rngSeed: 5 });
  assert.equal(t.step({ quit: true }), 'quit');
  assert.equal(t.step({ start: true }), 'start');
  while (t.specialEvent !== 1) t.step();
  let flashed = false;
  while (t.specialEvent === 1) { t.step(); if (t.colors[9][2] > 0) flashed = true; }
  assert.ok(flashed);
  assert.ok(t.colors[9].every((c) => c <= 1), 'and fades back to black (the original stops at an intensity of 1)');
});

test('the logo sweep: horizontal for the title, vertical for game over; 7 sizzling steps then 101 solid', () => {
  const f = new Fractals(new VARandomGenerator(1));
  const logo = new LogoSweep(data.logos.title, HORIZONTAL, f);
  const dl = { lines: [], color: 0, x: 0, y: 0, moveTo(x, y) { this.x = x; this.y = y; }, lineTo(x, y) { this.lines.push(this.x, this.y, x, y); this.x = x; this.y = y; }, line(a, b, c, d) { this.lines.push(a, b, c, d); } };
  let frames = 0;
  while (logo.step(dl)) frames++;
  assert.ok(frames > 100 && frames < 160, 'title sweep frames: ' + frames);
  const over = new LogoSweep(data.logos.gameOver, VERTICAL, f);
  let n = 0;
  while (over.step(dl)) n++;
  assert.ok(n > 100, 'game-over sweep frames: ' + n);
});
