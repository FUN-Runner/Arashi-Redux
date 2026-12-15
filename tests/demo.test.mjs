import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, HeroPlaying, HeroFlying } from '../src/core/game.mjs';
import { data, input } from './helpers.mjs';

// Replays a recorded demo (MYGA) and reports the score each time it changes.
function replay(id, d = data) {
  const g = new Game(d, { playback: d.demos[id] });
  const scores = [], credits = [];
  let steps = 0, flyAt = -1, lostAt = -1;
  while (g.phase !== 'over' && steps < 5000) {
    const before = g.hero.state, score = g.hero.score, credit = g.credit && g.credit.text;
    g.step(input({ right: true, button: true, zap: true, mx: 40 }));   // controls are ignored in a demo
    steps++;
    if (g.hero.score !== score) scores.push(g.hero.score);
    if (g.credit && g.credit.text !== credit) credits.push([g.recordCount - 1, g.credit.text]);   // the move that drew it
    if (flyAt < 0 && g.phase === 'fly') flyAt = steps;
    if (lostAt < 0 && (before === HeroPlaying || before === HeroFlying) && g.hero.state !== HeroPlaying && g.hero.state !== HeroFlying && !g.playbackDone) lostAt = g.recordCount;
  }
  return { g, scores, credits, steps, flyAt, lostAt };
}

// The 1.1 prescript is the 1.1.1 one without the two ShotPower lines (checked byte for byte against
// the Arashi 1.1 application during M3A; see docs/M3A_FIDELITY.md).
const rules11 = { ...data, prescript: data.prescript.replace('\tiShotPower\t\t=\tShotPower\r\tShotPower\t\t=\t3\r', '') };

test('the shipped demo for level 18 plays exactly as on a real 1.1.1 Macintosh', () => {
  // Footage of the original on an iMac (youtube.com/watch?v=xad6Rw97igo, about 1:34 to 1:53)
  // shows this demo scoring 150, 350, 500, 700, 850, 1000, 1600, 1800, flying through, and
  // arriving on level 19 with 39500 (start bonus 37500 and level bonus 200 added).
  const r = replay(129);
  assert.deepEqual(r.scores, [150, 350, 500, 700, 850, 1000, 1600, 1800, 39500]);
  assert.equal(r.flyAt, 405);
  assert.equal(r.g.level.lvNumber, 19);
  assert.equal(r.g.recordCount, 400, 'every recorded move used');
  assert.equal(r.lostAt, -1, 'the ship is never lost');
});

test('demo credits show the three STR lines, 128 moves each', () => {
  const r = replay(129);
  assert.deepEqual(r.credits, [[64, 'Programming Wizardry by Juri Munkki'], [192, 'New levels by Chris Yaryan'], [320, 'Code revisions by Mike Zimmerman']]);
});

test('a demo is deterministic, ignores the controls and ends without a fly-out', () => {
  const a = replay(130), b = replay(130);
  assert.deepEqual([a.scores, a.steps], [b.scores, b.steps]);
  assert.equal(a.g.phase, 'over');
  assert.equal(a.g.highestLastLevel, null, 'a demo never changes Arcade progress');
  assert.equal(a.g.fieldVisible, true, 'no fly-out: the field is still there');
});

test('the demos were recorded under 1.1 rules (ShotPower 4): replayed that way they survive as recorded', () => {
  // Recordings stop after 400 moves or when the ship is lost. Under 1.1 rules the 400-move demos for
  // levels 18, 20 and 22 survive all 400, and the level 12 demo loses its ship on its last recorded
  // move (396). Levels 14 and 24 still diverge (docs/M3A_FIDELITY.md).
  for (const id of [129, 130, 131]) assert.equal(replay(id, rules11).lostAt, -1, 'demo ' + id);
  assert.equal(replay(134, rules11).lostAt, 396);
  assert.equal(rules11.demos[134].count, 396);
});
