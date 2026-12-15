// Writes tests/fixtures/m1-levels-1-2.json. It was run in a checkout of the M1 slice
// (commit 8be016b) and records noisy two-level games: every input and a chained digest of the
// M1 state. Do not run it on later code: the point of the file is that it came from M1.
// To regenerate: git worktree add <dir> 8be016b, copy this file, ../m1-view.mjs and the helpers
// it imports into that checkout's tests/, run it there, copy the JSON back.
import { writeFileSync } from 'node:fs';
import { Game } from '../../src/core/game.mjs';
import { VARandomGenerator } from '../../src/core/rng.mjs';
import { packInput } from '../../src/app/input.mjs';
import { data, botInput } from '../helpers.mjs';
import { m1View, digest } from '../m1-view.mjs';

const runs = [];
// The last seed never fires and keeps steering at the nearest Flipper, so ships are lost.
for (const seed of [12345, 777, 20261214, 4242]) {
  const clumsy = seed === 4242;
  const game = new Game(data, { seed }), noise = new VARandomGenerator(seed + 5), inputs = [], digests = [];
  let chain = '', beforeLast = '';
  while (!(game.level.lvNumber === 3 && game.phase === 'intro') && game.phase !== 'over' && inputs.length < 5000) {
    const inp = botInput(game), r = noise.posRandom();
    if (r % 9 === 0) { inp.left = inp.right = false; inp.mx = (r % 41) - 20; inp.my = (r % 13) - 6; }
    if (r % 301 === 0) inp.zap = true;
    if (r % 6 === 0) inp.button = false;
    if (clumsy) inp.button = false;
    if (r % 13 === 0) inp.wheel = (r % 3) - 1;
    inputs.push(packInput(inp));
    game.step(inp);
    beforeLast = chain;
    chain = digest(m1View(game), chain);
    if (inputs.length % 25 === 0) digests.push(chain);
  }
  runs.push({ seed, steps: inputs.length, endLevel: game.level.lvNumber, endPhase: game.phase, endScore: game.hero.score, endLives: game.hero.lives, final: chain, beforeLast, digests, inputs });
}
writeFileSync(new URL('./m1-levels-1-2.json', import.meta.url), JSON.stringify({ madeFrom: 'M1 slice, commit 8be016b', runs }) + '\n');
console.log(runs.map((r) => `seed ${r.seed}: ${r.steps} steps, level ${r.endLevel} ${r.endPhase}, score ${r.endScore}, lives ${r.endLives}`).join('\n'));
