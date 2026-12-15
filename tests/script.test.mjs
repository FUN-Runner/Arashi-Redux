import test from 'node:test';
import assert from 'node:assert/strict';
import { ArashiScript } from '../src/core/script.mjs';
import { createLevelScript, loadLevel } from '../src/core/level.mjs';
import { data } from './helpers.mjs';

const run = (text, level, name) => { const s = new ArashiScript(text.replace(/\n/g, '\r')); s.loadLevel(level); return s.evaluate(name); };

test('operators follow Parser.c', () => {
  assert.equal(run('a = 2 + 3 * 4', 1, 'a'), 14);
  assert.equal(run('a = 2 ^ 3 ^ 2', 1, 'a'), 64, 'power is left associative');
  assert.equal(run('a = 7 % 4', 1, 'a'), 3);
  assert.equal(run('a = -3 min 0', 1, 'a'), 0, '"min" is a lower bound');
  assert.equal(run('a = 30 max 16', 1, 'a'), 16, '"max" is an upper bound');
  assert.equal(run('a = 5 min 1 max 3', 1, 'a'), 3);
  assert.equal(run('a = (4 > 3) + (4 < 3) + (4 = 4)', 1, 'a'), 2);
  assert.equal(run('a = int 2.9 + round 2.5 + |(0-4)', 1, 'a'), 9);
  assert.equal(run('a = 1.5e2', 1, 'a'), 150);
});

test('comments, replacement and level ranges', () => {
  const text = '/* c */ level 1 // note\n b = a\n a = 1\n a = 2\nlevel 16\n a = 3\nlevel 32000\n';
  assert.equal(run(text, 1, 'b'), 2, 'the later definition wins');
  assert.equal(run(text, 15, 'b'), 2);
  assert.equal(run(text, 16, 'b'), 3);
  const s = new ArashiScript(text.replace(/\n/g, '\r'));
  s.loadLevel(16); assert.equal(s.evaluate('b'), 3);
  s.loadLevel(2); assert.equal(s.evaluate('b'), 2, 'going back to a lower level recompiles from the top');
});

test('a circular reference reads the stale value, and a parse error stops the script', () => {
  const s = new ArashiScript('a = b\rb = a + 1\r');
  s.loadLevel(1); assert.equal(s.evaluate('a'), 1);
  s.loadLevel(2); assert.equal(s.evaluate('a'), 2);
  assert.equal(run('a = 1\n a = # 2\n a = 5\n', 1, 'a'), 1);
});

test('level 1 of the original script', () => {
  const level = loadLevel(createLevelScript(data), 1);
  assert.deepEqual(
    [level.lvField, level.lvColor, level.lvBonus, level.lvStBonus, level.lvNext, level.plMaxMove, level.plSuperZaps, level.shSpeed],
    [1, 1, 100, 0, 2, 12, 1, 4]);
  assert.deepEqual([level.flPoints, level.flCount, level.flProb, level.flSpeed, level.flRot, level.flColor], [150, 4, 1000, 67128, 2, 2]);
  assert.deepEqual([level.boredomCount, level.boredProb, level.endTimer], [2, 2062, 90]);
  assert.deepEqual(level.shColor, [1, 0, 6, 4, 5]);
  assert.deepEqual(level.omitted, { tankers: 0, fuseballs: 0, pulsars: 0, spikers: false });
  assert.equal(level.totalCount, 4);
});

test('later levels: field cycle, colours, roster this slice leaves out', () => {
  const script = createLevelScript(data);
  const l3 = loadLevel(script, 3), l5 = loadLevel(script, 5), l16 = loadLevel(script, 16), l17 = loadLevel(script, 17);
  assert.deepEqual([l3.lvField, l3.flCount, l3.tk[0].count, l3.endTimer, l3.lvStBonus], [3, 5, 1, 64, 2000]);
  assert.equal(l5.omitted.spikers, true);
  assert.deepEqual([l16.lvField, l16.lvColor, l16.flCount, l16.fuCount, l16.flRot], [16, 1, 11, 2, 6]);
  assert.deepEqual([l17.lvField, l17.lvColor, l17.lvBonus, l17.puCount, l17.tk[0].count], [1, 2, 200, 5, 0], 'level 17: NaN tanker count taken as 0');
  assert.equal(l17.totalCount, l17.flCount, 'only Flippers count toward clearing in this slice');
});
