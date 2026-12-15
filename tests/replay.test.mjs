import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Game } from '../src/core/game.mjs';
import { VARandomGenerator } from '../src/core/rng.mjs';
import { packInput, unpackInput } from '../src/app/input.mjs';
import { data, botInput } from './helpers.mjs';

const hash = (game) => createHash('sha256').update(JSON.stringify(game.snapshot())).update(JSON.stringify(game.dl)).digest('hex');

// A pilot with some random hand movement and zaps on top of the test bot.
function noisyRun(seed, steps, record) {
  const game = new Game(data, { seed }), noise = new VARandomGenerator(seed + 77), hashes = [];
  for (let t = 0; t < steps && game.phase !== 'over'; t++) {
    const inp = botInput(game);
    const r = noise.posRandom();
    if (r % 7 === 0) { inp.left = inp.right = false; inp.mx = (r % 61) - 30; inp.my = (r % 23) - 11; }
    if (r % 97 === 0) inp.zap = true;
    if (r % 5 === 0) inp.button = false;
    if (r % 11 === 0) inp.wheel = (r % 3) - 1;
    if (record) record.push(packInput(inp));
    game.step(inp);
    hashes.push(hash(game));
  }
  return { game, hashes };
}

test('same seed and same inputs give the same game, step for step', () => {
  const a = noisyRun(424242, 3000), b = noisyRun(424242, 3000);
  assert.equal(a.hashes.length, b.hashes.length);
  assert.deepEqual(a.hashes, b.hashes);
  assert.ok(a.game.level.lvNumber > 1 || a.game.phase === 'over', 'the run got somewhere: level ' + a.game.level.lvNumber);
  const c = noisyRun(424243, 400);
  assert.notDeepEqual(c.hashes.slice(100, 400), a.hashes.slice(100, 400), 'a different seed gives a different game');
});

test('a recorded input log replays to the identical state', () => {
  const log = [], original = noisyRun(31337, 2500, log);
  const again = new Game(data, { seed: 31337 }), hashes = [];
  for (const packed of JSON.parse(JSON.stringify(log))) { again.step(unpackInput(packed)); hashes.push(hash(again)); }
  assert.deepEqual(hashes, original.hashes);
  assert.deepEqual(again.snapshot(), original.game.snapshot());
});

test('the snapshot is plain data and does not alias live state', () => {
  const { game } = noisyRun(5, 300);
  const snap = game.snapshot(), copy = JSON.parse(JSON.stringify(snap));
  assert.deepEqual(copy, snap);
  game.step();
  assert.notDeepEqual(game.snapshot(), snap);
  assert.deepEqual(copy, snap, 'stepping the game does not change an earlier snapshot');
});
