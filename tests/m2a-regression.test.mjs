import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/core/game.mjs';
import { unpackInput } from '../src/app/input.mjs';
import { data } from './helpers.mjs';
import { m2aView, digest, decodeRuns } from './m2a-view.mjs';

// Recorded from the M2A build (commit ae2fe26) by tests/fixtures/make-m2a-fixture.mjs: the test
// pilot flying levels 1 to 10 from four starting points, with a digest of the M2A state each step.
const fixture = JSON.parse(readFileSync(new URL('./fixtures/m2a-levels-1-10.json', import.meta.url), 'utf8'));

// The starfield between levels changes the number of steps before play; set aside, everything
// else must match M2A exactly.
class WithoutStarfield extends Game { starfieldPlan() { return []; } }

test('levels 1 to 10 replay step for step exactly as recorded from M2A once the starfield is set aside', () => {
  assert.equal(fixture.runs.length, 4);
  let steps = 0;
  for (const run of fixture.runs) {
    const game = new WithoutStarfield(data, { seed: run.seed, startLevel: run.startLevel }), digests = [];
    let chain = '', beforeLast = '';
    const inputs = decodeRuns(run.inputs);
    assert.equal(inputs.length, run.steps);
    let firstDifference = -1;
    inputs.forEach((packed, i) => {
      game.step(unpackInput(packed));
      beforeLast = chain;
      chain = digest(m2aView(game), chain);
      steps++;
      if ((i + 1) % 50 === 0) {
        digests.push(chain);
        if (firstDifference < 0 && i + 1 < inputs.length && chain !== run.digests[digests.length - 1]) firstDifference = i + 1;
      }
    });
    assert.equal(firstDifference, -1, `seed ${run.seed}: first difference by step ${firstDifference}`);
    // Two recordings end on the step that loads level 11, whose roster now includes Fuseballs:
    // every step before it must match; the other two end within levels 7 and 10 and match fully.
    assert.equal(beforeLast, run.beforeLast, `seed ${run.seed}: every step before the last`);
    if (run.endLevel !== 11) assert.equal(chain, run.final, `seed ${run.seed}`);
    assert.deepEqual([game.level.lvNumber, game.phase, game.hero.score, game.hero.lives], [run.endLevel, run.endPhase, run.endScore, run.endLives], 'seed ' + run.seed);
  }
  assert.ok(steps > 10000);
});
