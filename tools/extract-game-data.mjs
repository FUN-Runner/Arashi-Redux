// SPDX-License-Identifier: GPL-2.0-only
// Build src/data/arashi-data.json from the pinned original Arashi resource fork. No dependencies.
// Usage: node tools/extract-game-data.mjs "<upstream>/__MACOSX/Arashi/Game Source/._ STORM.rsrc" [output.json]
// Also writes arashi-sounds.json beside arashi-data.json (the original sound effects).
// The source is the MIT-licensed archive https://github.com/pulkomandy/Arashi at the revision below.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decodeSkit } from '../research/skit-decode.mjs';

export const PROVENANCE = {
  upstream: 'https://github.com/pulkomandy/Arashi',
  revision: '9478ac6a1786c46b23c122a8f414b0e552576f41',
  path: '__MACOSX/Arashi/Game Source/._ STORM.rsrc',
  blob: '8ad817818eec74756f65329057ad3f99bb90071e',
  resourceVersion: '1.1d2',
  license: 'MIT, Copyright (c) 1992-1993 Juri Munkki',
  status: 'SPCE, CLOT, GNRL and TEXT 2128 are byte-identical to the shipped Arashi 1.1.1 application; TEXT 2129 differs only in a comment (docs/M0_VALIDATION.md)',
};

export function readResources(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint32(0) !== 0x00051607) throw Error('Not AppleDouble');
  let base = -1, length = 0;
  for (let i = 0; i < v.getUint16(24); i++) {
    const p = 26 + 12 * i;
    if (v.getUint32(p) === 2) { base = v.getUint32(p + 4); length = v.getUint32(p + 8); }
  }
  if (base < 0 || base + length > bytes.length) throw Error('Invalid resource fork');
  const data = base + v.getUint32(base), map = base + v.getUint32(base + 4), types = map + v.getUint16(map + 24);
  const out = new Map();
  for (let i = 0; i <= v.getUint16(types); i++) {
    const p = types + 2 + i * 8, type = String.fromCharCode(...bytes.slice(p, p + 4));
    const count = v.getUint16(p + 4) + 1, refs = types + v.getUint16(p + 6);
    for (let j = 0; j < count; j++) {
      const q = refs + 12 * j, id = v.getInt16(q), off = v.getUint32(q + 4) & 0xffffff;
      const start = data + off + 4, size = v.getUint32(start - 4);
      if (start + size > base + length) throw Error('Resource out of bounds');
      out.set(type + ' ' + id, bytes.subarray(start, start + size));
    }
  }
  return out;
}

// The polygons QuickDraw would hand to a polyProc while drawing a PICT, which is how the original
// turns its logo pictures into line segments (NewTitleEffect.c ConvertToPolys). Only the opcodes
// that occur in PICT 131 and 133 are understood; anything else stops with an error.
export function pictPolygons(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), polys = [];
  let p = 10;
  for (;;) {
    if (p & 1) p++;
    const op = v.getUint16(p); p += 2;
    if (op === 0x00ff) break;
    if (op === 0x0011 || op === 0x00a0) { p += 2; continue; }
    if (op === 0x0c00) { p += 24; continue; }
    if (op === 0x001e) continue;
    if (op === 0x0001 || (op >= 0x0080 && op <= 0x0084)) { p += v.getUint16(p); continue; }   // region
    if (op === 0x0007 || op === 0x0021) { p += 4; continue; }
    if (op === 0x0009 || op === 0x000a || op === 0x0020) { p += 8; continue; }
    if (op === 0x001a || op === 0x001b || op === 0x001f || op === 0x0022) { p += 6; continue; }
    if (op === 0x0023) { p += 2; continue; }
    if (op >= 0x0070 && op <= 0x0074) {
      const n = v.getUint16(p), pts = [];
      for (let k = p + 10; k + 4 <= p + n; k += 4) pts.push([v.getInt16(k + 2), v.getInt16(k)]);   // [h, v]
      polys.push(pts);
      p += n;
      continue;
    }
    throw Error('Unsupported PICT opcode 0x' + op.toString(16) + ' at ' + (p - 2));
  }
  return polys;
}

export function extractGameData(bytes) {
  const sha = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
  if (sha !== PROVENANCE.blob) throw Error('Source blob mismatch: ' + sha);
  const res = readResources(bytes);
  const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const get = (key) => { const b = res.get(key); if (!b) throw Error('Missing resource ' + key); return b; };

  const shapes = {};
  for (const [key, b] of res) {
    if (!key.startsWith('SPCE ')) continue;
    const v = view(b), n = v.getUint16(0);
    if (n > 32 || 8 + n * 2 > b.length) throw Error('Invalid shape ' + key);
    shapes[key.slice(5)] = {
      wraps: v.getInt8(2), seglen: v.getUint8(3), xoff: v.getInt8(4), yoff: v.getInt8(5),
      ang: Array.from({ length: n }, (_, k) => v.getInt16(8 + 2 * k)),
    };
  }
  const palettes = {};
  for (const [key, b] of res) {
    if (!key.startsWith('CLOT ')) continue;
    const v = view(b);
    palettes[key.slice(5)] = Array.from({ length: b.length / 8 }, (_, k) => [v.getUint16(8 * k + 2), v.getUint16(8 * k + 4), v.getUint16(8 * k + 6)]);
  }
  // GNRL 1000-1003: precomputed pixel explosions (VAExplode.c). Frames of (x, y) offsets, ended by a zero count.
  const explosions = [];
  for (let n = 0; n < 4; n++) {
    const b = get('GNRL ' + (1000 + n)), v = view(b), frames = [];
    let p = 0;
    for (;;) {
      const m = v.getInt16(p); p += 2;
      if (m === 0) break;
      const frame = [];
      for (let i = 0; i < m; i++) { frame.push(v.getInt16(p), v.getInt16(p + 2)); p += 4; }
      frames.push(frame);
    }
    explosions.push(frames);
  }
  const text = (key) => new TextDecoder('macintosh').decode(get(key));
  const mac = (u8) => new TextDecoder('macintosh').decode(u8);
  // SCOR: 51 entries of a long score and a six-character name; entry 0 is not shown.
  const scores = (key) => {
    const b = get(key), v = view(b), out = [];
    for (let i = 0; i + 10 <= b.length; i += 10) out.push({ score: v.getInt32(i), name: mac(b.subarray(i + 4, i + 10)) });
    return out;
  };
  // SVGM: the saved-game record of loadsave.c.
  const saved = (key) => {
    const v = view(get(key));
    return { lvnum: v.getInt16(0), doomsday: v.getInt16(2), score: v.getInt32(4), lives: v.getInt16(8), freelives: v.getInt32(10), restart: v.getInt16(14), flags: v.getUint16(16), numZaps: v.getInt16(18) };
  };
  // MYGA: a recorded demo game (STPlayer.c PlayRecordType): seed, frame counter, length, level, moves.
  const demo = (key) => {
    const b = get(key), v = view(b), count = v.getInt32(8);
    return { seed: v.getInt32(0), frameCounter: v.getInt32(4), count, levelNumber: v.getInt16(12), moves: Array.from({ length: count }, (_, k) => v.getInt8(14 + k)) };
  };
  const pstring = (key) => { const b = get(key); return mac(b.subarray(1, 1 + b[0])); };
  const order = (o) => Object.fromEntries(Object.keys(o).map(Number).sort((a, b) => a - b).map((k) => [k, o[k]]));
  return {
    provenance: PROVENANCE,
    shapes: order(shapes),
    palettes: order(palettes),
    explosions,
    // Parser.c LoadProgram: TEXT 2128 (prescript) followed by TEXT 2129 (default script). CR line ends kept.
    prescript: text('TEXT 2128'),
    script: text('TEXT 2129'),
    // Shell: title pages, messages, credit lines, default score tables, saved-game defaults, demos, logos.
    texts: Object.fromEntries([128, 129, 130, 131, 132, 133, 134, 136, 1000, 1001, 1010, 1011].map((id) => [id, text('TEXT ' + id)])),
    strings: Object.fromEntries([129, 130, 131].map((id) => [id, pstring('STR  ' + id)])),
    scoreTables: { arcade: scores('SCOR 128'), practice: scores('SCOR 129') },
    savedGames: { arcade: saved('SVGM 128'), practice: saved('SVGM 129') },
    demos: Object.fromEntries([128, 129, 130, 131, 132, 133, 134, 135].map((id) => [id, demo('MYGA ' + id)])),
    logos: { title: pictPolygons(get('PICT 131')), gameOver: pictPolygons(get('PICT 133')) },
  };
}

export function serialize(data) { return JSON.stringify(data) + '\n'; }

// The original sound effects (owner decision 2026-12-15, THIRD_PARTY.md): SKIT 1002 decoded with
// the Sound Kit's own scheme (research/skit-decode.mjs). These are the exact 7-bit samples the shipped
// game plays (SKIT 1001 and 1002 are byte-identical to the 1.1.1 application, docs/M0_VALIDATION.md):
// one byte per sample, 0..127, silence 64, at 11127.27 Hz; base64 per sound. Sounds are listed in
// the order of STORM.h; Swish is left out because 1.1.1 never plays it.
export const SOUND_NAMES = ['Blast', 'Blow', 'Bonk', 'Dziung', 'PhazerIn', 'PhazerOut', 'FallYell', 'FallZap', 'FlyThru',
  'Phazer2', 'Splitter', 'Springy', 'Swish', 'Swoosh', 'Whiz', 'Zroom', 'ZZFreeLife', 'ZZSuperZap'];
export function extractSounds(bytes) {
  const sha = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
  if (sha !== PROVENANCE.blob) throw Error('Source blob mismatch: ' + sha);
  const res = readResources(bytes);
  const r = decodeSkit(Buffer.from(res.get('SKIT 1001')), Buffer.from(res.get('SKIT 1002')));
  if (r.sounds.length !== SOUND_NAMES.length) throw Error('Expected 18 sounds, found ' + r.sounds.length);
  const sounds = {};
  r.sounds.forEach((s, i) => { if (SOUND_NAMES[i] !== 'Swish') sounds[SOUND_NAMES[i]] = Buffer.from(s).toString('base64'); });
  return {
    provenance: { ...PROVENANCE, resources: 'SKIT 1001 (lengths), SKIT 1002 (sound data)', decision: 'Owner decision 2026-12-15: distributed under the repository MIT licence; see THIRD_PARTY.md' },
    rate: 22254.5455 / 2, format: '7-bit unsigned samples, silence 64, base64', sounds,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [input, output] = process.argv.slice(2);
  if (!input) throw Error('Usage: node tools/extract-game-data.mjs <AppleDouble STORM.rsrc> [output.json]');
  const out = output || fileURLToPath(new URL('../src/data/arashi-data.json', import.meta.url));
  writeFileSync(out, serialize(extractGameData(readFileSync(input))));
  console.log('wrote ' + out);
  const soundsOut = out.replace(/arashi-data\.json$/, 'arashi-sounds.json');
  if (soundsOut !== out) { writeFileSync(soundsOut, serialize(extractSounds(readFileSync(input)))); console.log('wrote ' + soundsOut); }
}
