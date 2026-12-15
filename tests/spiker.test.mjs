import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, HeroPlaying, HeroFlying, HeroDisintegrating, HeroPostMortem, PlasMask, SpikeMask, SPIKE_MESSAGE_STEPS } from '../src/core/game.mjs';
import { DEPTH } from '../src/core/grid.mjs';
import { data, playing, quiet, clearRoster, input, runUntil } from './helpers.mjs';

const still = (opts = {}) => {                           // level 5 with nothing arriving by itself
  const g = playing({ startLevel: 5, seed: 6, ...opts });
  g.level.flProb = 0; g.level.boredProb = 0; g.level.tk[0].prob = 0; g.level.spProb = 0;
  g.level.totalCount = 99;
  return g;
};
const ball = (sp) => sp.ballF >> 16, plasma = (sp) => sp.plasmaF >> 16;

test('spikes are laid once per level from the script: none on level 3, short ones from level 4', () => {
  assert.ok(playing({ startLevel: 3 }).spikers.slice(0, 16).every((s) => s.top === 120));
  const l4 = playing({ startLevel: 4 });
  assert.ok(l4.spikers.slice(0, 16).every((s) => s.top === 112 && s.direction === 0 && plasma(s) === DEPTH + 1));
  assert.equal(l4.level.spStart, -1, 'used up');
  assert.equal(l4.level.spProb, 0, 'level 4 has spikes but no Spikers yet');
  const scene = l4.staticScene();
  assert.equal(scene.lines.length / 5, 16 * 3 + 16 + 2 * 8, 'field, 16 spikes, two spare ships of 8 lines');
  assert.equal(scene.lines.filter((v, i) => i % 5 === 4 && v === 7).length, 16 + 16, 'spikes are drawn in the first background colour');
  l4.spikers[3].top = 100;
  l4.hero.lanestat[l4.hero.lane] = 1;                    // lose a ship
  const start = l4.frameCounter;
  runUntil(l4, (x) => x.hero.state === HeroPlaying && x.hero.dropdepth === 0 && x.frameCounter > start + 60, () => input(), 300);
  assert.equal(l4.spikers[3].top, 100, 'a new ship does not restore the spikes');
  assert.equal(l4.spikers[5].top, 112);
});

test('every idle lane rolls the Spiker dice on every step, even where the chance is zero', () => {
  const g = playing({ seed: 3 });                         // level 1: no Spikers possible
  assert.equal(g.level.spProb, 0);
  g.level.flProb = 0; g.level.boredProb = 0;
  let rolls = 0;
  const original = g.rng.posRandom.bind(g.rng);
  g.rng.posRandom = () => { rolls++; return original(); };
  g.step();
  assert.equal(rolls, 16 + 1, '16 lanes, plus the one roll for a new Flipper');
  rolls = 0;
  g.level.flCount = 0;
  g.step();
  assert.equal(rolls, 16);
});

test('a Spiker climbs, lays its spike, turns at depth 12, returns and vanishes; plasma flies ahead', () => {
  const g = still();
  for (const s of g.spikers) s.top = DEPTH;
  g.spikerDice = () => 0;                                 // lane 0 rolls a Spiker at once
  g.level.spProb = 1;
  g.step();
  g.level.spProb = 0;
  const sp = g.spikers[0];
  assert.equal(sp.direction, -g.level.spSpeed);
  assert.equal(ball(sp), DEPTH);
  assert.equal(plasma(sp), DEPTH - 5, 'a plasma bolt leaves with it, 5 depth units per step');
  g.step();
  assert.equal(sp.ballF, (DEPTH << 16) - g.level.spSpeed);
  assert.equal(sp.top, ball(sp), 'the spike grows right behind the Spiker');
  const depths = [];
  let sawPlasmaEnd = false, steps = 0;
  while (sp.direction) {
    g.hero.lanestat.fill(0);                              // keep the ship alive
    g.step(); steps++;
    depths.push(ball(sp));
    if (plasma(sp) === DEPTH + 1) sawPlasmaEnd = true;
    assert.ok(steps < 400);
  }
  assert.ok(Math.min(...depths) <= 12 && Math.min(...depths) >= 10, 'turns at the top line (depth 12): ' + Math.min(...depths));
  assert.equal(sp.top, Math.min(...depths), 'the spike keeps the highest point reached');
  assert.ok(ball(sp) >= DEPTH, 'back at the far end');
  assert.ok(sawPlasmaEnd);
  assert.ok(steps > 150 && steps < 230, 'about 108 units up and 108 down at 1.125 per step: ' + steps);
});

test('plasma kills a ship in its lane within 5 units of the rim: two bursts, then the usual wait', () => {
  const g = still();
  g.hero.rawpos = 8 * 4; g.hero.lane = 4; g.hero.oldlane = 4;
  g.spikers[4].plasmaF = 14 << 16;
  g.step();                                               // plasma 9
  assert.equal(g.hero.lanestat[4] & PlasMask, 0);
  g.step();                                               // plasma 4: in range
  assert.equal(g.hero.lanestat[4] & PlasMask, PlasMask);
  g.step();
  assert.equal(g.hero.state, HeroDisintegrating);
  assert.ok(g.events.includes('PhazerOut'));
  assert.equal(g.cracks.length, 16);
  assert.ok(g.events.includes('Whiz') || plasma(g.spikers[4]) < 0 || plasma(g.spikers[4]) === DEPTH + 1);
  g.step();                                               // the 2-step timer started on the step of the hit
  assert.equal(g.hero.state, HeroPostMortem);
  assert.equal(g.hero.timer, 60);
  assert.equal(g.cracks.length, 32, 'the second burst');
  const lives = g.hero.lives;
  runUntil(g, (x) => x.hero.state === HeroPlaying, () => input(), 100);
  assert.equal(g.hero.lives, lives - 1);
  const away = still();
  away.hero.rawpos = 8 * 9; away.hero.lane = 9; away.hero.oldlane = 9;
  away.spikers[4].plasmaF = 14 << 16;
  for (let i = 0; i < 6; i++) away.step();
  assert.equal(away.hero.state, HeroPlaying, 'plasma in another lane passes harmlessly');
  assert.equal(plasma(away.spikers[4]), DEPTH + 1);
});

test('shots: 1 point and 3 units off a spike, 50 for the Spiker, 200 for plasma', () => {
  const g = still();
  for (const s of g.spikers) s.top = DEPTH;
  const sp = g.spikers[2];
  sp.top = 60;
  g.shots.push({ lane: 2, level: 57 });                   // moves to 61: past the top
  g.step();
  assert.deepEqual([g.hero.score, sp.top, g.shots.length], [1, 63, 0]);
  sp.top = 118;
  g.shots.push({ lane: 2, level: 116 });
  g.step();
  assert.equal(sp.top, DEPTH + 999, 'shot away completely');
  assert.equal(g.hero.score, 2);
  g.shots.push({ lane: 2, level: 100 });
  for (let i = 0; i < 6; i++) g.step();
  assert.deepEqual([g.hero.score, g.shots.length], [2, 0], 'nothing left to hit; the shot leaves at the far end');

  const k = still();
  for (const s of k.spikers) s.top = DEPTH;
  const s2 = k.spikers[7];
  s2.direction = -k.level.spSpeed; s2.ballF = 80 << 16; s2.top = 80;
  k.shots.push({ lane: 7, level: 76 });
  k.step();
  assert.equal(s2.direction, 0, 'Spiker destroyed');
  assert.equal(k.hero.score, 51, 'spike 1 + Spiker 50');
  assert.ok(k.events.includes('Dziung'));
  assert.equal(k.explosions.length >= 1, true);

  const p = still();
  for (const s of p.spikers) s.top = DEPTH;
  p.spikers[5].plasmaF = 70 << 16;
  p.shots.push({ lane: 5, level: 64 });
  p.step();                                               // shot 68, plasma 65: the shot is beyond it
  assert.equal(plasma(p.spikers[5]), DEPTH + 1);
  assert.deepEqual([p.hero.score, p.shots.length], [200, 0]);
});

test('the superzapper destroys every Spiker and plasma bolt but leaves the spikes', () => {
  const g = still();
  for (const i of [1, 6, 11]) { const s = g.spikers[i]; s.direction = -g.level.spSpeed; s.ballF = 50 << 16; s.top = 50; }
  g.spikers[3].plasmaF = 90 << 16;
  g.step(input({ zap: true }));
  assert.ok([1, 6, 11].every((i) => g.spikers[i].direction === 0));
  assert.equal(plasma(g.spikers[3]), DEPTH + 1);
  assert.equal(g.hero.score, 3 * 50 + 200);
  assert.ok([1, 6, 11].every((i) => g.spikers[i].top <= 50));
});

test('"Avoid Spikes" is shown for 41 steps before the ride on levels 4 to 8 only', () => {
  for (const [level, shown] of [[3, false], [4, true], [8, true], [9, false]]) {
    const g = playing({ startLevel: level, seed: 2 });
    clearRoster(g);
    for (const s of g.spikers) s.top = DEPTH;
    runUntil(g, (x) => x.phase !== 'play', () => input(), 200);
    if (!shown) { assert.equal(g.phase, 'fly', 'level ' + level); continue; }
    assert.equal(g.phase, 'spikemsg', 'level ' + level);
    assert.equal(g.message, 'AVOID SPIKES');
    assert.deepEqual([g.staticScene().message.scale, g.staticScene().message.y], [8, 238]);
    assert.equal(g.hero.state, HeroFlying);
    const raw = g.hero.rawpos;
    let steps = 0, fired = false;
    while (g.phase === 'spikemsg') { g.step(input({ right: true, button: true })); steps++; if (g.shots.length) fired = true; }
    assert.equal(steps, SPIKE_MESSAGE_STEPS);
    assert.ok(g.hero.rawpos !== raw && fired, 'the ship still moves and fires meanwhile');
    assert.deepEqual([g.phase, g.message], ['fly', '']);
    assert.ok(g.events.includes('FlyThru'));
  }
});

test('riding into a spike loses the ship; the level comes back empty with its spikes; the bonus waits', () => {
  const g = playing({ startLevel: 9, seed: 5 });
  clearRoster(g);
  for (const s of g.spikers) s.top = DEPTH;
  g.hero.rawpos = 8 * 5; g.hero.lane = 5; g.hero.oldlane = 5;
  g.spikers[5].top = 40;
  const score = g.hero.score, lives = g.hero.lives;
  runUntil(g, (x) => x.phase === 'fly', () => input(), 200);
  let hitDepth = -1;
  while (g.phase === 'fly' && g.hero.state === HeroFlying) { g.step(); if (g.hero.state !== HeroFlying) hitDepth = g.hero.flydepth - 2; }
  assert.equal(hitDepth, 40, 'at the fly depth equal to the spike top');
  assert.equal(g.hero.state, HeroPostMortem);
  assert.equal(g.cracks.length, 2, 'the ship splits in two halves');
  assert.ok(g.events.includes('FallZap'));
  runUntil(g, (x) => x.phase === 'play', () => input(), 400);
  assert.deepEqual([g.level.lvNumber, g.hero.lives, g.hero.score], [9, lives - 1, score], 'same level, one ship fewer, no bonus yet');
  assert.deepEqual([g.level.totalCount, g.level.flCount, g.level.tk[0].count], [0, 0, 0], 'nothing left to shoot');
  assert.equal(g.spikers[5].top, 40, 'the spike is still there');
  assert.equal(g.fieldVisible, true);
  assert.deepEqual(g.colors, g.levelClot());
  assert.equal(g.hero.state, HeroPlaying);
  // Second try from a clear lane: through to level 10, bonus paid then.
  g.hero.rawpos = 8 * 9; g.hero.lane = 9; g.hero.oldlane = 9;
  g.level.spProb = 0;
  runUntil(g, (x) => x.level.lvNumber === 10, () => input(), 400);
  assert.equal(g.hero.score, score + g.level.lvBonus + 13000, 'level bonus and the level 9 start bonus');
});

test('a spike can be dodged or shot down during the ride', () => {
  const dodge = playing({ startLevel: 9, seed: 5 });
  clearRoster(dodge);
  for (const s of dodge.spikers) s.top = DEPTH;
  dodge.hero.rawpos = 8 * 5; dodge.hero.lane = 5; dodge.hero.oldlane = 5;
  dodge.spikers[5].top = 60;
  runUntil(dodge, (x) => x.phase === 'fly', () => input(), 200);
  runUntil(dodge, (x) => x.level.lvNumber === 10, () => input({ right: true }), 200);
  assert.equal(dodge.hero.lives, 3, 'moved out of the lane in time');

  const shoot = playing({ startLevel: 9, seed: 5 });
  clearRoster(shoot);
  for (const s of shoot.spikers) s.top = DEPTH;
  shoot.hero.rawpos = 8 * 5; shoot.hero.lane = 5; shoot.hero.oldlane = 5;
  shoot.spikers[5].top = 112;                             // a short spike: three hits remove it
  runUntil(shoot, (x) => x.phase === 'fly', () => input(), 200);
  const score = shoot.hero.score;
  runUntil(shoot, (x) => x.level.lvNumber === 10, () => input({ button: true }), 200);
  assert.equal(shoot.hero.lives, 3);
  assert.equal(shoot.hero.score - score - shoot.level.lvBonus - 13000, 3, 'three 1-point hits');
});

test('spikes mark every lane they have reached, and crossing such a lane is fatal too', () => {
  const g = playing({ startLevel: 9, seed: 5 });
  clearRoster(g);
  for (const s of g.spikers) s.top = DEPTH;
  g.hero.rawpos = 8 * 2; g.hero.lane = 2; g.hero.oldlane = 2;
  g.spikers[4].top = 20;
  runUntil(g, (x) => x.phase === 'fly' && x.hero.flydepth >= 30, () => input(), 300);
  assert.equal(g.hero.state, HeroFlying);
  g.step();
  assert.equal(g.hero.lanestat[4], 0, 'marks are consumed by the ship update of the same step');
  g.flySpikes(g.flySpike);
  assert.equal(g.hero.lanestat[4] & SpikeMask, SpikeMask);
  g.step(input({ mx: 48 }));                              // three lanes to the right: 12 substeps now,
  assert.deepEqual([g.hero.state, g.hero.lane], [HeroFlying, 3]);
  g.step();                                               // the rest carried into the next step, through lane 4
  assert.equal(g.hero.state, HeroPostMortem);
  assert.equal(g.hero.lane, 4, 'stopped in the lane with the spike');
});

test('the last ship lost on a spike ends the game', () => {
  const g = playing({ startLevel: 9, seed: 5 });
  clearRoster(g);
  for (const s of g.spikers) s.top = 10;
  g.hero.lives = 0;
  runUntil(g, (x) => x.phase === 'over', () => input(), 600);
  assert.equal(g.hero.lives, 0);
  assert.equal(g.fieldVisible, false);
});

test('a Spiker caught on the first ride step can still be shot; after that they are gone', () => {
  const g = still({ startLevel: 9 });
  clearRoster(g);
  g.level.totalCount = 0;
  for (const s of g.spikers) s.top = DEPTH;
  const sp = g.spikers[g.hero.lane];
  runUntil(g, (x) => x.phase === 'fly', () => input(), 200);
  sp.direction = -g.level.spSpeed; sp.ballF = 30 << 16; sp.top = 30;
  g.step(); g.step();
  assert.equal(sp.direction, 0, 'RedrawSpikes stops every Spiker when the still field is erased');
  assert.ok(new Game(data, { seed: 1 }).spikers.length === 32);
});
