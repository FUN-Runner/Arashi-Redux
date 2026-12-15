import test from 'node:test';
import assert from 'node:assert/strict';
import { ranking, GameOver } from '../src/shell/gameover.mjs';
import { data } from './helpers.mjs';

const table = () => data.scoreTables.arcade.map((e) => ({ ...e }));

test('ranking: strictly greater beats an entry; ties go below; entries move down', () => {
  const t = table();
  assert.equal(ranking(t, 1000), 51, 'equal to the last entry is not enough');
  const firstBelow = (tb, s) => tb.findIndex((e, i) => i > 0 && s > e.score);
  const expected = firstBelow(table(), 1001);
  assert.equal(ranking(t, 1001), expected, 'the first (highest) entry it beats');
  assert.equal(t[expected].score, 1001);
  assert.equal(t[expected + 1].score, 1000, 'the entry it beat moved down one');
  const u = table();
  assert.equal(ranking(u, 30000), firstBelow(table(), 30000), 'a tie with 30000 goes below all the 30000 entries');
  const v = table();
  const r = ranking(v, 30001);
  assert.equal(r, 1);
  assert.deepEqual(v[1], { score: 30001, name: '      ' });
  assert.equal(v[2].score, 30000);
  assert.equal(v[0].score, data.scoreTables.arcade[0].score, 'entry 0 is never touched');
  assert.equal(v.length, 51);
});

function run(go, inputs = () => ({}), limit = 2000) {
  let r = null, n = 0;
  while (r !== 'done' && n < limit) { r = go.step(inputs(go, n)); n++; }
  return n;
}

test('a top-10 score: game-over sweep, congratulations, scrolling table, name entry, saved', () => {
  const go = new GameOver(data, { score: 25000, table: table(), rngSeed: 2 });
  assert.equal(go.rank, 10);
  while (go.stage !== 'scroll') go.step({});
  assert.deepEqual(go.texts.map((t) => t.text.trim()).filter((x, i, a) => a.indexOf(x) === i), ['Congratulations,', 'You made it to the TOP 10']);
  while (go.stage !== 'initials') go.step({});
  assert.ok(go.ranky >= 120 && go.ranky <= 200, 'the new entry ends near the top: ' + go.ranky);
  for (const k of ['a', 'b', 'q']) go.step({ key: k });
  go.step({ backspace: true });
  go.step({ key: 'c' });
  assert.equal(go.step({ enter: true }), 'done');
  assert.deepEqual(go.table[10], { score: 25000, name: 'ABC   ' });
  assert.equal(go.entered, true);
});

test('a score in places 11 to 50 gets the second message; Practice has its own texts', () => {
  const go = new GameOver(data, { score: 5000, table: table(), rngSeed: 2 });
  assert.ok(go.rank > 10 && go.rank < 51);
  while (go.stage !== 'scroll') go.step({});
  assert.ok(go.texts.some((t) => t.text === 'Your score is among the 50 best'));
  const p = new GameOver(data, { score: 50000, restart: 1, table: data.scoreTables.practice, rngSeed: 2 });
  while (p.stage !== 'scroll') p.step({});
  assert.ok(p.texts.some((t) => /Practice TOP 10/.test(t.text)));
});

test('no place: the "better luck" page with the score for 60 steps, table untouched', () => {
  const t = table(), go = new GameOver(data, { score: 900, table: t, rngSeed: 2 });
  assert.equal(go.rank, 51);
  while (go.stage !== 'nocongrats') go.step({});
  assert.ok(go.texts.some((x) => /TOP 50/.test(x.text)));
  assert.deepEqual(go.numbers[0], { value: 900, x: 320, y: 240, scale: 4, color: 2, pad: 7 });
  let n = 0;
  while (go.step({}) !== 'done') n++;
  assert.equal(n, 59);
  assert.deepEqual(go.table, t);
});

test('the letter ring settles on A, turns a letter per 20 pixels, and a click takes the front letter', () => {
  const go = new GameOver(data, { score: 25000, table: table(), rngSeed: 2 });
  while (go.stage !== 'initials') go.step({});
  for (let i = 0; i < 30; i++) go.step({});
  assert.equal(go.currentchar, 'A');
  go.step({ mx: -20 });
  for (let i = 0; i < 6; i++) go.step({});
  assert.equal(go.currentchar, 'B');
  go.step({ click: true });
  assert.equal(go.name[0], 'B');
  assert.equal(go.ringTexts.length, 30);
  for (let i = 0; i < 4; i++) go.step({ click: true });
  assert.equal(go.stage, 'initials');
  assert.equal(go.entered, true, 'five letters finish the entry');
});

test('skipping: any input ends the sweep early and speeds up the scroll', () => {
  const go = new GameOver(data, { score: 25000, table: table(), rngSeed: 2 });
  go.step({});
  go.step({ any: true });
  assert.equal(go.stage, 'scroll');
  const slow = new GameOver(data, { score: 25000, table: table(), rngSeed: 2 });
  while (slow.stage !== 'scroll') slow.step({});
  slow.step({});
  assert.equal(slow.stepTicks(), 19 + 2, 'the first scroll steps wait 20, 19, 18 ... ticks');
  slow.step({ any: true });
  assert.equal(slow.stepTicks(), 2);
});
