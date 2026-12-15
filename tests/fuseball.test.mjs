import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, HeroPlaying, HeroDisintegrating, HeroPostMortem, FuseMask, MAXFUSEBALLS, FuseWaiting, FuseBrownian, FuseWarp, FuseEdge } from '../src/core/game.mjs';
import { DEPTH } from '../src/core/grid.mjs';
import { data, playing, clearRoster, placeFuseball, placeTanker, input, runUntil } from './helpers.mjs';

// Level 11 with nothing arriving by itself.
const still = (opts = {}) => {
  const g = playing({ startLevel: 11, seed: 4, ...opts });
  clearRoster(g);
  g.level.boredProb = 0;
  g.level.totalCount = 99;
  for (const s of g.spikers) s.top = DEPTH;
  return g;
};

test('level 11 owes two Fuseballs with the script values', () => {
  const g = playing({ startLevel: 11, seed: 1 });
  const L = g.level;
  assert.deepEqual([L.fuCount, L.fuPoints, L.fuBullseye, L.fuProb, L.fuWarpP, L.fuPlayerPlus], [2, 500, 750, 1166, 1, 27]);
  assert.deepEqual(L.fuColor, [0, 5, 1, 4, 2]);
  assert.equal(L.totalCount, L.flCount + 2 + L.tk[0].count);
  assert.equal(playing({ startLevel: 10 }).level.fuCount, 0, 'none on level 10');
});

test('a Fuseball waits as a star, then jumps down into the field to a third of the depth', () => {
  const g = still();
  g.level.fuCount = 1; g.level.fuProb = 65536;
  g.step();
  const b = g.fuseballs[0];
  assert.deepEqual([b.activeflag, b.mode, g.numBalls, g.stars[0].color], [-1, FuseWaiting, 1, 0]);
  g.level.fuProb = 0;
  let index = -1;
  while (b.mode === FuseWaiting) { index = g.stars[0].index[0]; g.step(); }
  assert.equal(b.mode, FuseWarp, 'the step the star arrives');
  assert.deepEqual([b.lane, b.sublane, b.level, b.levelspeed, b.warplevel], [Math.trunc(index / 4), 0, DEPTH << 4, -50, 640]);
  const levels = [];
  while (b.mode === FuseWarp) { g.step(); levels.push(b.level); }
  assert.equal(levels.length, 26, '1280 sixteenths at 50 per step');
  assert.equal(b.level, 640, 'stops at depth 40');
  assert.equal(b.mode, FuseBrownian);
});

test('Brownian movement stays inside the field on every field, closed and open', () => {
  for (let level = 11; level <= 26; level++) {
    const g = still({ startLevel: level, seed: level });
    for (let i = 0; i < 6; i++) placeFuseball(g, { lane: (i * 3) % g.grid.numsegs, depth: 20 + i * 15, slot: i, lanespeed: (i % 2 ? 1 : -1) * 20 });
    for (let t = 0; t < 400; t++) {
      g.hero.lanestat.fill(0); g.hero.state = HeroPlaying;
      g.step();
      for (const b of g.fuseballs.filter((x) => x.activeflag)) {
        assert.ok(b.lane >= 0 && b.lane < g.grid.numsegs, `level ${level} lane ${b.lane}`);
        assert.ok(b.sublane >= 0 && b.sublane <= 256, `sublane ${b.sublane}`);
        assert.ok(b.level >= 0 && b.level <= DEPTH << 4, `depth ${b.level}`);
        assert.ok(Math.abs(b.lanespeed) <= 32 && Math.abs(b.levelspeed) <= 50);
      }
      assert.ok(g.dl.lines.every(Number.isFinite));
    }
  }
});

test('shots hit only in the middle half of a lane; points by depth third', () => {
  for (const [depth, points] of [[100, 750], [80, 750], [79, 500], [40, 500], [39, 250], [5, 250]]) {
    const g = still();
    const b = placeFuseball(g, { lane: 5, depth, sublane: 128 });
    b.mode = FuseEdge;                                      // no up or down movement
    g.shots.push({ lane: 5, level: depth });                  // Fuseballs are tested before shots move
    const score = g.hero.score;
    g.step();
    assert.equal(b.activeflag, 0, 'depth ' + depth);
    assert.equal(g.hero.score - score, points, 'depth ' + depth);
    assert.ok(g.events.includes('Blow'));
    assert.equal(g.cracks.length, 15, 'it bursts into 15 flying lines');
  }
  for (const sublane of [10, 64, 192, 250]) {
    const g = still();
    const b = placeFuseball(g, { lane: 5, depth: 60, sublane, mode: FuseEdge });
    b.lanespeed = 0;
    g.shots.push({ lane: 5, level: 60 });
    g.step();
    assert.equal(b.activeflag, 1, 'not hit at sublane ' + sublane);
  }
});

test('a Fuseball at the far end itself scores only the near-third points', () => {
  const g = still();
  const b = placeFuseball(g, { lane: 3, depth: 120, mode: FuseEdge });
  g.hero.superzapping = 0;
  g.level.plSuperZaps = 1;
  g.step(input({ zap: true }));
  assert.equal(b.activeflag, 0);
  assert.equal(g.hero.score, 250);
});

test('points float where the Fuseball died for 40 updates, not after a superzap', () => {
  const g = still();
  placeFuseball(g, { lane: 5, depth: 60, mode: FuseEdge });
  g.shots.push({ lane: 5, level: 60 });
  g.step();
  const nums = g.staticScene().numbers;
  assert.equal(nums.length, 1);
  assert.deepEqual([nums[0].value, nums[0].scale, nums[0].color], [500, 2, 7]);
  for (let i = 0; i < 38; i++) g.step();
  assert.equal(g.staticScene().numbers.length, 1);
  g.step();
  assert.equal(g.staticScene().numbers.length, 0, 'gone on the 40th update, counting the one in the step it appeared');
  const z = still();
  placeFuseball(z, { lane: 5, depth: 60, mode: FuseEdge });
  z.step(input({ zap: true }));
  assert.equal(z.hero.score, 500);
  assert.equal(z.staticScene().numbers.length, 0, 'no number for a superzap kill');
  const off = still({ options: { showFuseScores: false } });
  placeFuseball(off, { lane: 5, depth: 60, mode: FuseEdge });
  off.shots.push({ lane: 5, level: 60 });
  off.step();
  assert.equal(off.staticScene().numbers.length, 0, 'the original option turns them off');
});

test('the floating-score loop bound of the original: the 20th score of a life stays on screen', () => {
  const g = still();
  for (let k = 0; k < 21; k++) {
    g.addFLScore(100 + k, 200, 250);
    for (let i = 0; i < 41; i++) g.updateFloatingScores();
  }
  const left = g.staticScene().numbers.map((n) => n.x);
  assert.deepEqual(left, [119, 120], 'slot 19 and the next one never expire');
  g.hero.state = 1;                                       // flying: the original clears what its loop reaches
  g.updateFloatingScores();
  assert.equal(g.staticScene().numbers.length, 2, 'not even at the ride');
});

test('on the rim a Fuseball is deadly except right on a lane edge', () => {
  for (const [sublane, deadly] of [[8, false], [9, true], [128, true], [247, true], [248, false]]) {
    const g = still();
    g.hero.rawpos = 8 * 6 + 3; g.hero.lane = 6; g.hero.oldlane = 6;
    placeFuseball(g, { lane: 6, depth: 0, sublane, mode: FuseEdge });
    g.step();
    assert.equal((g.hero.lanestat[6] & FuseMask) === FuseMask, deadly, 'sublane ' + sublane);
    g.fuseballs[0].activeflag = 0; g.numBalls = 0;
    g.step();
    assert.equal(g.hero.state === HeroDisintegrating, deadly, 'ship at sublane ' + sublane);
  }
  const g = still();
  g.hero.rawpos = 8 * 6 + 3; g.hero.lane = 6; g.hero.oldlane = 6;
  placeFuseball(g, { lane: 6, depth: 0, sublane: 128, mode: FuseEdge });
  g.step(); g.fuseballs[0].activeflag = 0; g.numBalls = 0; g.step();
  assert.ok(g.events.includes('FallZap'));
  g.step();
  assert.equal(g.hero.state, HeroPostMortem, 'two bursts, then the usual wait');
  assert.equal(g.cracks.length, 32);
});

test('near the end of a level a Fuseball stops sinking, stays on the rim and counts as on the edge', () => {
  const g = still();
  g.level.fuCount = 1; g.level.totalCount = 1;            // fuCount + 11 >> 3 >= totalCount
  g.hero.rawpos = 0; g.hero.lane = 0; g.hero.oldlane = 0;
  const b = placeFuseball(g, { lane: 8, depth: 30, sublane: 128, levelspeed: 2 });
  let steps = 0;
  while (b.mode !== FuseEdge) { g.step(); assert.ok(b.level <= 30 << 4, 'never deeper'); assert.ok(++steps < 2000); }
  assert.equal(b.level, 0);
  g.step();
  assert.equal(g.level.edgeCount, 1);
  const wait = runUntil(g, (x) => x.phase !== 'play', () => input(), 400);
  assert.ok(wait <= g.level.endTimer + 1, 'the level ends with it on the rim');
});

test('a Fuseball Tanker splits into two Fuseballs a quarter in from each edge of its lane', () => {
  const g = playing({ startLevel: 33, seed: 2 });
  clearRoster(g); g.level.totalCount = 99; g.level.boredProb = 0;
  const t = placeTanker(g, { lane: 7, depth: 60, type: 1 });
  g.level.tk[1].count = 1; g.level.fuCount = 0;
  g.shots.push({ lane: 7, level: 56 });
  const total = g.level.totalCount;
  g.step();
  assert.equal(t.state, 1);
  assert.equal(g.hero.score, g.level.tk[1].points);
  const born = g.fuseballs.filter((b) => b.activeflag);
  assert.deepEqual(born.map((b) => [b.mode, b.lane, b.sublane, b.lanespeed, b.levelspeed, b.rotation, b.activeflag]),
    [[FuseBrownian, 7, 64, -32, 0, 40, 1], [FuseBrownian, 7, 192, 32, 0, 0, 1]]);
  assert.ok(born.every((b) => Math.abs((b.level >> 4) - 60) <= 2));
  assert.deepEqual([g.level.fuCount, g.level.totalCount, g.numBalls], [2, total + 1, 2]);
});

test('superzaps: the first takes every Fuseball wherever it is in its lane; the weak one takes one', () => {
  const g = still();
  for (let i = 0; i < 4; i++) placeFuseball(g, { lane: 2 + 3 * i, depth: 50, sublane: i * 60 + 10, slot: i, mode: FuseEdge });
  g.step(input({ zap: true }));
  assert.equal(g.numBalls, 0);
  assert.equal(g.hero.score, 4 * 500);
  for (let i = 0; i < 2; i++) placeFuseball(g, { lane: 4 + i, depth: 50, sublane: 20, slot: i, mode: FuseEdge });
  g.step(input({ zap: true }));
  assert.equal(g.numBalls, 1, 'the weak zap takes the first Fuseball even at the lane edge');
});

test('at most 20 Fuseballs; the wobble uses its own generator', () => {
  const g = still();
  g.level.fuCount = 30; g.level.fuProb = 65536;
  for (let i = 0; i < 60; i++) g.step();
  assert.equal(g.numBalls, MAXFUSEBALLS);
  const seed = g.rng.seed, fast = g.fastRng.seed;
  g.updateFuseOff();
  assert.equal(g.rng.seed, seed, 'the game generator is untouched');
  assert.notEqual(g.fastRng.seed, fast);
  assert.ok(g.fuseoff.flat().every((v) => v >= -7 && v <= 8));
});
