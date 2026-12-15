import test from 'node:test';
import assert from 'node:assert/strict';
import { createStable, LevelSelect, TICKER } from '../src/shell/levelselect.mjs';
import { data } from './helpers.mjs';

const saved = data.savedGames.arcade;
const nums = (s) => s.map((e) => e.levelnumber);

test('Arcade: saved game, then the odd levels to the highest completed (never below 9)', () => {
  assert.deepEqual(nums(createStable(data, 0, 9, saved)), [1, 1, 3, 5, 7, 9]);
  assert.deepEqual(nums(createStable(data, 0, 2, saved)), [1, 1, 3, 5, 7, 9], 'at least 9');
  assert.deepEqual(nums(createStable(data, 0, 30, saved)), [1, 1, 3, 5, 7, 9, 11, 13, 15, 17, 20, 22, 24, 26, 28], 'even levels from 19 to 29');
  const all = nums(createStable(data, 0, 96, saved));
  assert.equal(all[all.length - 1], 81, 'no Arcade start beyond 81');
  assert.ok(all.includes(36) && all.includes(40) && !all.includes(37), 'multiples of 4 from 35');
  assert.deepEqual(createStable(data, 0, 9, saved).slice(1).map((e) => e.levelbonus), [0, 2000, 5000, 8500, 13000], 'start bonuses');
});

test('Practice: every odd level to 95', () => {
  const p = nums(createStable(data, 1, 9, data.savedGames.practice));
  assert.equal(p.length, 1 + 48);
  assert.deepEqual(p.slice(1, 6), [1, 3, 5, 7, 9]);
  assert.equal(p[p.length - 1], 95);
});

test('slot 0 is the saved game: its level, its score, the saved-game colour', () => {
  const s = createStable(data, 0, 9, { ...saved, lvnum: 23, score: 54321 })[0];
  assert.deepEqual([s.levelnumber, s.levelbonus, s.saved, s.levelresource], [23, 54321, true, 7]);
  assert.deepEqual(s.levelcolor, data.palettes[7][8]);
});

test('moving: the mouse slides the row, it glides on, and stops at both ends', () => {
  const memory = { thelevel: 0 };
  const ls = new LevelSelect(data, { saved, memory });
  assert.equal(ls.current.saved, true, 'starts on the saved game');
  ls.step({ mx: -40 });
  assert.equal(ls.theoffset, 40);
  ls.step({});
  assert.equal(ls.theoffset, 80, 'glides on in the same direction');
  for (let i = 0; i < 40; i++) ls.step({ mx: -50 });
  assert.equal(ls.thelevel, ls.lastSelect);
  assert.equal(ls.current.levelnumber, 9);
  for (let i = 0; i < 40; i++) ls.step({ mx: 50 });
  assert.equal(ls.thelevel, 0);
  ls.step({ scroll: 2 });
  assert.equal(ls.current.levelnumber, 3);
  assert.equal(memory.thelevel, 2, 'the position is kept for the next visit');
  const again = new LevelSelect(data, { saved, memory });
  assert.equal(again.current.levelnumber, 3);
});

test('choosing returns the level and whether it is the saved game; cancel goes back', () => {
  const ls = new LevelSelect(data, { saved: { ...saved, lvnum: 12 }, memory: { thelevel: 0 } });
  assert.deepEqual(ls.step({ choose: true }), { level: 12, saved: true });
  ls.step({ scroll: 3 });
  assert.deepEqual(ls.step({ choose: true }), { level: 5, saved: false });
  assert.equal(ls.step({ cancel: true }), 'cancel');
  assert.equal(ls.stepTicks(), 6, 'the level select runs at half the game rate');
});

test('display: six shapes, box, start bonus, labels and the scrolling ticker', () => {
  const ls = new LevelSelect(data, { saved, memory: { thelevel: 2 } });
  const colours = new Set();
  for (let i = 4; i < ls.dl.lines.length; i += 5) colours.add(ls.dl.lines[i]);
  assert.deepEqual([...colours].sort(), [0, 1, 2, 3, 4, 5, 6], 'five shapes in colours 1 to 5 (slot 6 is past the end), boxes in 0');
  assert.deepEqual(ls.numbers.map((n) => n.value), [3, 2000]);
  assert.deepEqual(ls.texts.slice(0, 2).map((t) => t.text), [' Starting Bonus ', 'Level number']);
  const t0 = ls.texts[2].text;
  ls.step({});
  assert.equal(ls.texts[2].text, TICKER.slice(1) + TICKER.slice(0, 1), 'one character per step');
  assert.equal(t0, TICKER);
});
