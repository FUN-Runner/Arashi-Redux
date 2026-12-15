import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Game, HeroDead } from '../src/core/game.mjs';
import { createLevelScript, loadLevel } from '../src/core/level.mjs';
import { levelRow } from './fixtures/make-level-table.mjs';
import { data, pilotInput } from './helpers.mjs';

const table = JSON.parse(readFileSync(new URL('./fixtures/script-levels-1-10.json', import.meta.url), 'utf8'));

test('the level table fixture is what its formulas give', () => {
  assert.equal(table.rows.length, 10);
  for (const row of table.rows) assert.deepEqual(row, levelRow(row.level));
});

test('levels 1 to 10: the script parser gives the same values as the hand-worked table', () => {
  const script = createLevelScript(data);
  for (const row of table.rows) {
    const L = loadLevel(script, row.level);
    assert.deepEqual({
      level: L.lvNumber, field: L.lvField, color: L.lvColor, levelBonus: L.lvBonus, startBonus: L.lvStBonus,
      flippers: L.flCount, flipperProb: L.flProb, flipperRot: L.flRot, flipperSpeed: L.flSpeed,
      tankers: L.tk[0].count, tankerProb: L.tk[0].prob, tankerSpeed: L.tk[0].speed,
      spikerTop: L.spTop, spikerProb: L.spProb, spikeStart: L.spStart, spikerSpeed: L.spSpeed,
      endTimer: L.endTimer, boredomCount: L.boredomCount, boredProb: L.boredProb, showSpikesMsg: L.showSpikesMsg,
    }, row, 'level ' + row.level);
    assert.equal(L.totalCount, row.flippers + row.tankers);
    assert.deepEqual(L.omitted, { fuseTankers: 0, pulsarTankers: 0, fuseballs: 0, pulsars: 0 }, 'levels 1 to 10 have their whole original roster');
  }
  assert.deepEqual(table.rows.map((r) => r.tankers), [0, 0, 1, 1, 2, 2, 3, 3, 3, 4]);
  assert.deepEqual(table.rows.map((r) => r.spikeStart), [120, 120, 120, 112, 104, 96, 88, 80, 72, 64]);
  assert.deepEqual(table.rows.map((r) => r.spikerProb > 0), [false, false, false, false, true, true, true, true, true, true]);
});

// Plays levels 3 to 10 with the test pilot. Ships lost are replaced so the run always gets
// through; what is checked is the roster each level sends and the order of events between levels.
function playThrough(seed) {
  const game = new Game(data, { seed, startLevel: 3 }), levels = [], hash = createHash('sha256');
  let cur = null, steps = 0;
  while (game.level.lvNumber <= 10) {
    const phaseBefore = game.phase, levelBefore = game.level.lvNumber;
    if (phaseBefore === 'play' && game.hero.lives < 2) game.hero.lives = 2;
    game.step(pilotInput(game));
    hash.update(JSON.stringify(game.snapshot()));
    assert.ok(++steps < 200000, 'play-through did not finish');
    assert.notEqual(game.phase, 'over');
    if (phaseBefore === 'intro' && game.phase === 'play') {
      cur = { level: game.level.lvNumber, field: game.level.lvField, flippers: game.level.flCount, tankers: game.level.tk[0].count,
        spikeTops: [...new Set(game.spikers.slice(0, game.grid.numsegs).map((s) => s.top))], lanes: game.grid.numsegs, wraps: game.grid.wraps,
        flipperKills: 0, tankerHits: 0, spikersShot: 0, shipsLost: 0, spikeDeaths: 0, message: 0, rides: 0, rideSteps: 0, clearedByKills: false, steps: 0 };
      levels.push(cur);
    }
    if (!cur) continue;
    cur.steps++;
    for (const e of game.events) {
      if (e === 'Swoosh') cur.flipperKills++;
      if (e === 'Zroom') cur.tankerHits++;
      if (e === 'Dziung') cur.spikersShot++;
      if (e === 'FallYell' || e === 'PhazerOut') cur.shipsLost++;
      if (e === 'FallZap') { cur.shipsLost++; cur.spikeDeaths++; }
      if (e === 'FlyThru') cur.rides++;
    }
    if (phaseBefore === 'play' && game.phase !== 'play' && game.hero.state !== HeroDead && cur.rides === 0) cur.clearedByKills = game.level.flCount === 0;
    if (game.phase === 'spikemsg') cur.message++;
    if (phaseBefore === 'fly') cur.rideSteps++;
    if (game.level.lvNumber !== levelBefore) cur = null;
  }
  return { levels, steps, digest: hash.digest('hex'), score: game.hero.score };
}

test('levels 3 to 10 play through in order with the roster the script owes', () => {
  const run = playThrough(2026);
  assert.deepEqual(run.levels.map((l) => l.level), [3, 4, 5, 6, 7, 8, 9, 10]);
  for (const l of run.levels) {
    const row = table.rows[l.level - 1];
    assert.deepEqual([l.field, l.flippers, l.tankers], [row.field, row.flippers, row.tankers], 'level ' + l.level + ' roster');
    assert.deepEqual(l.spikeTops, [row.spikeStart], 'level ' + l.level + ' spikes as laid by the script');
    assert.ok(l.tankerHits <= row.tankers, 'no more Tankers than owed on level ' + l.level);
    assert.ok(l.flipperKills <= row.flippers + 2 * row.tankers, 'no more Flippers than owed on level ' + l.level);
    if (l.clearedByKills) assert.equal(l.flipperKills, row.flippers + 2 * row.tankers, 'every Flipper owed appeared on level ' + l.level);
    assert.equal(l.message > 0, row.showSpikesMsg === 1, 'spike warning on level ' + l.level);
    if (row.showSpikesMsg) assert.equal(l.message % 41, 0);
    assert.equal(l.rides, 1 + l.spikeDeaths, 'one ride, plus one more for each ship lost on a spike (level ' + l.level + ')');
    if (l.spikeDeaths === 0) assert.equal(l.rideSteps, 70, 'ride length on level ' + l.level);
  }
  assert.ok(run.levels.some((l) => l.clearedByKills), 'at least one level was cleared by destroying everything');
  assert.ok(run.levels.filter((l) => l.level >= 5).some((l) => l.spikersShot > 0), 'Spikers appeared and were shot from level 5');
  assert.deepEqual(run.levels.filter((l) => !l.wraps).map((l) => l.level), [8, 9, 10], 'fields 8 to 10 are open');
});

test('the levels 3 to 10 play-through is deterministic', () => {
  const a = playThrough(99), b = playThrough(99), c = playThrough(100);
  assert.equal(a.digest, b.digest);
  assert.deepEqual([a.steps, a.score], [b.steps, b.score]);
  assert.notEqual(a.digest, c.digest);
});
