import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Game, HeroDead, HeroPlaying } from '../src/core/game.mjs';
import { DEPTH } from '../src/core/grid.mjs';
import { createLevelScript, loadLevel } from '../src/core/level.mjs';
import { laterRow } from './fixtures/make-level-table-11-48.mjs';
import { data, playing, clearRoster, input, runUntil, pilotInput } from './helpers.mjs';

const table = JSON.parse(readFileSync(new URL('./fixtures/script-levels-11-48.json', import.meta.url), 'utf8'));

test('the level table fixture is what its formulas give', () => {
  assert.equal(table.rows.length, 41);
  for (const row of table.rows) assert.deepEqual(row, laterRow(row.level));
});

test('levels 11 to 48 and 96 to 98: the script parser gives the same roster as the hand-worked table', () => {
  const script = createLevelScript(data);
  for (const row of table.rows) {
    const L = loadLevel(script, row.level);
    assert.deepEqual({
      level: L.lvNumber, field: L.lvField, pulsars: L.puCount, pulsarProb: L.puProb, pulsarRot: L.puRot, pulsarSpeed: L.puSpeed,
      pulsarTime: L.puTime, fuseballs: L.fuCount, fuseProb: L.fuProb, fuseWarpP: L.fuWarpP, fusePlayerPlus: L.fuPlayerPlus,
      flipTankers: L.tk[0].count, fuseTankers: L.tk[1].count, pulsarTankers: L.tk[2].count, flippers: L.flCount,
      total: L.totalCount, doomsday: L.doomsday,
    }, row, 'level ' + row.level);
  }
});

test('where each enemy first appears, from the script', () => {
  const script = createLevelScript(data), first = {};
  for (let n = 1; n <= 96; n++) {
    const L = loadLevel(script, n);
    for (const [k, v] of [['fuseballs', L.fuCount], ['pulsars', L.puCount], ['fuseTankers', L.tk[1].count], ['pulsarTankers', L.tk[2].count], ['flipTankers', L.tk[0].count], ['spikers', L.spProb]]) {
      if (v > 0 && !(k in first)) first[k] = n;
    }
  }
  assert.deepEqual(first, { flipTankers: 3, spikers: 5, fuseballs: 11, pulsars: 17, fuseTankers: 33, pulsarTankers: 40 });
  assert.deepEqual([17, 18, 19].map((n) => loadLevel(script, n).fuCount), [0, 0, 3], 'no Fuseballs on levels 17 and 18');
});

test('doomsday levels: from 97 the field is drawn at random', () => {
  const fields = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const g = new Game(data, { seed, startLevel: 97 });
    assert.equal(g.level.doomsday, 1);
    assert.ok(g.level.lvField >= 1 && g.level.lvField <= 16);
    fields.add(g.level.lvField);
  }
  assert.ok(fields.size >= 10, 'many different fields: ' + fields.size);
  assert.equal(new Game(data, { seed: 1, startLevel: 96 }).level.lvField, 16, 'level 96 still follows the cycle');
});

test('a ship lost on a doomsday level restarts it: new field, next level\'s roster, same number, zaps kept', () => {
  const g = playing({ seed: 12, startLevel: 97 });
  const lives = g.hero.lives, seedBefore = g.rng.seed;
  g.level.plSuperZaps = 0;
  g.spikers[3].top = 30;
  g.hero.lanestat[g.hero.lane] = 1;                        // caught
  runUntil(g, (x) => x.phase === 'intro', () => input(), 300);
  assert.notEqual(g.rng.seed, seedBefore);
  assert.equal(g.level.lvNumber, 97, 'the number shown stays 97');
  assert.equal(g.level.lvNext, 98);
  assert.equal(g.level.plSuperZaps, 0, 'superzappers left are kept');
  const l98 = loadLevel(createLevelScript(data), 98);
  assert.deepEqual([g.level.flCount, g.level.fuCount, g.level.puCount, g.level.tk.map((t) => t.count).join()], [l98.flCount, l98.fuCount, l98.puCount, l98.tk.map((t) => t.count).join()], 'the values are level 98\'s');
  assert.equal(g.message, '', 'no "Superzapper Recharge" on the restart');
  runUntil(g, (x) => x.phase === 'play', () => input(), 300);
  assert.equal(g.hero.lives, lives - 1);
  assert.equal(g.hero.state, HeroPlaying);
  assert.ok(g.spikers.slice(0, g.grid.numsegs).every((s) => s.top === l98.spStart || l98.spStart >= DEPTH), 'spikes laid again');
  assert.equal(g.grid.numsegs, data.shapes[g.level.lvField].ang.length, 'the field rebuilt from the new random draw');
});

test('the last ship lost on a doomsday level ends the game', () => {
  const g = playing({ seed: 12, startLevel: 97 });
  g.hero.lives = 0;
  g.hero.lanestat[g.hero.lane] = 1;
  runUntil(g, (x) => x.phase === 'over', () => input(), 400);
  assert.equal(g.level.lvNumber, 97);
});

// Plays levels 11 to 20 with the test pilot. Ships lost are replaced so the run gets through.
function playThrough(seed, from = 11, to = 20) {
  const game = new Game(data, { seed, startLevel: from }), levels = [], hash = createHash('sha256');
  let cur = null, steps = 0;
  while (game.level.lvNumber <= to) {
    const phaseBefore = game.phase, levelBefore = game.level.lvNumber;
    if (phaseBefore === 'play' && game.hero.lives < 2) game.hero.lives = 2;
    game.step(pilotInput(game));
    hash.update(JSON.stringify(game.snapshot()));
    assert.ok(++steps < 300000, 'play-through did not finish');
    assert.notEqual(game.phase, 'over');
    if (phaseBefore === 'intro' && game.phase === 'play' && (!cur || cur.level !== game.level.lvNumber)) {
      const L = game.level;
      cur = { level: L.lvNumber, owed: { fl: L.flCount, fu: L.fuCount, pu: L.puCount, tk: L.tk.map((t) => t.count) }, kills: {}, maxFuse: 0, maxPuls: 0 };
      levels.push(cur);
    }
    if (!cur) continue;
    for (const e of game.events) cur.kills[e] = (cur.kills[e] || 0) + 1;
    cur.maxFuse = Math.max(cur.maxFuse, game.numBalls);
    cur.maxPuls = Math.max(cur.maxPuls, game.activePulsars);
    if (game.level.lvNumber !== levelBefore) cur = null;
  }
  return { levels, steps, digest: hash.digest('hex'), score: game.hero.score };
}

test('levels 11 to 20 play through in order with Fuseballs and Pulsars where the script puts them', () => {
  const run = playThrough(2027);
  assert.deepEqual(run.levels.map((l) => l.level), [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  for (const l of run.levels) {
    const row = table.rows.find((r) => r.level === l.level);
    assert.deepEqual([l.owed.fl, l.owed.fu, l.owed.pu], [row.flippers, row.fuseballs, row.pulsars], 'roster of level ' + l.level);
    assert.equal(l.maxFuse > 0, row.fuseballs > 0, 'Fuseballs on level ' + l.level);
    assert.equal(l.maxPuls > 0, row.pulsars > 0, 'Pulsars on level ' + l.level);
    assert.ok((l.kills.Blow || 0) <= row.fuseballs + 2 * row.fuseTankers + 10, 'Fuseball kills bounded on level ' + l.level);
  }
  assert.ok(run.levels.some((l) => (l.kills.Splitter || 0) > 0), 'Pulsars were shot');
  assert.ok(run.levels.some((l) => (l.kills.Blow || 0) > 0), 'Fuseballs were shot');
});

test('the levels 11 to 20 play-through is deterministic', () => {
  const a = playThrough(55, 11, 14), b = playThrough(55, 11, 14), c = playThrough(56, 11, 14);
  assert.equal(a.digest, b.digest);
  assert.deepEqual([a.steps, a.score], [b.steps, b.score]);
  assert.notEqual(a.digest, c.digest);
});

test('levels 33 and 40 play through with Fuseball and Pulsar Tankers splitting', () => {
  for (const lv of [33, 40]) {
    const g = new Game(data, { seed: lv, startLevel: lv });
    let fuseSplits = 0, pulsSplits = 0, steps = 0;
    while (g.level.lvNumber === lv) {
      if (g.phase === 'play' && g.hero.lives < 2) g.hero.lives = 2;
      const before = [g.level.fuCount, g.level.puCount, g.level.tk[1].count, g.level.tk[2].count];
      g.step(pilotInput(g));
      if (g.level.tk[1].count < before[2] && g.level.fuCount >= before[0] + 1) fuseSplits++;
      if (g.level.tk[2].count < before[3] && g.level.puCount >= before[1] + 1) pulsSplits++;
      assert.ok(++steps < 100000);
      assert.notEqual(g.phase, 'over');
    }
    assert.ok(fuseSplits > 0, 'level ' + lv + ': a Fuseball Tanker split');
    if (lv === 40) assert.ok(pulsSplits > 0, 'level 40: a Pulsar Tanker split');
  }
});
