// SPDX-License-Identifier: GPL-2.0-only
// Seeded scenes for the visual lab, the screenshots and the renderer tests: real game and title
// screens, run with the real rules from a fixed seed and a fixed, scripted input, stopped at a fixed
// step. The same name always gives the same screen, in Node and in the browser.
import { Game, emptyInput } from '../core/game.mjs';
import { TitleSequence } from '../shell/title.mjs';
import { LevelSelect } from '../shell/levelselect.mjs';
import { GameOver } from '../shell/gameover.mjs';

// A simple scripted pilot: sweeps around the field and fires; no randomness.
export function pilotInput(step) {
  const phase = step % 90;
  return { ...emptyInput(), right: phase < 30, left: phase >= 55 && phase < 75, button: step % 4 < 2 };
}

function playGame(data, level, seed, playSteps, extra = {}) {
  const g = new Game(data, { seed, startLevel: level });
  let guard = 0;
  while (g.phase !== 'play' && guard++ < 400) g.step();
  for (let i = 0; i < playSteps && g.phase !== 'over'; i++) g.step(i === extra.zapAt ? { ...pilotInput(i), zap: true } : pilotInput(i));
  g.labStep = playSteps;
  g.labZapAt = extra.zapAt;
  return g;
}

function title(data, until) {
  const t = new TitleSequence(data, { rngSeed: 7 });
  for (let i = 0; i < 3000 && !until(t); i++) t.step();
  return t;
}

// name -> { label, make(data), lead }. make returns a screen the renderers can draw (and step, for
// play); lead: steps the lab then takes (a count, or until a condition) before showing it.
export const SCENES = {
  'level-1': { label: 'Level 1 (Flippers)', make: (d) => playGame(d, 1, 101, 150) },
  'level-8': { label: 'Level 8 (Tankers, Spikers)', make: (d) => playGame(d, 8, 108, 170) },
  'level-17': { label: 'Level 17 (Pulsars)', make: (d) => playGame(d, 17, 117, 190) },
  'level-40': { label: 'Level 40 (every enemy)', make: (d) => playGame(d, 40, 140, 210) },
  // The flash scenes stop just before the flash; the lab steps into it (lead), so reduced flashing
  // sees the change happen, as in play.
  superzap: { label: 'Superzapper flash (level 8)', make: (d) => playGame(d, 8, 108, 116, { zapAt: 120 }), lead: { steps: 5 } },
  'title-lightning': { label: 'Title: lightning flash', make: (d) => title(d, (t) => t.specialEvent === 1), lead: { until: (t) => t.colors[9][2] > 40000 } },
  'title-logo': { label: 'Title: logo (all segments lit)', make: (d) => title(d, (t) => t.logo && t.logo.segs.every((s) => s.state === 2)), lead: { steps: 18 } },
  // An extra ship: the game's own colour run, set off for the lab by lowering the next extra-ship
  // score just below the current score and adding 10 points (lab state only; no rule changes).
  'extra-ship': { label: 'Extra ship colour flash (level 1)', make: (d) => { const g = playGame(d, 1, 101, 140); g.hero.flags |= 0x0010; g.hero.freeLives = g.hero.score - 1; g.increaseScore(10); return g; }, lead: { steps: 4 } },
  'title-start': { label: 'Title loop from the start', make: (d) => new TitleSequence(d, { rngSeed: 7 }) },
  'title-demo': { label: 'Title: demo game', make: (d) => { const t = title(d, (x) => !!x.demo); for (let i = 0; i < 260; i++) t.step(); return t; } },
  'level-select': { label: 'Level select', make: (d) => { const s = new LevelSelect(d, { saved: d.savedGames.arcade, memory: { thelevel: 2 } }); for (let i = 0; i < 4; i++) s.step({}); return s; } },
  'game-over': { label: 'Game over: name entry', make: (d) => { const g = new GameOver(d, { score: 25000, table: d.scoreTables.arcade.map((e) => ({ ...e })), rngSeed: 2 }); for (let i = 0; i < 2000 && g.stage !== 'initials'; i++) g.step({}); for (let i = 0; i < 30; i++) g.step({}); return g; } },
};

// Step a scene on (the lab's Play button): games follow the pilot, other screens run as normal.
export function stepScene(screen) {
  if (screen instanceof Game) {
    if (screen.phase === 'over') return;
    const i = screen.labStep || 0;                 // the pilot's step index, continuing from make()
    screen.labStep = i + 1;
    screen.step(screen.phase === 'play' ? { ...pilotInput(i), zap: i === screen.labZapAt } : emptyInput());
  } else screen.step({});
}
