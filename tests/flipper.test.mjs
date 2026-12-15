import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, HeroDropping, HeroPostMortem, HeroPlaying, FlipMask } from '../src/core/game.mjs';
import { ANGLES, DEPTH } from '../src/core/grid.mjs';
import { data, playing, quiet, placeFlipper, input, ACTIVE, INACTIVE } from './helpers.mjs';

test('a Flipper starts as a star, arrives after 20 steps and grows on the far rim', () => {
  const g = playing({ seed: 7 });
  g.level.flProb = 65536;                                  // spawn at once
  g.step();
  const f = g.flippers[0];
  assert.equal(f.state, 0, 'star');
  assert.equal(g.activeFlippers, 1);
  assert.equal(g.firstUnused, 1);
  const star = g.stars[0];
  assert.deepEqual([star.state, star.ratio, star.color], [1, 96, g.level.flColor]);
  g.level.flProb = 0; g.level.boredProb = 0;
  let steps = 0, arrivalIndex = -1;
  while (f.state === 0) { arrivalIndex = star.index[0]; g.step(); steps++; }
  assert.equal(steps, 20, '(256 - 96) / 8 steps from the centre to the far rim');
  // The star's arrival and the Flipper's first appearance happen in the same step.
  assert.equal(f.state, ACTIVE);
  assert.equal(f.vertex, Math.trunc(arrivalIndex / 4), 'it grows at the vertex nearest the star');
  assert.equal(f.levelF >> 16, DEPTH, 'not yet moved on the step it grows');
  assert.equal(g.firstUnused, 0);
});

test('a Flipper climbs at the level speed and flips from vertex to vertex', () => {
  const g = quiet();
  const f = placeFlipper(g, { vertex: 5, depth: 100, direction: 2 });
  const startRotation = f.rotation;
  g.step();
  assert.equal(f.levelF, (100 << 16) - 67128);
  assert.equal(f.rotation, (startRotation + 2) % ANGLES);
  const visited = new Set([f.vertex]);
  for (let i = 0; i < 80; i++) { g.step(); visited.add(f.vertex); assert.ok(f.rotation >= 0 && f.rotation < ANGLES); }
  assert.ok(visited.size > 2, 'it changed vertex while climbing');
  assert.ok((f.levelF >> 16) < 20);
});

test('a Flipper on the near rim counts as on the edge and marks its vertex', () => {
  const g = quiet();
  const f = placeFlipper(g, { vertex: 8, depth: 1, direction: 2 });
  g.hero.rawpos = 0;
  g.step(); g.step();
  assert.equal(f.levelF >> 16, 0);
  assert.equal(g.level.edgeCount, 1);
  // segmstat is cleared by the player update and set again by the Flipper within each step.
  assert.equal(g.hero.segmstat[f.vertex] & FlipMask, FlipMask);
});

test('a shot within 4 depth units in the same lane destroys the Flipper for 150 points', () => {
  const g = quiet();
  g.level.flCount = 1; g.level.totalCount = 5;
  const f = placeFlipper(g, { vertex: 4, depth: 60, direction: 2 });
  g.step();
  const depth = f.levelF >> 16, lane = f.lane;
  g.shots.push({ lane, level: depth + 5 });               // one unit too far
  g.shots.push({ lane: (lane + 1) % 16, level: depth });  // wrong lane
  assert.equal(g.shotHitTest(lane, depth), 0);
  assert.equal(g.shots.length, 2);
  g.shots.push({ lane, level: depth + 4 });
  g.flippers[0].direction = 0;                            // hold still for the check
  const before = { ...g.level };
  g.level.flSpeed = 0;
  g.step();
  assert.equal(f.state, INACTIVE);
  assert.equal(g.hero.score, 150);
  assert.deepEqual([g.level.flCount, g.level.totalCount, g.activeFlippers], [before.flCount - 1, before.totalCount - 1, 0]);
  assert.equal(g.cracks.length, 2, 'it breaks into two halves');
  assert.equal(g.explosions.length + (g.dl.pixels.length ? 1 : 0) > 0, true, 'a pixel explosion marks the hit');
  assert.ok(g.events.includes('Swoosh'));
  for (let i = 0; i < 20; i++) g.step();
  assert.equal(g.cracks.length, 0, 'halves last 20 steps');
});

test('a Flipper in the player\'s lane on the rim captures the ship', () => {
  const g = quiet();
  g.hero.rawpos = 8 * 6 + 4; g.hero.lane = 6; g.hero.oldlane = 6;
  const f = placeFlipper(g, { vertex: 9, depth: 0, direction: -2 });
  let steps = 0;
  while (g.hero.state === HeroPlaying) { g.step(); if (++steps > 400) assert.fail('never captured'); }
  assert.equal(g.hero.state, HeroDropping);
  assert.ok(g.events.includes('FallYell'));
  assert.equal(g.hero.lane, 6, 'held in the lane it was in');
  assert.equal(f.state, ACTIVE);
  const depths = [g.hero.dropdepth];                      // the fall starts on the step of the capture
  while (g.hero.state === HeroDropping) { g.step(); depths.push(g.hero.dropdepth); }
  assert.deepEqual(depths.slice(0, 5), [5, 10, 16, 23, 30], 'falls faster and faster: depth += depth / 8 + 5');
  assert.equal(g.hero.state, HeroPostMortem);
  assert.equal(g.hero.dropdepth, DEPTH);
  assert.equal(g.cracks.length, 16, 'the ship bursts into 16 half-edges');
  const lives = g.hero.lives;
  let wait = 0;
  while (g.phase === 'play' && g.hero.state === HeroPostMortem) { g.step(); wait++; }
  assert.equal(wait, 60, 'one more ship after 60 steps');
  assert.equal(g.hero.lives, lives - 1);
  assert.equal(g.hero.state, HeroPlaying);
  assert.equal(g.activeFlippers, 0, 'enemies start over as stars');
});

test('moving across a vertex held by a Flipper captures the ship', () => {
  const g = quiet();
  g.hero.rawpos = 8 * 3; g.hero.lane = 3; g.hero.oldlane = 3;
  g.step();
  g.hero.segmstat[5] = FlipMask;                           // a Flipper hangs on the vertex between lanes 4 and 5
  g.hero.rawpos = 8 * 4 + 7;                               // one step from crossing it
  g.hero.lane = 4; g.hero.oldlane = 4;
  g.flippers.forEach((f) => { f.state = INACTIVE; });
  g.step(input({ right: true }));
  assert.equal(g.hero.state, HeroDropping);
  assert.equal(g.hero.lane, 4, 'stopped before the vertex');
});

test('on an open field a Flipper turns back at the ends', () => {
  const g = quiet({ startLevel: 8 });
  const f = placeFlipper(g, { vertex: 13, depth: 50, direction: 3 });
  g.level.flSpeed = 0;
  let turned = false;
  for (let i = 0; i < 400; i++) {
    g.step();
    assert.ok(f.vertex >= 1 && f.vertex <= g.grid.numsegs - 1, 'vertex stays on the field: ' + f.vertex);
    if (f.direction < 0) turned = true;
  }
  assert.ok(turned);
});

test('Flippers stay within the field on all 16 fields, including the far-end spawn case', () => {
  for (let level = 1; level <= 16; level++) {
    for (const seed of [3, 99, 2024]) {
      const g = playing({ seed, startLevel: level });
      g.level.flCount = 20; g.level.totalCount = 999; g.level.flProb = 20000;
      const n = g.grid.numsegs;
      // Force the rare case: a star arriving at the very last star position of an open field.
      if (!g.grid.wraps) { g.flippers[19].state = -1 - g.grid.starsegs; g.flippers[19].direction = -g.level.flRot; g.flippers[19].levelF = DEPTH << 16; g.activeFlippers++; }
      for (let i = 0; i < 600; i++) {
        g.hero.lanestat.fill(0); g.hero.segmstat.fill(0);   // keep the ship alive for the whole run
        g.hero.state = HeroPlaying;
        // A Flipper is placed on the step it grows and first moves on the next one; in the far-end
        // case its angle is the -999 marker for that one step, exactly as in the original.
        const moving = g.flippers.filter((f) => f.state === ACTIVE);
        g.step();
        for (const f of moving) {
          if (f.state !== ACTIVE) continue;
          assert.ok(f.vertex >= 0 && f.vertex <= n, `level ${level} vertex ${f.vertex}`);
          assert.ok(f.lane >= 0 && f.lane < n, `level ${level} lane ${f.lane}`);
          assert.ok(f.rotation >= 0 && f.rotation < ANGLES, `level ${level} rotation ${f.rotation}`);
          assert.ok((f.levelF >> 16) >= 0 && (f.levelF >> 16) <= DEPTH);
        }
        for (let k = 0; k < g.dl.lines.length; k++) assert.ok(Number.isFinite(g.dl.lines[k]), 'drawn coordinates are numbers');
      }
      assert.ok(g.activeFlippers > 0 && g.activeFlippers <= 20);
    }
  }
});

test('spawning needs a free slot, an enemy still owed, and the dice', () => {
  const g = playing({ seed: 11 });
  g.level.flProb = 0; g.level.boredProb = 0;
  for (let i = 0; i < 50; i++) g.step();
  assert.equal(g.activeFlippers, 0, 'never with probability 0');
  g.level.flProb = 65536;
  for (let i = 0; i < 10; i++) g.step();
  assert.equal(g.activeFlippers, 4, 'no more than the level owes');
  assert.equal(g.level.starCount, 0);
  const fresh = new Game(data, { seed: 11 });
  assert.equal(fresh.level.probIncrease, 0);
  while (fresh.phase !== 'play') fresh.step();
  fresh.step();
  assert.equal(fresh.level.probIncrease, 2062, 'boredom bonus while fewer than 2 enemies are active');
});
