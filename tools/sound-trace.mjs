// SPDX-License-Identifier: GPL-2.0-only
// Print the sound calls of a recorded demo, step by step, with the classic two-channel decisions.
// Usage: node tools/sound-trace.mjs [demo 128-135] [--layered] [--quiet-loud]
// Each line: step, game time, the original call (A999 = PlayA priority 999, ! = a loud-sounds call),
// sound, and where it went: A, B, B (borrowed, priority 0), dropped, or skipped.
import { readFileSync } from 'node:fs';
import { Game } from '../src/core/game.mjs';
import { SoundKit } from '../src/audio/channels.mjs';

const data = JSON.parse(readFileSync(new URL('../src/data/arashi-data.json', import.meta.url), 'utf8'));
const id = Number(process.argv.find((a) => /^\d+$/.test(a))) || 129;
const kit = new SoundKit({ mode: process.argv.includes('--layered') ? 'layered' : 'classic' });
const loudSounds = !process.argv.includes('--quiet-loud');
const g = new Game(data, { playback: data.demos[id] });
console.log(`# demo MYGA ${id}, level ${data.demos[id].levelNumber}, ${kit.mode} mixing, loud sounds ${loudSounds ? 'on' : 'off'}`);
let t = 0;
for (let step = 1; g.phase !== 'over' && step < 5000; step++) {
  g.step();
  for (const c of g.sounds) {
    kit.play(c, t, { loudSounds });
    const r = kit.trace[kit.trace.length - 1];
    console.log(`${String(step).padStart(4)}  ${t.toFixed(2).padStart(6)} s  ${r.call.padEnd(18)} ${r.result}`);
  }
  t += g.stepTicks() / 60.15;
}
