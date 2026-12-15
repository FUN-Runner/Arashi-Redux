import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, SavedGameStartMask, HeroDead } from '../src/core/game.mjs';
import { data, playing, clearRoster, input, runUntil } from './helpers.mjs';

test('quitting ends the game at once, without the fly-out, and records progress', () => {
  const g = playing({ startLevel: 7 });
  g.quit();
  assert.deepEqual([g.phase, g.hero.state, g.hero.lives, g.highestLastLevel], ['over', HeroDead, 0, 6]);
});

test('Arcade progress: the highest level completed when a game ends', () => {
  const g = playing({ seed: 3 });
  clearRoster(g);
  runUntil(g, (x) => x.level.lvNumber === 2 && x.phase === 'play', () => input(), 400);
  g.hero.lives = 0;
  g.hero.lanestat[g.hero.lane] = 1;
  runUntil(g, (x) => x.phase === 'over', () => input(), 500);
  assert.equal(g.highestLastLevel, 1);
});

test('score to beat: hidden until entry 50 is passed, then climbs the table; "HI" above the top', () => {
  const table = data.scoreTables.arcade.map((e, i) => ({ score: e.score, name: i ? 'P' + String(i).padStart(2, '0') + '  ' : e.name }));
  const g = playing({ scoreTable: table });
  assert.equal(g.scoreToBeat, null);
  g.increaseScore(table[50].score);
  assert.equal(g.scoreToBeat, null, 'equal is not past');
  g.increaseScore(1);
  const s = g.scoreToBeat;
  assert.ok(s && s.score > g.hero.score && s.rank.endsWith('-'));
  assert.equal(s.score, table[g.scoretoBeatIndex].score);
  assert.equal(s.name, table[g.scoretoBeatIndex].name.slice(0, 5));
  g.increaseScore(10000000);
  assert.deepEqual([g.scoreToBeat.rank, g.scoreToBeat.name, g.scoreToBeat.score, g.scoretoBeatIndex], ['HI-', 'SCORE', g.hero.score, 1]);
  const scene = g.staticScene().scoreToBeat;
  assert.deepEqual([scene.x, scene.y, scene.textScale, scene.scoreX, scene.scoreY, scene.scoreScale], [567, 12, 2, 630, 29, 4]);
});

test('Practice mode shows enemies left and enemies on the edge; Arcade does not', () => {
  const p = playing({ restart: 1 });
  p.step();
  const c = p.staticScene().counters;
  assert.equal(c.length, 2);
  assert.deepEqual([c[0].value, c[1].value, c[0].x, c[0].y, c[1].y, c[0].scale], [p.level.totalCount, p.level.edgeCount, 630, 60, 80, 5]);
  const a = playing();
  a.step();
  assert.deepEqual(a.staticScene().counters, []);
  assert.equal(p.scoreTable[10].score, data.scoreTables.practice[10].score, 'Practice uses its own table');
});

test('a saved game resumes on its level with its score, ships, extra-ship threshold and flags', () => {
  const g = playing({ seed: 4, startLevel: 6 });
  g.increaseScore(4321);
  g.level.plSuperZaps = 0;
  const rec = g.saveRecord();
  assert.deepEqual(rec, { lvnum: 6, doomsday: 0, score: g.hero.score, lives: g.hero.lives, freelives: g.hero.freeLives, restart: 0, flags: g.hero.flags, numZaps: 0 });
  const r = new Game(data, { seed: 9, savedGame: { ...rec, flags: 0x10 } });
  assert.equal(r.level.lvNumber, 6);
  assert.equal(r.hero.score, rec.score);
  assert.equal(r.hero.lives, rec.lives + 1, 'one ship counted in during the intro, as at every level start');
  assert.ok(r.hero.flags & SavedGameStartMask);
  assert.equal(r.level.plSuperZaps, 1, 'not a doomsday level: the superzapper is recharged');
  while (r.phase !== 'play') r.step();
  assert.equal(r.hero.lives, rec.lives);
  clearRoster(r);
  for (const s of r.spikers) s.top = 120;                   // level 6 has spikes in every lane; keep the ride clear
  runUntil(r, (x) => x.level.lvNumber === 7, () => input(), 600);
  assert.equal(r.hero.score, rec.score + r.level.lvBonus, 'start bonus already given (flag 0x10): only the level bonus');
});

test('a saved game on a doomsday level keeps its superzappers', () => {
  const r = new Game(data, { seed: 2, savedGame: { lvnum: 100, doomsday: 1, score: 500000, lives: 3, freelives: 520000, restart: 0, flags: 0x10, numZaps: -1 } });
  assert.equal(r.level.plSuperZaps, -1);
  assert.equal(r.hero.flags & SavedGameStartMask, 0, 'the saved-game mark is cleared on a doomsday level');
});
