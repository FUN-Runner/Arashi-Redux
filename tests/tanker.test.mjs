import test from 'node:test';
import assert from 'node:assert/strict';
import { HeroDropping, HeroPlaying, FlipMask, MAXFLIPPERS, MAXTANKERS } from '../src/core/game.mjs';
import { ANGLES, DEPTH } from '../src/core/grid.mjs';
import { playing, quiet, placeTanker, placeFlipper, input, ACTIVE, INACTIVE } from './helpers.mjs';

const tankGame = (opts = {}) => {                       // level 3: 5 Flippers, 1 Tanker
  const g = playing({ startLevel: 3, seed: 8, ...opts });
  g.level.flProb = 0; g.level.boredProb = 0; g.level.tk[0].prob = 0; g.level.spProb = 0;
  return g;
};

test('a Tanker is owed from level 3, waits as a star and grows in a lane on the far rim', () => {
  const g = tankGame();
  assert.deepEqual([g.level.tk[0].count, g.level.tk[0].points, g.level.tk[0].color, g.level.totalCount], [1, 100, 6, 6]);
  g.level.tk[0].prob = 65536;
  g.step();
  const t = g.tankers[0];
  assert.deepEqual([t.state, t.tanktype, g.activeTankers, g.activeTypes[0]], [0, 0, 1, 1]);
  assert.deepEqual([g.stars[0].state, g.stars[0].color, g.stars[0].kind], [1, 6, 1], 'its star has the Tanker colour');
  g.step();
  assert.equal(g.activeTankers, 1, 'only as many as the level owes');
  let steps = 1, index = -1;
  while (t.state === 0) { index = g.stars[0].index[0]; g.step(); steps++; }
  assert.equal(steps, 20);
  assert.equal(t.state, ACTIVE);
  assert.equal(t.lane, Math.min(Math.trunc(index / 4), g.grid.numsegs - 1));
  assert.equal(t.levelF >> 16, DEPTH);
  g.step();
  assert.equal(t.levelF, (DEPTH << 16) - g.level.tk[0].speed, 'then climbs at its own speed');
  assert.ok(g.dl.lines.length >= 11 * 5, 'and is drawn');
});

test('Tanker lanes: any lane on a closed field, never an end lane on an open one', () => {
  const closed = tankGame();
  for (const [arrival, lane] of [[0, 0], [7, 1], [63, 15], [64, 15]]) {
    closed.tankers[0].state = -1 - arrival; closed.tankers[0].levelF = DEPTH << 16;
    closed.level.tk[0].speed = 0;
    closed.step();
    assert.equal(closed.tankers[0].lane, lane, 'star position ' + arrival);
  }
  const open = tankGame({ startLevel: 8 });               // 15 lanes, open
  for (const [arrival, lane] of [[0, 1], [3, 1], [8, 2], [52, 13], [56, 13], [60, 13]]) {
    open.tankers[0].state = -1 - arrival; open.tankers[0].levelF = DEPTH << 16;
    open.level.tk[0].speed = 0;
    open.step();
    assert.equal(open.tankers[0].lane, lane, 'star position ' + arrival);
  }
});

test('a shot splits a Tanker into two Flippers, one on each side, for 100 points', () => {
  const g = tankGame();
  const t = placeTanker(g, { lane: 6, depth: 70 });
  g.activeTypes[0] = 1;
  const before = { fl: g.level.flCount, total: g.level.totalCount, tk: g.level.tk[0].count };
  g.step();
  const depth = t.levelF >> 16;
  g.shots.push({ lane: 6, level: depth - 3 });            // moves 4 this step: one unit past the Tanker
  g.step();
  assert.equal(t.state, INACTIVE);
  assert.deepEqual([g.activeTankers, g.activeTypes[0]], [0, 0]);
  assert.equal(g.hero.score, 100);
  assert.ok(g.events.includes('Zroom'));
  assert.deepEqual([g.level.tk[0].count, g.level.flCount, g.level.totalCount], [before.tk - 1, before.fl + 2, before.total + 1], 'one Tanker fewer, two Flippers more');
  const born = g.flippers.filter((f) => f.state === ACTIVE);
  assert.equal(born.length, 2);
  assert.deepEqual(born.map((f) => f.vertex), [6, 7], 'on the two edges of its lane');
  assert.deepEqual(born.map((f) => f.direction), [-g.level.flRot, g.level.flRot], 'turning away from each other');
  const splitDepth = born[0].levelF >> 16;
  assert.ok(born.every((f) => (f.levelF >> 16) === splitDepth && f.mirror === 0), 'at the depth where it was hit');
  assert.ok(Math.abs(splitDepth - depth) <= 2);
  assert.equal(g.activeFlippers, 2);
  g.step();
  for (const f of born) {
    assert.ok(f.rotation >= 0 && f.rotation < ANGLES, 'angle in range after the first move');
    assert.ok(f.lane >= 0 && f.lane < 16);
    assert.ok((f.levelF >> 16) < splitDepth || splitDepth === 0, 'and climbing');
  }
});

test('a Tanker that reaches the rim opens there and makes its lane deadly for that step', () => {
  const g = tankGame();
  g.hero.rawpos = 8 * 6 + 3; g.hero.lane = 6; g.hero.oldlane = 6;
  placeTanker(g, { lane: 6, depth: 1 });
  g.activeTypes[0] = 1;
  const total = g.level.totalCount;
  g.step();
  if (g.tankers[0].state === ACTIVE) g.step();
  assert.equal(g.tankers[0].state, INACTIVE);
  assert.equal(g.hero.score, 0, 'no points when it opens by itself');
  assert.equal(g.level.totalCount, total + 1);
  const born = g.flippers.filter((f) => f.state === ACTIVE);
  assert.deepEqual(born.map((f) => [f.vertex, f.levelF >> 16]), [[6, 0], [7, 0]]);
  assert.equal(g.hero.lanestat[6] & FlipMask, FlipMask);
  g.step();
  assert.equal(g.hero.state, HeroDropping, 'a ship in that lane is caught');
  const safe = tankGame();
  safe.hero.rawpos = 8 * 12; safe.hero.lane = 12; safe.hero.oldlane = 12;
  placeTanker(safe, { lane: 6, depth: 1 });
  safe.step(); safe.step(); safe.step();
  assert.equal(safe.hero.state, HeroPlaying, 'a ship elsewhere is not');
});

test('a superzap destroys a Tanker whole: no Flippers, 100 points', () => {
  const g = tankGame();
  placeTanker(g, { lane: 4, depth: 50 });
  g.activeTypes[0] = 1;
  const before = { fl: g.level.flCount, total: g.level.totalCount };
  g.step(input({ zap: true }));
  assert.equal(g.tankers[0].state, INACTIVE);
  assert.deepEqual([g.hero.score, g.level.tk[0].count, g.level.flCount, g.level.totalCount], [100, 0, before.fl, before.total - 1]);
  assert.equal(g.activeFlippers, 0);
  assert.deepEqual([g.activeTankers, g.activeTypes[0]], [0, 0]);
});

test('the weak second zap takes the first enemy tested: a Flipper before a Tanker', () => {
  const g = tankGame();
  g.level.plSuperZaps = 0;
  placeFlipper(g, { vertex: 10, depth: 40 });
  placeTanker(g, { lane: 4, depth: 50 });
  g.step(input({ zap: true }));
  assert.equal(g.activeFlippers, 0, 'Flippers are updated before Tankers');
  assert.equal(g.tankers[0].state, ACTIVE);
  assert.equal(g.hero.score, 150);
});

test('when all 20 Flipper places are taken a split Tanker still adds two to the count owed', () => {
  const g = tankGame();
  for (let i = 0; i < MAXFLIPPERS; i++) placeFlipper(g, { vertex: (i % 14) + 1, depth: 100, slot: i, direction: 0 });
  g.level.flSpeed = 0; g.level.flCount = 20; g.level.totalCount = 21;
  placeTanker(g, { lane: 3, depth: 60 });
  g.activeTypes[0] = 1;
  g.shots.push({ lane: 3, level: 56 });
  g.step();
  assert.equal(g.tankers[0].state, INACTIVE);
  assert.equal(g.activeFlippers, MAXFLIPPERS);
  assert.deepEqual([g.level.flCount, g.level.totalCount], [22, 22], 'they arrive later as stars');
});

test('Tankers: at most ten, counted as active and as stars owed', () => {
  const g = tankGame();
  g.level.tk[0].count = 14; g.level.tk[0].prob = 65536; g.level.tk[0].speed = 0;
  for (let i = 0; i < 40; i++) g.step();
  assert.equal(g.activeTankers, MAXTANKERS);
  assert.equal(g.level.activeCount, MAXTANKERS + g.activeFlippers);
  assert.equal(g.level.starCount, (14 - MAXTANKERS) + (g.level.flCount - g.activeFlippers));
});
