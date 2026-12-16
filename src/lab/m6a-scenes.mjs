// SPDX-License-Identifier: GPL-2.0-only
// M6A design lab (issue #22): the replay sequences every treatment is judged on. Each one is real
// play with the real rules, run from a fixed start, so every renderer sees exactly the same steps:
//   recorded  a demo game shipped with the original (MYGA resources), replayed exactly as the title
//             screen replays it. Demo 129 is known to replay like footage of a real 1.1.1 Macintosh
//             (tests/demo.test.mjs). Nothing in these was arranged for the lab.
//   scripted  a game from a fixed seed driven by a fixed, scripted pilot (sweeps and fires; the
//             same pilot as the M3C lab, src/lab/scenes.mjs), sometimes holding fire at the start
//             for a quiet baseline, or pressing the superzapper at one step.
// No sequence changes a rule, a random number or a position. Markers (first shot, kills, superzap,
// capture, loss, fly-through, arrival) are found by a dry run with the renderer's own observer,
// not written in by hand.
import { Game, emptyInput } from '../core/game.mjs';
import { pilotInput } from './scenes.mjs';
import { FxObserver } from '../render/fx/fxcore.mjs';

// A game plus whatever drives it, stepped one game step at a time.
class M6aDriver {
  constructor(game, pilot) { this.game = game; this.pilot = pilot; this.flown = 0; this.taken = 0; }
  step() {
    const g = this.game;
    if (g.phase === 'over') return;
    let input = emptyInput();
    if (this.pilot && (g.phase === 'play' || this.flown)) {
      if (g.phase === 'play') input = this.pilot(this.flown);
      this.flown++;
    }
    g.step(input);
    this.taken++;
  }
}

function demoDriver(data, id, skip) {
  const d = new M6aDriver(new Game(data, { playback: data.demos[id] }), null);
  for (let i = 0; i < skip; i++) d.step();
  return d;
}

// level, seed: the game; quiet: steps of play before the pilot starts; zapAt: pilot step that presses
// the superzapper; skip: game steps taken before the window starts.
function scriptedDriver(data, { level, seed, quiet = 0, zapAt = -1, skip = 0 }) {
  const pilot = (i) => {
    if (i < quiet) return emptyInput();
    const k = i - quiet;
    return { ...pilotInput(k), zap: k === zapAt };
  };
  const d = new M6aDriver(new Game(data, { seed, startLevel: level }), pilot);
  for (let i = 0; i < skip; i++) d.step();
  return d;
}

// steps: the window's length in game steps (20.05 a second).
export const M6A_SEQUENCES = {
  'l1-early': {
    label: 'Level 1 · arrival, quiet baseline, first fire and kills', source: 'scripted (seed 101; holds fire for the first 70 steps of play)',
    make: (d) => scriptedDriver(d, { level: 1, seed: 101, quiet: 70, skip: 40 }), steps: 320,
  },
  'l8-zap': {
    label: 'Level 8 · regular fire, kills, superzap', source: 'scripted (seed 108; superzap at pilot step 120, as the M3C lab)',
    make: (d) => scriptedDriver(d, { level: 8, seed: 108, zapAt: 120, skip: 130 }), steps: 260,
  },
  'l40-dense': {
    label: 'Level 40 · dense late play, every enemy', source: 'scripted (seed 140)',
    make: (d) => scriptedDriver(d, { level: 40, seed: 140, skip: 200 }), steps: 300,
  },
  'd129-transition': {
    label: 'Level 18 · superzap, fly-through, arrival on level 19', source: 'recorded demo 129 (shipped MYGA; matches footage of a real 1.1.1 Mac)',
    make: (d) => demoDriver(d, 129, 330), steps: 260,
  },
  'd130-capture': {
    label: 'Level 20 · ship captured by a Flipper and lost', source: 'recorded demo 130 (shipped MYGA)',
    make: (d) => demoDriver(d, 130, 250), steps: 140,
  },
  'd135-plasma': {
    label: 'Level 14 · ship lost to a plasma bolt', source: 'recorded demo 135 (shipped MYGA)',
    make: (d) => demoDriver(d, 135, 90), steps: 125,
  },
  'd131-zap-dense': {
    label: 'Level 22 · dense play, superzap destroys four Fuseballs', source: 'recorded demo 131 (shipped MYGA)',
    make: (d) => demoDriver(d, 131, 250), steps: 220,
  },
};

const MARK_LABELS = { arrive: 'arrival', quiet: 'quiet', fire: 'first shot', kill: 'first kill', dense: 'densest', zap: 'superzap', capture: 'capture', death: 'ship lost', launch: 'fly-through', warp: 'next level' };

// A dry run: what happens when, relative to the window's start (window step i = after i steps).
export function m6aMarkers(data, name) {
  const seq = M6A_SEQUENCES[name], drv = seq.make(data), obs = new FxObserver(), out = [], kills = [];
  obs.attach(drv.game);
  let quietRun = 0, quietAt = -1;
  for (let i = 1; i <= seq.steps; i++) {
    drv.step();
    const evs = obs.observe(drv.game);
    const k = evs.filter((e) => e.type === 'kill').length;
    kills.push(k);
    for (const e of evs) {
      const once = ['fire', 'kill'].includes(e.type);
      if (MARK_LABELS[e.type] && (!once || !out.some((m) => m.type === e.type))) out.push({ type: e.type, step: i, label: MARK_LABELS[e.type] });
    }
    // Quiet: the first 20 steps of play in a row with no shot, kill or anything else.
    if (drv.game.phase === 'play' && !evs.some((e) => e.type !== 'move')) { if (++quietRun === 20 && quietAt < 0) quietAt = i - 10; } else quietRun = 0;
  }
  if (quietAt >= 0) out.push({ type: 'quiet', step: quietAt, label: MARK_LABELS.quiet });
  let best = 0, at = -1;
  for (let i = 0; i < kills.length; i++) { const s = kills.slice(Math.max(0, i - 19), i + 1).reduce((a, b) => a + b, 0); if (s > best) { best = s; at = i + 1; } }
  if (best >= 3) out.push({ type: 'dense', step: at, label: `${MARK_LABELS.dense} (${best} kills in 1 s)` });
  return out.sort((a, b) => a.step - b.step);
}
