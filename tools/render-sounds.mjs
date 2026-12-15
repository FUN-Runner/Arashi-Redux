// SPDX-License-Identifier: GPL-2.0-only
// Write every authored sound effect as a WAV file, for listening outside the game.
// Usage: node tools/render-sounds.mjs <output-folder> [sample-rate]
// Default rate: the original's 11127 Hz (what the game plays); pass 44100 to hear the same recipe
// rendered at a higher rate. Nothing is downloaded; the files are made from src/audio/synth.mjs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SOUND_IDS, UNREACHED, CALLS, originalSeconds } from '../src/audio/sounds.mjs';
import { SYNTH_RATE, renderSound, wavBytes } from '../src/audio/synth.mjs';

const out = process.argv[2];
if (!out) { console.error('Usage: node tools/render-sounds.mjs <output-folder> [sample-rate]'); process.exit(2); }
const rate = Number(process.argv[3]) || SYNTH_RATE;
mkdirSync(out, { recursive: true });
SOUND_IDS.forEach((id, n) => {
  if (UNREACHED.includes(id)) return;
  const file = `${String(n).padStart(2, '0')}-${id}.wav`;
  writeFileSync(join(out, file), wavBytes(renderSound(id, rate), rate));
  const uses = CALLS.filter((c) => c.id === id).map((c) => `${c.calls.join('+')} ${c.where}`).join('; ');
  console.log(`${file}  ${originalSeconds(id).toFixed(2)} s  ${uses}`);
});
