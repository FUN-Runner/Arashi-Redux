// Writes tests/fixtures/m2a-levels-1-10.json. It was run in a checkout of the M2A build plus input
// options (commit ae2fe26) and records games flown by the test pilot through levels 1 to 10:
// every input and a chained digest of the M2A state. Do not run it on later code.
// To regenerate: git worktree add <dir> ae2fe26, copy this file and ../m2a-view.mjs into that
// checkout's tests/, run it there, copy the JSON back.
import { writeFileSync } from 'node:fs';
import { Game } from '../../src/core/game.mjs';
import { packInput } from '../../src/app/input.mjs';
import { data, pilotInput } from '../helpers.mjs';
import { m2aView, digest, encodeRuns } from '../m2a-view.mjs';

const runs = [];
for (const [seed, startLevel] of [[2026, 1], [77, 4], [5150, 7], [31, 9]]) {
  const game = new Game(data, { seed, startLevel }), inputs = [], digests = [];
  let chain = '', beforeLast = '';
  while (game.phase !== 'over' && !(game.level.lvNumber === 11) && inputs.length < 12000) {
    const inp = pilotInput(game);
    inputs.push(packInput(inp));
    game.step(inp);
    beforeLast = chain;
    chain = digest(m2aView(game), chain);
    if (inputs.length % 50 === 0) digests.push(chain);
  }
  runs.push({ seed, startLevel, steps: inputs.length, endLevel: game.level.lvNumber, endPhase: game.phase, endScore: game.hero.score, endLives: game.hero.lives, final: chain, beforeLast, digests, inputs: encodeRuns(inputs) });
}
writeFileSync(new URL('./m2a-levels-1-10.json', import.meta.url), JSON.stringify({ madeFrom: 'M2A + input options, commit ae2fe26', runs }) + '\n');
console.log(runs.map((r) => `seed ${r.seed} from level ${r.startLevel}: ${r.steps} steps, level ${r.endLevel} ${r.endPhase}, score ${r.endScore}, lives ${r.endLives}`).join('\n'));
