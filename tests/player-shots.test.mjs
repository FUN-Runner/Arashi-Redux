import test from 'node:test';
import assert from 'node:assert/strict';
import { MAXSHOTS, HeroPlaying } from '../src/core/game.mjs';
import { DEPTH } from '../src/core/grid.mjs';
import { quiet, input } from './helpers.mjs';

test('mouse movement: sensitivity shift, 12-substep cap and carried backlog', () => {
  const g = quiet();
  assert.equal(g.hero.rawpos, 0);
  g.step(input({ mx: 16 }));                       // (16 * 4) >> 3 = 8 substeps = one lane
  assert.deepEqual([g.hero.rawpos, g.hero.lane, g.hero.shifter], [8, 1, 1]);
  g.step(input({ mx: 100 }));                      // 50 substeps wanted, 12 allowed per step
  assert.equal(g.hero.rawpos, 20);
  assert.equal(g.cumulativerr, 38);
  const seen = [];
  for (let i = 0; i < 5; i++) { g.step(input()); seen.push(g.hero.rawpos); }
  assert.deepEqual(seen, [32, 44, 56, 58, 58], 'backlog drains at the cap, then stops');
  assert.equal(g.cumulativerr, 0);
});

test('mouse movement: the original rounding makes slow leftward motion count and slow rightward motion not', () => {
  const g = quiet();
  g.hero.rawpos = 40;
  g.step(input({ mx: 1 }));
  assert.equal(g.hero.rawpos, 40, '(1 * 4) >> 3 is 0');
  g.step(input({ mx: -1 }));
  assert.equal(g.hero.rawpos, 39, '(-1 * 4) >> 3 is -1');
});

test('sensitivity settings and axis options', () => {
  for (const [sensitivity, expected] of [[2, 4], [3, 6], [4, 8], [7, 14]]) {
    const g = quiet({ options: { sensitivity } });
    g.step(input({ mx: 16 }));
    assert.equal(g.hero.rawpos, Math.min(expected, 12), 'sensitivity ' + sensitivity);
  }
  const left = quiet({ options: { rotationType: 1 } }); left.hero.rawpos = 40; left.step(input({ mx: 16 }));
  assert.equal(left.hero.rawpos, 32, 'rotation type 1 reverses the axis');
  const up = quiet({ options: { rotationType: 2 } }); up.step(input({ mx: 50, my: -16 }));
  assert.equal(up.hero.rawpos, 8, 'rotation type 2 uses upward motion');
  const down = quiet({ options: { rotationType: 3 } }); down.step(input({ mx: 50, my: 16 }));
  assert.equal(down.hero.rawpos, 8, 'rotation type 3 uses downward motion');
});

test('rim-following mouse mode moves along the local rim direction', () => {
  const g = quiet({ options: { absMove: false } });       // field 1; the rim near lane 0 runs up and to the right
  const dxRim = g.grid.x[2][0] - g.grid.x[15][0], dyRim = g.grid.y[2][0] - g.grid.y[15][0];
  g.hero.rawpos = 4;
  g.step(input({ mx: Math.sign(dxRim) * 10, my: Math.sign(dyRim) * 6 }));
  assert.equal(g.hero.rawpos, 4 + 8, 'along the rim: (10 + 6) * 4 >> 3');
  g.step(input({ mx: -Math.sign(dxRim) * 10, my: -Math.sign(dyRim) * 6 }));
  assert.equal(g.hero.rawpos, 4, 'against the rim');
});

test('rotary default: lanes run clockwise, so from the start at the bottom "right" is screen-left', () => {
  const g = quiet();                                      // field 1, a circle
  const at = () => g.grid.xc[g.hero.lane][0];
  assert.equal(g.hero.lane, 0);
  assert.ok(g.grid.y[0][0] > g.grid.ycen + 100, 'the ship starts on the bottom of the field');
  const x0 = at();
  for (let i = 0; i < 4; i++) g.step(input({ mx: 16 }));  // mouse to the right
  assert.ok(at() < x0, 'clockwise from the bottom is leftward');
  const reversed = quiet({ options: { rotationType: 1 } });
  for (let i = 0; i < 4; i++) reversed.step(input({ mx: 16 }));
  assert.ok(reversed.grid.xc[reversed.hero.lane][0] > x0, '"left turns clockwise" makes it rightward there');
  const top = quiet();
  top.hero.rawpos = 8 * 8;
  top.step(input({ mx: 16 }));
  assert.ok(top.grid.xc[top.hero.lane][0] > top.grid.xc[8][0], 'and along the top, right is rightward');
});

test('keyboard moves one sensitivity unit per step and overrides the mouse', () => {
  const g = quiet();
  g.step(input({ right: true, mx: -200 }));
  assert.equal(g.hero.rawpos, 4);
  assert.equal(g.cumulativerr, 0);
  g.step(input({ left: true }));
  g.step(input({ left: true }));
  assert.equal(g.hero.rawpos, 16 * 8 - 4, 'wraps on the closed field 1');
});

test('wheel moves whole substeps (browser addition)', () => {
  const g = quiet();
  g.step(input({ wheel: 8 }));
  assert.deepEqual([g.hero.rawpos, g.hero.lane], [8, 1]);
});

test('closed rims wrap, open rims clamp', () => {
  const closed = quiet({ startLevel: 1 });
  closed.step(input({ mx: -16 }));
  assert.equal(closed.hero.rawpos, 16 * 8 - 8);
  assert.equal(closed.hero.lane, 15);
  closed.step(input({ mx: 16 }));
  assert.equal(closed.hero.rawpos, 0);

  const open = quiet({ startLevel: 8 });               // field 8, 15 lanes, open
  assert.equal(open.grid.wraps, 0);
  open.step(input({ mx: -200 }));
  assert.equal(open.hero.rawpos, 0, 'clamped at the first substep');
  for (let i = 0; i < 30; i++) open.step(input({ mx: 200 }));
  assert.equal(open.hero.rawpos, 15 * 8 - 1, 'clamped at the last substep');
  assert.equal(open.hero.lane, 14);
});

test('shots: at most nine, fired on odd steps or on a lane change', () => {
  const g = quiet();
  const counts = [], parity = [];
  for (let i = 0; i < 8; i++) { g.step(input({ button: true })); counts.push(g.shots.length); parity.push(g.frameCounter & 1); }
  for (let i = 1; i < 8; i++) assert.equal(counts[i] - counts[i - 1], parity[i] ? 0 : 1, 'one shot every second step while held');
  for (let i = 0; i < 40; i++) g.step(input({ button: true }));
  assert.ok(g.shots.length <= MAXSHOTS);
  const most = Math.max(...Array.from({ length: 40 }, () => { g.step(input({ button: true })); return g.shots.length; }));
  assert.ok(most <= MAXSHOTS, 'never more than ' + MAXSHOTS);

  const h = quiet();
  const fired = [];
  for (let i = 0; i < 6; i++) { h.step(input({ button: true, mx: 16 })); fired.push(h.shots.length); }
  assert.deepEqual(fired, [1, 2, 3, 4, 5, 6], 'changing lane every step fires every step');
});

test('shots travel 4 depth units per step and leave at the far rim', () => {
  const g = quiet();
  if (!(g.frameCounter & 1)) g.step();                    // make the next step a firing step
  g.step(input({ button: true }));
  assert.deepEqual(g.shots, [{ lane: 0, level: 4 }], 'created at 0 and moved in the same step');
  g.step();
  assert.equal(g.shots[0].level, 8);
  for (let i = 0; i < 28; i++) g.step();
  assert.equal(g.shots[0].level, DEPTH);
  g.step();
  assert.equal(g.shots.length, 0);
});

test('a click between firing steps is buffered; the fire key keeps firing', () => {
  const g = quiet();
  if (g.frameCounter & 1) g.step();                       // next step is not a firing step
  g.step(input({ buttonDown: true }));
  assert.equal(g.shots.length, 0);
  assert.equal(g.hero.pendingshot, 1);
  g.step(input());
  assert.equal(g.shots.length, 1, 'the buffered press fires on the next step');
  const k = quiet();
  for (let i = 0; i < 10; i++) k.step(input({ fire: true }));
  assert.equal(k.shots.length, 5);
  assert.equal(k.hero.state, HeroPlaying);
});
