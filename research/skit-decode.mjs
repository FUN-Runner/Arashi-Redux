#!/usr/bin/env node
// skit-decode.mjs -- independent decoder for the STORM/Arashi "Sound Kit" resources.
//
// Written from the format as documented in the MIT-licensed Arashi sources
// (Sound Kit: Huffman.c DoCompress/DeriveSound/HuffmannTree/DeCompress/DecodeSounds,
// DataFiles.c ReadDataFiles, Shuddup.h) and verified against the bytes.
// No third-party decoder code was consulted.
//
// Format (all integers big-endian):
//   SKIT 1001  "Sound Lengths": N x uint32 = sample count of each sound, in the
//              order the compressor enumerated the 'FSSD' files (HFS catalog order).
//   SKIT 1002  "Sound data":
//       bytes 0..511   128 x uint32 frequency counts, one per 7-bit delta symbol 0..127
//       bytes 512..    Huffman bitstream, MSB-first, no per-sound alignment
//   Pre-filter applied by the compressor to the concatenation of all files:
//       s7[i]   = (file[i] >> 1) & 0x7F          (lossy: LSB dropped)
//       sym[i]  = (s7[i] - s7[i-1]) & 0x7F       with s7[-1] = 64; the predictor
//                                                 runs across file boundaries
//
// Usage:
//   node skit-decode.mjs <SKIT_1001.bin> <SKIT_1002.bin> <outDir> [--names a,b,c]
// Writes <outDir>/<nn>_<name>.s7  (one byte per sample, values 0..127, silence = 64)
// and prints a JSON summary on stdout.

import { readFileSync, writeFileSync, mkdirSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const VALUES = 128;     // Huffman.h: #define VALUES 128
const ANDMASK = 0x7f;   // Huffman.h: #define ANDMASK 0x7F
const DROPBITS = 1;     // Huffman.h: #define DROPBITS 1

export function buildTree(freqs) {
  // Mirrors HuffmannTree(): leaves 0..127 pre-exist; internal nodes are appended.
  // GetSmallest() scans from the END of the working list toward index 0 with a
  // strict '<', so among equal frequencies the HIGHEST list index wins; the
  // removed slot is refilled with the last list element (order is not stable).
  const nodes = [];
  for (let i = 0; i < VALUES; i++) nodes.push({ value: i, freq: freqs[i], zero: null, one: null, leaf: true });
  const list = nodes.filter((n) => n.freq !== 0);
  if (list.length === 0) throw new Error('empty frequency table');
  const takeSmallest = () => {
    let small = list.length - 1;
    let f = list[small].freq;
    for (let i = small - 1; i >= 0; i--) {
      if (list[i].freq < f) { small = i; f = list[i].freq; }
    }
    const found = list[small];
    list[small] = list[list.length - 1];
    list.pop();
    return found;
  };
  while (list.length > 1) {
    const a = takeSmallest();   // first-extracted becomes the 0 branch
    const b = takeSmallest();   // second-extracted becomes the 1 branch
    list.push({ value: 0xff, freq: a.freq + b.freq, zero: a, one: b, leaf: false });
  }
  return list[0];
}

export function decodeSkit(lengthsBuf, dataBuf) {
  if (lengthsBuf.length % 4) throw new Error('SKIT 1001 size is not a multiple of 4');
  const lengths = [];
  for (let i = 0; i < lengthsBuf.length; i += 4) lengths.push(lengthsBuf.readUInt32BE(i));
  const freqs = [];
  for (let i = 0; i < VALUES; i++) freqs.push(dataBuf.readUInt32BE(i * 4));
  const totalSymbols = freqs.reduce((a, b) => a + b, 0);
  const root = buildTree(freqs);

  // code lengths -> expected bit size (MsgBitSize in the source)
  let bitSize = 0, maxLen = 0;
  (function walk(n, d) {
    if (n.leaf) { bitSize += n.freq * d; if (d > maxLen) maxLen = d; } else { walk(n.zero, d + 1); walk(n.one, d + 1); }
  })(root, 0);

  const base = VALUES * 4;
  let bitpos = 0;
  let delta = 128 >> DROPBITS;          // predictor start = 64, never reset between sounds
  const sounds = [];
  for (const len of lengths) {
    const out = Buffer.alloc(len);
    for (let k = 0; k < len; k++) {
      let n = root;
      while (!n.leaf) {
        const byte = dataBuf[base + (bitpos >> 3)];
        if (byte === undefined) throw new Error('ran off the end of SKIT 1002');
        const bit = (byte >> (7 - (bitpos & 7))) & 1;
        bitpos++;
        n = bit ? n.one : n.zero;
      }
      delta = (delta + n.value) & ANDMASK;
      out[k] = delta;
    }
    sounds.push(out);
  }
  return {
    lengths, freqs, totalSymbols, sounds,
    bitsConsumed: bitpos, expectedBits: bitSize, maxCodeLen: maxLen,
    payloadBytes: dataBuf.length - base,
  };
}

const sha = (b) => createHash('sha256').update(b).digest('hex');

if (fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [lenPath, dataPath, outDir, flag, namesArg] = process.argv.slice(2);
  if (!lenPath || !dataPath || !outDir) {
    console.error('usage: node skit-decode.mjs <SKIT_1001.bin> <SKIT_1002.bin> <outDir> [--names a,b,c]');
    process.exit(2);
  }
  const r = decodeSkit(readFileSync(lenPath), readFileSync(dataPath));
  const names = flag === '--names' && namesArg ? namesArg.split(',') : r.lengths.map((_, i) => `sound${i}`);
  mkdirSync(outDir, { recursive: true });
  const summary = {
    numSounds: r.lengths.length,
    sumOfLengths: r.lengths.reduce((a, b) => a + b, 0),
    sumOfFrequencies: r.totalSymbols,
    bitsConsumed: r.bitsConsumed,
    expectedBitsFromTree: r.expectedBits,
    payloadBytes: r.payloadBytes,
    payloadBytesNeeded: Math.ceil(r.bitsConsumed / 8),
    maxCodeLen: r.maxCodeLen,
    sounds: r.sounds.map((s, i) => {
      const file = `${String(i).padStart(2, '0')}_${names[i]}.s7`;
      writeFileSync(`${outDir}/${file}`, s);
      let mn = 255, mx = 0, sum = 0;
      for (const v of s) { if (v < mn) mn = v; if (v > mx) mx = v; sum += v; }
      return { index: i, name: names[i], length: s.length, sha256: sha(s), min: mn, max: mx, mean: +(sum / s.length).toFixed(3), file };
    }),
  };
  console.log(JSON.stringify(summary, null, 2));
}
