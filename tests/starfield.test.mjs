import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.mjs';
import { DEPTH } from '../src/core/grid.mjs';
import { data, playing, clearRoster, input, runUntil } from './helpers.mjs';

const stepOps = (plan) => plan.filter((op) => op === 'starstep' || op === 'starsout').length;

test('the starfield takes the steps CreateFit and MakeSpots take: 51 on 16 lanes, 48 on 15', () => {
  for (const [level, lanes, starSteps, intro] of [[1, 16, 51, 83], [6, 15, 48, 80], [8, 15, 48, 80]]) {
    const g = new Game(data, { seed: 2, startLevel: level });
    assert.equal(g.grid.numsegs, lanes);
    assert.equal(stepOps(g.introPlan), starSteps, 'level ' + level);
    let steps = 0;
    while (g.phase === 'intro') { g.step(); steps++; }
    assert.equal(steps, intro, 'level ' + level + ': starfield + 30 ride steps + 2');
    assert.equal(g.frameCounter, intro, 'every intro step is an animation step');
  }
});

test('stars: two new ones per step at the far distance, moving 5 closer per step, never more than 75', () => {
  const g = new Game(data, { seed: 3 });
  g.step();
  assert.equal(g.megaStars.length, 2);
  assert.ok(g.megaStars.every((s) => s.z === DEPTH + 20 - 5), 'fed at 140, moved once');
  assert.equal(g.dl.spots.length, 0, 'at 140 they are drawn in colour 7, which shows nothing');
  g.step();
  assert.equal(g.megaStars.length, 4);
  assert.ok(g.dl.spots.length > 0, 'one step closer they show, dimmest first');
  let maxStars = 0;
  const colours = new Set();
  for (let i = 0; i < 49; i++) {
    g.step();
    maxStars = Math.max(maxStars, g.megaStars.length);
    for (let k = 2; k < g.dl.spots.length; k += 3) colours.add(g.dl.spots[k]);
    assert.equal(g.dl.lines.length, 0, 'no field during the starfield');
  }
  assert.ok(maxStars <= 75 && maxStars > 40, 'stars on screen: ' + maxStars);
  assert.ok([...colours].every((c) => c >= 0 && c <= 6));
  assert.ok(colours.has(0) && colours.has(6), 'from the dimmest to the brightest shade of the field colour');
  assert.ok(g.megaStars.every((s) => s.z >= 5 && s.z <= DEPTH + 20), 'a star moved to 5 is removed on the next pass');
});

test('stars use only the second generator; the game generator is untouched until play is set up', () => {
  const g = new Game(data, { seed: 4 }), seed = g.rng.seed;
  for (let i = 0; i < 82; i++) g.step();
  assert.equal(g.rng.seed, seed);
  assert.notEqual(g.fastRng.seed, new Game(data, { seed: 4 }).fastRng.seed);
});

test('"Superzapper Recharge" shows during the first 36 starfield steps and is gone before the field', () => {
  const g = playing({ seed: 6 });
  clearRoster(g);
  runUntil(g, (x) => x.phase === 'intro', () => input(), 400);
  let shown = 0, steps = 0;
  while (g.phase === 'intro') { g.step(); steps++; if (g.message) shown++; }   // what each step shows
  assert.equal(steps, 83);
  assert.equal(shown, 16 + 16 + 3 + 1, 'two passes over the shape, the lane tables, and one more step');
});

test('the star centre swings to the new field\'s offset over 32 steps and carries over to the next field', () => {
  const g = new Game(data, { seed: 7 });               // level 1: field 1 has a vertical offset
  for (let i = 0; i < 16; i++) g.step();
  assert.deepEqual(g.newStarTwist, [0, 0], 'still the previous (none) during the first pass');
  g.step();
  assert.deepEqual(g.newStarTwist, [g.grid.outline.xoff, g.grid.outline.yoff]);
  const path = [];
  for (let i = 0; i < 34; i++) { g.step(); path.push(g.starTwist[1]); }
  assert.equal(path[30], g.grid.outline.yoff, 'reached after 32 swings');
  assert.ok(path.slice(0, 30).every((v, i, a) => i === 0 || Math.abs(v) >= Math.abs(a[i - 1])), 'moving steadily');
  const twist = g.newStarTwist.slice();
  clearRoster(g);
  while (g.phase === 'intro') g.step();
  runUntil(g, (x) => x.phase === 'intro', () => input(), 400);
  assert.deepEqual(g.oldStarTwist, twist, 'level 2 starts from level 1\'s centre');
  assert.deepEqual(g.starTwist, [0, 0], 'OpenStars puts the current centre back to 0');
});

test('stars keep moving while the field rides in and are gone when play starts', () => {
  const g = new Game(data, { seed: 8 });
  for (let i = 0; i < 51; i++) g.step();
  assert.ok(g.megaStars.length > 0);
  g.step();
  assert.ok(g.dl.lines.length > 0 && g.dl.spots.length > 0, 'field and stars together');
  while (g.phase === 'intro') g.step();
  assert.equal(g.megaStars.length, 0);
});

test('a doomsday restart builds its new field behind the starfield too', () => {
  const g = playing({ seed: 12, startLevel: 97 });
  g.hero.lanestat[g.hero.lane] = 1;
  runUntil(g, (x) => x.phase === 'intro', () => input(), 300);
  assert.equal(stepOps(g.introPlan), g.grid.numsegs === 16 ? 51 : 48);
});
