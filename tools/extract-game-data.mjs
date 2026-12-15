// SPDX-License-Identifier: GPL-2.0-only
// Build src/data/arashi-data.json from the pinned original Arashi resource fork. No dependencies.
// Usage: node tools/extract-game-data.mjs "<upstream>/__MACOSX/Arashi/Game Source/._ STORM.rsrc" [output.json]
// The source is the MIT-licensed archive https://github.com/pulkomandy/Arashi at the revision below.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const PROVENANCE = {
  upstream: 'https://github.com/pulkomandy/Arashi',
  revision: '9478ac6a1786c46b23c122a8f414b0e552576f41',
  path: '__MACOSX/Arashi/Game Source/._ STORM.rsrc',
  blob: '8ad817818eec74756f65329057ad3f99bb90071e',
  resourceVersion: '1.1d2',
  license: 'MIT, Copyright (c) 1992-1993 Juri Munkki',
  status: 'SPCE, CLOT, GNRL and TEXT 2128 are byte-identical to the shipped Arashi 1.1.1 application; TEXT 2129 differs only in a comment (docs/M0_VALIDATION.md)',
};

function readResources(bytes) {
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
  const order = (o) => Object.fromEntries(Object.keys(o).map(Number).sort((a, b) => a - b).map((k) => [k, o[k]]));
  return {
    provenance: PROVENANCE,
    shapes: order(shapes),
    palettes: order(palettes),
    explosions,
    // Parser.c LoadProgram: TEXT 2128 (prescript) followed by TEXT 2129 (default script). CR line ends kept.
    prescript: text('TEXT 2128'),
    script: text('TEXT 2129'),
  };
}

export function serialize(data) { return JSON.stringify(data) + '\n'; }

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [input, output] = process.argv.slice(2);
  if (!input) throw Error('Usage: node tools/extract-game-data.mjs <AppleDouble STORM.rsrc> [output.json]');
  const out = output || fileURLToPath(new URL('../src/data/arashi-data.json', import.meta.url));
  writeFileSync(out, serialize(extractGameData(readFileSync(input))));
  console.log('wrote ' + out);
}
