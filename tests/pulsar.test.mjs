import test from 'node:test';
import assert from 'node:assert/strict';
import { HeroPlaying, HeroPostMortem, PulsMask, MAXPULSARS } from '../src/core/game.mjs';
import { ANGLES, DEPTH } from '../src/core/grid.mjs';
import { playing, clearRoster, placePulsar, placeTanker, input, ACTIVE, INACTIVE } from './helpers.mjs';

const still = (opts = {}) => {                           // level 17 with nothing arriving by itself
  const g = playing({ startLevel: 17, seed: 3, ...opts });
  clearRoster(g);
  g.level.boredProb = 0;
  g.level.totalCount = 99;
  for (const s of g.spikers) s.top = DEPTH;
  return g;
};

test('level 17 owes five Pulsars with the script values', () => {
  const L = playing({ startLevel: 17, seed: 1 }).level;
  assert.deepEqual([L.puCount, L.puPoints, L.puProb, L.puSpeed, L.puRot, L.puColor, L.puTime, L.puPulsDepth], [5, 200, 700, 62417, 4, 5, 19, 96]);
  assert.equal(playing({ startLevel: 16 }).level.puCount, 0);
});

test('a Pulsar waits as a star, grows on the far rim, climbs and turns to the next vertex', () => {
  const g = still();
  g.level.puCount = 1; g.level.puProb = 65536;
  g.step();
  const p = g.pulsars[0];
  assert.deepEqual([p.state, g.activePulsars, g.stars[0].color], [0, 1, 5]);
  g.level.puProb = 0;
  while (p.state === 0) g.step();
  assert.equal(p.state, ACTIVE);
  assert.equal(p.levelF >> 16, DEPTH);
  const startVertex = p.vertex;
  let steps = 0;
  while (p.pulscounter === 0) { g.step(); assert.ok(++steps < 200); }
  assert.notEqual(p.vertex, startVertex, 'it reached the next vertex');
  assert.equal(p.pulscounter, 18, 'and starts charging there (19, counted down once in the same step)');
});

test('it charges only when nearer than depth 96, and is deadly in its lane for part of the charge', () => {
  const deep = still();
  const d = placePulsar(deep, { vertex: 4, depth: 110, pulscounter: 19 });
  deep.step();
  assert.equal(d.pulscounter, 0, 'too deep: the charge is dropped');

  const g = still();
  g.hero.rawpos = 8 * 12; g.hero.lane = 12; g.hero.oldlane = 12;
  const p = placePulsar(g, { vertex: 4, depth: 50, pulscounter: 19 });
  g.level.puSpeed = 0;
  const marked = [], counters = [];
  for (let i = 0; i < 20 && p.pulscounter; i++) {
    g.step();
    counters.push(p.pulscounter);
    g.updateEdgeLines();                                   // what the next step's ship update sees
    marked.push(g.hero.lanemissing[p.lane] === 1);
    g.hero.lanemissing.fill(0);
  }
  const deadlyCounts = counters.filter((c, i) => marked[i]);
  assert.ok(deadlyCounts.every((c) => c < 14 && c > 5), 'between 3/4 and 3/10 of 19: ' + deadlyCounts);
  assert.ok(deadlyCounts.length >= 1);
});

test('the rim edge of a charging lane disappears and comes back', () => {
  const g = still();
  g.hero.rawpos = 8 * 12; g.hero.lane = 12; g.hero.oldlane = 12;
  const p = placePulsar(g, { vertex: 4, depth: 50, pulscounter: 12 });
  g.level.puSpeed = 0;
  g.pulsarPower = 0;
  const lane = p.lane, full = 16 * 3 + 2 * 8;
  g.step();
  g.step();
  assert.equal(g.hero.lanemissing[lane], 1);
  assert.equal(g.staticScene().lines.length / 5, full - 1, 'one near-rim edge hidden');
  for (let i = 0; i < 20; i++) g.step();
  assert.equal(g.hero.lanemissing[lane], 0);
  assert.equal(g.staticScene().lines.length / 5, full);
});

test("a charge in the ship's lane destroys it: split and burst, then the usual wait", () => {
  const g = still();
  const p = placePulsar(g, { vertex: 4, depth: 50, pulscounter: 13 });
  g.level.puSpeed = 0;
  g.hero.rawpos = 8 * p.lane + 4; g.hero.lane = p.lane; g.hero.oldlane = p.lane;
  let steps = 0;
  while (g.hero.state === HeroPlaying) { g.step(); assert.ok(++steps < 30); }
  assert.equal(g.hero.state, HeroPostMortem);
  assert.equal(g.hero.timer, 59, '60, counted down once in the same step');
  assert.ok(g.events.includes('FallZap'));
  assert.equal(g.cracks.filter((c) => c.partcode === 2 || c.partcode === 3).length, 2, 'two halves');
  assert.equal(g.cracks.filter((c) => c.partcode === 5).length, 16, 'and the burst');
});

test('a Pulsar on the rim marks its vertex: crossing it is fatal', () => {
  const g = still();
  g.hero.rawpos = 8 * 3 + 7; g.hero.lane = 3; g.hero.oldlane = 3;
  const p = placePulsar(g, { vertex: 4, depth: 0, pulscounter: 5 });
  g.level.puSpeed = 0;
  g.step();
  assert.equal(g.hero.segmstat[4] & PulsMask, PulsMask);
  g.pulsars[0].state = INACTIVE; g.activePulsars = 0;
  g.hero.segmstat[4] = PulsMask;
  g.step(input({ right: true }));
  assert.equal(g.hero.state, HeroPostMortem);
  assert.equal(g.hero.lane, 3);
});

test('a shot destroys a Pulsar for 200 points; it spins away flattening for 10 steps', () => {
  const g = still();
  const p = placePulsar(g, { vertex: 6, depth: 60 });
  g.level.puSpeed = 0;
  g.step();
  g.shots.push({ lane: p.lane, level: 60 });                // Pulsars are tested before shots move
  g.step();
  assert.equal(p.state, INACTIVE);
  assert.equal(g.hero.score, 200);
  assert.ok(g.events.includes('Splitter'));
  assert.equal(g.cracks.length, 1);
  assert.equal(g.cracks[0].partcode, 4);
  assert.equal(g.cracks[0].rotspeed, -2 * p.direction);
  for (let i = 0; i < 10; i++) g.step();
  assert.equal(g.cracks.length, 0);
});

test('a Pulsar Tanker splits into two Pulsars on the edges of its lane', () => {
  const g = playing({ startLevel: 40, seed: 2 });
  clearRoster(g); g.level.totalCount = 99; g.level.boredProb = 0;
  for (const s of g.spikers) s.top = DEPTH;
  placeTanker(g, { lane: 5, depth: 60, type: 2 });
  g.level.tk[2].count = 1;
  g.shots.push({ lane: 5, level: 56 });
  g.step();
  const born = g.pulsars.filter((p) => p.state === ACTIVE);
  assert.deepEqual(born.map((p) => [p.vertex, p.direction, p.pulscounter]), [[5, -g.level.puRot, 0], [6, g.level.puRot, 0]]);
  assert.deepEqual([g.level.puCount, g.activePulsars], [2, 2]);
  g.step();
  for (const p of born) assert.ok(p.rotation >= 0 && p.rotation < ANGLES && p.lane >= 0 && p.lane < g.grid.numsegs);
});

test('pulse power runs 0 to 15 and back over 32 steps; the charge sound when power reaches 30', () => {
  const g = still();
  placePulsar(g, { vertex: 2, depth: 100 });
  g.level.puSpeed = 0;
  const powers = [], sounds = [];
  for (let i = 0; i < 64; i++) { g.step(); powers.push(g.pulsarPower); sounds.push(g.events.includes('Phazer2')); }
  assert.equal(Math.max(...powers), 15);
  assert.equal(Math.min(...powers), 0);
  assert.equal(sounds.filter(Boolean).length, 2, 'once every 32 steps');
});

test('a nervous Pulsar gives up its charge early when the pulse is near full', () => {
  const g = still();
  const p = placePulsar(g, { vertex: 3, depth: 40, pulscounter: 4 });
  g.level.puSpeed = 0;
  g.frameCounter = 13;                                    // power 13 on the next update
  g.step();
  assert.equal(p.pulscounter, 0, 'counter below 19 >> 2 with power 13: dropped');
});

test('Pulsars stay within the field on all 16 fields, closed and open', () => {
  for (let level = 17; level <= 32; level++) {
    const g = still({ startLevel: level, seed: level });
    g.level.puCount = 12; g.level.puProb = 20000; g.level.totalCount = 999;
    for (let i = 0; i < 500; i++) {
      g.hero.lanestat.fill(0); g.hero.segmstat.fill(0); g.hero.state = HeroPlaying;
      const moving = g.pulsars.filter((p) => p.state === ACTIVE);
      g.step();
      for (const p of moving) {
        if (p.state !== ACTIVE) continue;
        assert.ok(p.vertex >= 0 && p.vertex <= g.grid.numsegs, `level ${level} vertex ${p.vertex}`);
        assert.ok(p.lane >= 0 && p.lane < g.grid.numsegs, `level ${level} lane ${p.lane}`);
        assert.ok(p.rotation >= 0 && p.rotation < ANGLES, `level ${level} rotation ${p.rotation}`);
      }
      assert.ok(g.dl.lines.every(Number.isFinite));
    }
    assert.ok(g.activePulsars > 0 && g.activePulsars <= MAXPULSARS);
  }
});
