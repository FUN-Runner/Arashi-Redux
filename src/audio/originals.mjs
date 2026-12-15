// SPDX-License-Identifier: GPL-2.0-only
// The original Arashi sound effects (src/data/arashi-sounds.json, from SKIT 1002 of the original
// resources, MIT licence, owner decision 2026-12-15: see THIRD_PARTY.md). Each sound is stored as the
// Sound Kit keeps it: 7-bit samples, 0..127, silence 64, at 11127.27 Hz. As in the Sound Kit, a
// channel plays them at half level (the engine's voice gain), so two channels add up to full scale.

// pack: the parsed arashi-sounds.json. Returns id -> Float32Array (-1..1) or null.
export function originalSounds(pack) {
  const cache = new Map();
  return (id) => {
    if (cache.has(id)) return cache.get(id);
    const b64 = pack && pack.sounds && pack.sounds[id];
    let out = null;
    if (b64) {
      const bin = atob(b64);
      out = new Float32Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = (bin.charCodeAt(i) - 64) / 64;
    }
    cache.set(id, out);
    return out;
  };
}
