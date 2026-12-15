import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, HeroPlaying, HeroFlying, HeroDropping, STEP_MS, MAXLIVES, FREE_LIFE_SCORE } from '../src/core/game.mjs';
import { DEPTH } from '../src/core/grid.mjs';
import { data, playing, quiet, placeFlipper, clearRoster, input, botInput, runUntil, ACTIVE, INACTIVE } from './helpers.mjs';

test('one step is three system ticks, about a twentieth of a second', () => {
  assert.ok(Math.abs(STEP_MS - 49.875) < 0.001);
});

test('a new game: three ships, starfield for 50 steps, field rides in for 32, then play', () => {
  const g = new Game(data, { seed: 5 });
  assert.deepEqual([g.phase, g.hero.lives, g.hero.score, g.level.lvNumber, g.fieldVisible], ['intro', 3, 0, 1, false]);
  const distances = [];
  let steps = 0, fieldFrom = -1;
  while (g.phase === 'intro') {
    distances.push(g.fieldDistance);
    g.step();
    steps++;
    if (fieldFrom < 0 && g.dl.lines.length) fieldFrom = steps;
  }
  assert.equal(steps, 82, '50 starfield steps, 30 ride steps, 1 at distance 0, 1 showing the still field');
  assert.equal(fieldFrom, 51, 'the field shows from the first ride step, in the dimmest shade (FieldRide clamps its colour to 6)');
  assert.deepEqual(distances.slice(50, 53), [240, 232, 224]);
  assert.deepEqual(distances.slice(-3), [8, 0, 0]);
  assert.deepEqual([g.hero.lives, g.fieldVisible, g.hero.state], [2, true, HeroPlaying], 'one ship enters the field');
  assert.deepEqual(g.colors[8], [0, 0, 65535], 'level 1 uses the blue field colours');
});

test('wave completion: all Flippers gone, 90-step end timer, 70-step ride, next level with bonus', () => {
  const g = playing({ seed: 12345 });
  runUntil(g, (x) => x.level.totalCount === 0, botInput);
  assert.equal(g.hero.score, 600, 'four Flippers at 150');
  assert.equal(g.phase, 'play');
  const wait = runUntil(g, (x) => x.phase === 'fly');
  assert.equal(wait, 89, 'level 1 end timer of 90 steps, the first of them the step of the last hit');
  assert.equal(g.hero.state, HeroFlying);
  assert.ok(g.events.includes('FlyThru'));
  assert.equal(g.fieldVisible, true, 'the still field stays for the first ride frame');
  g.step();
  g.step();
  assert.equal(g.fieldVisible, false);
  const lives = g.hero.lives;
  const ride = 2 + runUntil(g, (x) => x.phase === 'intro');
  assert.equal(ride, 70, 'fly depth advances 2 per step up to DEPTH + 19');
  assert.deepEqual([g.level.lvNumber, g.level.lvField, g.hero.score], [2, 2, 700], 'level bonus 100, start bonus 0 from level 1');
  assert.equal(g.hero.lives, lives + 1, 'the ship is counted back in until play starts');
  assert.equal(g.message, 'SUPERZAPPER RECHARGE');
  runUntil(g, (x) => x.phase === 'play');
  assert.deepEqual([g.hero.lives, g.level.plSuperZaps, g.message], [lives, 1, '']);
});

test('the level also ends when every remaining Flipper sits on the rim', () => {
  const g = quiet();
  g.level.flCount = 1; g.level.totalCount = 1; g.level.flProb = 0; g.level.boredProb = 0;
  placeFlipper(g, { vertex: 8, depth: 0, direction: 0 });
  g.hero.rawpos = 0; g.hero.lane = 0; g.hero.oldlane = 0;
  const steps = runUntil(g, (x) => x.phase === 'fly', () => input(), 200);
  assert.equal(steps, 90);
});

test('the start bonus is paid once, after the first level cleared', () => {
  const g = playing({ seed: 4, startLevel: 3 });
  assert.equal(g.level.lvStBonus, 2000);
  clearRoster(g);
  runUntil(g, (x) => x.phase === 'intro');
  assert.equal(g.hero.score, 2000 + 100);
  runUntil(g, (x) => x.phase === 'play');
  clearRoster(g);
  for (const sp of g.spikers) sp.top = 120;                 // level 4 starts with short spikes; keep the ride clear
  runUntil(g, (x) => x.phase === 'intro');
  assert.equal(g.hero.score, 2100 + 100, 'only the level bonus the second time');
});

test('three ships, then the field flies away and the game is over', () => {
  const g = playing({ seed: 9 });
  g.level.flProb = 0; g.level.boredProb = 0;
  const livesSeen = [];
  for (let ship = 0; ship < 3; ship++) {
    assert.equal(g.phase, 'play');
    livesSeen.push(g.hero.lives);
    g.hero.lanestat[g.hero.lane] = 1;                       // a Flipper in the ship's lane
    g.step();
    assert.equal(g.hero.state, HeroDropping);
    runUntil(g, (x) => x.hero.state === HeroPlaying || x.phase !== 'play', () => input(), 200);
  }
  assert.deepEqual(livesSeen, [2, 1, 0]);
  assert.equal(g.phase, 'flyout');
  const steps = runUntil(g, (x) => x.phase === 'over', () => input(), 200);
  assert.ok(steps > 20 && steps < 60, 'fly-out length ' + steps);
  assert.equal(g.fieldVisible, false);
  const frame = g.frameCounter;
  g.step(input({ button: true, right: true }));
  assert.equal(g.frameCounter, frame + 1);
  assert.equal(g.phase, 'over');
});

test('a ship lost keeps the level: enemies already destroyed stay destroyed', () => {
  const g = playing({ seed: 21 });
  g.level.flCount = 3; g.level.totalCount = 3;              // one of four already shot
  placeFlipper(g, { vertex: 3, depth: 40 });
  g.hero.lanestat[g.hero.lane] = 1;
  const start = g.frameCounter;
  runUntil(g, (x) => x.hero.state === HeroPlaying && x.hero.dropdepth === 0 && x.frameCounter > start + 40, () => input(), 300);
  assert.deepEqual([g.level.lvNumber, g.level.flCount, g.level.totalCount], [1, 3, 3]);
  assert.equal(g.flippers.every((f) => f.state === INACTIVE), true);
  assert.equal(g.shots.length, 0);
});

test('extra ship at each 20000, at most five spares, six while a level bonus is paid', () => {
  const g = quiet();
  g.hero.score = 19900;
  g.increaseScore(100);
  assert.equal(g.hero.lives, 2, 'the score must pass 20000, not reach it');
  g.increaseScore(150);
  assert.deepEqual([g.hero.lives, g.hero.freeLives], [3, 40000]);
  assert.ok(!g.events.includes('ZZFreeLife'), 'no chime or flash before the first level is cleared');
  g.hero.flags |= 0x10;
  g.increaseScore(45000);
  assert.deepEqual([g.hero.lives, g.hero.freeLives], [4, 80000], 'one ship even when several thresholds are passed at once');
  assert.ok(g.events.includes('ZZFreeLife'));
  assert.equal(g.hero.flags & 1, 1);
  g.hero.lives = MAXLIVES;
  g.increaseScore(FREE_LIFE_SCORE);
  assert.equal(g.hero.lives, MAXLIVES, 'no ship beyond five spares');
  assert.equal(g.hero.freeLives, 100000, 'but the threshold still moves on');
  g.hero.state = HeroFlying;
  g.increaseScore(FREE_LIFE_SCORE);
  assert.equal(g.hero.lives, MAXLIVES + 1, 'allowed during the level-end award, when one ship is counted in');
});

test('the free-ship flash runs through the colour tables for 12 steps and restores the level colours', () => {
  const g = quiet();
  g.hero.flags |= 0x10;
  g.hero.score = 19999;
  g.increaseScore(10);
  const level = JSON.stringify(g.colors);
  let changed = 0;
  for (let i = 0; i < 11; i++) { g.step(); if (JSON.stringify(g.colors) !== level) changed++; }
  assert.ok(changed >= 8, 'colours cycle');
  for (let i = 0; i < 3; i++) g.step();
  assert.equal(JSON.stringify(g.colors), level);
  assert.equal(g.hero.flags & 0xf, 0);
});

test('superzapper: first use clears every Flipper on the field, second use takes one, then nothing', () => {
  const g = quiet();
  g.level.flCount = 6; g.level.totalCount = 6; g.level.flProb = 0; g.level.boredProb = 0;
  for (let i = 0; i < 4; i++) placeFlipper(g, { vertex: 2 + 3 * i, depth: 30 + 20 * i, slot: i });
  g.step(input({ zap: true }));
  assert.equal(g.activeFlippers, 0);
  assert.equal(g.hero.score, 600);
  assert.deepEqual([g.level.plSuperZaps, g.level.flCount], [0, 2]);
  assert.deepEqual(g.colors[8], [65535, 65535, 65535], 'the field flashes white');
  assert.equal(g.explosions.length, 0, 'no shot sparks from a zap');
  g.step();
  assert.deepEqual(g.colors[8], [0, 0, 65535], 'for one step');
  assert.equal(g.hero.superzapping, 0);
  placeFlipper(g, { vertex: 4, depth: 50, slot: 0 });
  placeFlipper(g, { vertex: 9, depth: 70, slot: 1 });
  g.step(input({ zap: true }));
  assert.equal(g.activeFlippers, 1, 'the weak zap destroys one');
  assert.equal(g.level.plSuperZaps, -1);
  g.step(input({ zap: true }));
  assert.equal(g.activeFlippers, 1, 'nothing left to use');
  assert.equal(g.hero.score, 750);
});

test('during the ride the ship still moves and shoots, and shots stop at the receding far end', () => {
  const g = quiet();
  g.level.totalCount = 0;
  runUntil(g, (x) => x.phase === 'fly');
  for (let i = 0; i < 10; i++) g.step(input({ button: true, right: true }));
  assert.ok(g.hero.rawpos > 0);
  assert.ok(g.shots.length > 0);
  for (let i = 0; i < 30; i++) g.step(input({ button: true }));
  const bottom = DEPTH - g.hero.flydepth;
  assert.ok(g.shots.every((s) => s.level <= bottom + 4));
  assert.ok(g.dl.lines.length > 0);
});
