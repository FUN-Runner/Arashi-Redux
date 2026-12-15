import test from 'node:test';
import assert from 'node:assert/strict';
import { ArashiScript, thinkCPow } from '../src/core/script.mjs';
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
  assert.deepEqual(level.omitted, { fuseTankers: 0, pulsarTankers: 0, fuseballs: 0, pulsars: 0 });
  assert.equal(level.totalCount, 4);
  assert.deepEqual([level.spProb, level.spStart, level.spTop, level.spSpeed, level.spPlSpeed], [0, 120, 12, 67174, 327680], 'no spikes and no Spikers on level 1');
  assert.deepEqual([level.spPoints, level.spSpikePoints, level.spPlPoints, level.spPlasma, level.shPower], [50, 1, 200, 1, 3]);
  assert.deepEqual(level.spColor, [3, 0, 5]);
});

test('later levels: field cycle, colours, and what is still left out', () => {
  const script = createLevelScript(data);
  const l3 = loadLevel(script, 3), l5 = loadLevel(script, 5), l16 = loadLevel(script, 16), l17 = loadLevel(script, 17), l33 = loadLevel(script, 33);
  assert.deepEqual([l3.lvField, l3.flCount, l3.tk[0].count, l3.endTimer, l3.lvStBonus, l3.totalCount], [3, 5, 1, 64, 2000, 6]);
  assert.deepEqual(l3.omitted, { fuseTankers: 0, pulsarTankers: 0, fuseballs: 0, pulsars: 0 }, 'level 3 has its whole original roster');
  assert.deepEqual([l5.spProb, l5.spStart, l5.tk[0].count, l5.totalCount], [62, 104, 2, 7]);
  assert.deepEqual([l16.lvField, l16.lvColor, l16.flCount, l16.fuCount, l16.flRot], [16, 1, 11, 2, 6]);
  assert.equal(l16.omitted.fuseballs, 2, 'Fuseballs from level 11 are not simulated yet');
  assert.equal(l16.totalCount, l16.flCount + l16.tk[0].count, 'and do not count toward clearing the level');
  assert.deepEqual([l17.lvField, l17.lvColor, l17.lvBonus, l17.omitted.pulsars], [1, 2, 200, 5]);
  assert.deepEqual([l33.omitted.fuseTankers, l33.tk[1].count, l33.tk[2].count], [2, 0, 0], 'Tankers carrying Fuseballs are held back too');
});

// (SubLevel - 1) ^ 0.7 is pow(-1, 0.7) on the first level of every cycle. In the shipped 1.1.1
// code the library pow returns minus infinity for that, and "min 0" then makes it 0.
test('the Tanker count on levels 1, 17 and 33 is 0, as in the shipped binary', () => {
  const script = createLevelScript(data);
  for (const n of [1, 17, 33]) {
    script.loadLevel(n);
    assert.equal(script.evaluate('FlipTankCount'), -Infinity, 'level ' + n);
    assert.equal(script.evaluate('iTank[0].count'), 0, '"min 0" raises it to 0');
    const level = loadLevel(script, n);
    assert.equal(level.tk[0].count, 0, 'level ' + n);
    assert.equal(level.totalCount, level.flCount);
  }
  script.loadLevel(2);
  assert.equal(script.evaluate('FlipTankCount'), 0, 'level 2: 0 ^ 0.7');
  script.loadLevel(3);
  assert.equal(script.evaluate('FlipTankCount'), 1);
});

test('pow and NaN handling follow the shipped 68k code', () => {
  assert.equal(thinkCPow(-1, 0.7), -Infinity);
  assert.equal(thinkCPow(-8, 0.5), -Infinity);
  assert.equal(thinkCPow(-2, 3), -8, 'a whole exponent is fine');
  assert.equal(thinkCPow(0, 0.7), 0);
  assert.equal(thinkCPow(0, -1), -Infinity);
  assert.equal(thinkCPow(2, 0.5), Math.SQRT2);
  assert.equal(thinkCPow(5, 0), 1);
  assert.equal(run('a = (0-1) ^ 0.7 min 0', 1, 'a'), 0);
  assert.ok(Number.isNaN(run('a = 0 / 0', 1, 'a')));
  assert.equal(run('a = 0 / 0 min 5', 1, 'a'), 5, '"min" replaces a NaN on the left');
  assert.equal(run('a = (0 / 0) < 1', 1, 'a'), 1, '"<" is true when unordered');
  assert.equal(run('a = (0 / 0) > 1', 1, 'a'), 0);
  assert.equal(run('a = (0 / 0) = (0 / 0)', 1, 'a'), 0);
  assert.ok(Number.isNaN(run('a = 0 / 0 max 5', 1, 'a')), '"max" leaves a NaN alone');
});
