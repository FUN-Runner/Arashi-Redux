// SPDX-License-Identifier: GPL-2.0-only
// Seven- and fourteen-segment vector characters.
//
// The segment tables and stroke order are adapted from ArashiJS, src/vakit/7segment.js and
// src/vakit/14segment.js, (c) 2010 Stephan Kochen, GNU GPL version 2
// (https://github.com/stephank/arashi-js at cb8c908591e8c73cd23508d177c9803325b7d12b),
// which converted them from VA7Segment.c and VA14Segment.c of the original Arashi,
// Copyright (c) 1989-1992 Juri Munkki (MIT).
// Changes for Arashi Redux: ES module, no canvas or global state (the functions return line
// lists), and placement by the original pixel metrics of VADrawNumber and VADrawText.
//
// Segment numbers, as in the original bit order:
//     3            ---          3
//    ---          |\|/|     4  6 7 8  2
// 4 |   | 2        ---          5 9
//    --- 6        |/|\|    13 12 11 10 1
// 5 |   | 1        ---          0
//    ---
//     0

function table(...segments) {
  const r = [];
  for (const s of segments) r[s] = true;
  return r;
}
const n = table;   // short alias, as in the ArashiJS tables

export const DIGITS_7 = [
  n(0, 1, 2, 3, 4, 5), n(1, 2), n(0, 2, 3, 5, 6), n(0, 1, 2, 3, 6), n(1, 2, 4, 6),
  n(0, 1, 3, 4, 6), n(0, 1, 3, 4, 5, 6), n(1, 2, 3), n(0, 1, 2, 3, 4, 5, 6), n(0, 1, 2, 3, 4, 6),
];

export const CHARACTERS_14 = {
  '$': n(0, 1, 3, 4, 5, 9, 7, 11), '(': n(8, 10), ')': n(6, 12), '+': n(5, 7, 9, 11), ',': n(12),
  '-': n(5, 9), '.': n(11), '/': n(12, 8),
  '0': n(0, 1, 2, 3, 4, 8, 12, 13), '1': n(7, 11), '2': n(0, 2, 3, 9, 12), '3': n(0, 1, 2, 3, 9),
  '4': n(1, 2, 4, 5, 9), '5': n(3, 6, 9, 1, 0), '6': n(0, 1, 3, 4, 5, 9, 13), '7': n(12, 8, 3),
  '8': n(0, 1, 2, 3, 4, 5, 9, 13), '9': n(0, 1, 2, 3, 4, 5, 9),
  '<': n(0, 12), '=': n(0, 5, 9), '>': n(0, 10), '?': n(2, 3, 4, 9, 11), '@': n(0, 2, 3, 4, 13, 9, 7),
  'A': n(1, 2, 3, 4, 5, 9, 13), 'B': n(0, 1, 2, 3, 7, 9, 11), 'C': n(0, 3, 4, 13), 'D': n(0, 1, 2, 3, 7, 11),
  'E': n(0, 3, 4, 5, 9, 13), 'F': n(3, 4, 5, 9, 13), 'G': n(0, 1, 3, 4, 9, 13), 'H': n(1, 2, 4, 5, 9, 13),
  'I': n(0, 3, 7, 11), 'J': n(0, 1, 2, 13), 'K': n(4, 13, 5, 8, 10), 'L': n(0, 4, 13),
  'M': n(1, 2, 4, 13, 6, 8), 'N': n(1, 2, 4, 13, 6, 10), 'O': n(0, 1, 2, 3, 4, 13), 'P': n(2, 3, 4, 13, 5, 9),
  'Q': n(0, 1, 2, 3, 4, 13, 10), 'R': n(2, 3, 4, 13, 5, 9, 10), 'S': n(0, 1, 3, 4, 5, 9), 'T': n(3, 11, 7),
  'U': n(0, 1, 2, 4, 13), 'V': n(4, 13, 12, 8), 'W': n(1, 2, 4, 13, 12, 10), 'X': n(12, 8, 6, 10),
  'Y': n(6, 8, 11), 'Z': n(0, 3, 8, 12), '[': n(0, 3, 4, 13), '\\': n(6, 10), ']': n(0, 1, 2, 3),
  '^': n(12, 10), '_': n(0),
};

// A pen that walks ArashiJS's unit path (x 0..2, y 0..4, y down) and keeps the drawn strokes.
function pen(ox, oy, ux, uy, out) {
  let px = 0, py = 0;
  return {
    move(x, y) { px = x; py = y; },
    line(x, y) { out.push(ox + px * ux, oy + py * uy, ox + x * ux, oy + y * uy); px = x; py = y; },
    stroke(on, x, y) { if (on) this.line(x, y); else this.move(x, y); },
  };
}

// VADrawSegments: a digit is scale + 2 wide and 2 * scale + 4 tall, (x, y) its bottom left.
export function digitLines(digit, x, y, scale, out = []) {
  const s = DIGITS_7[digit];
  if (!s) return out;
  const u = (scale + 2) / 2, p = pen(x, y - 4 * u, u, u, out);
  p.move(2, 2);
  p.stroke(s[2], 2, 0); p.stroke(s[3], 0, 0); p.stroke(s[4], 0, 2); p.stroke(s[5], 0, 4);
  p.stroke(s[0], 2, 4); p.stroke(s[1], 2, 2);
  if (s[6]) p.line(0, 2);
  return out;
}

// VADrawNumber: digits run leftward from (x, y), scale + 7 apart.
export function numberLines(value, x, y, scale, out = []) {
  let num = Math.abs(Math.trunc(value));
  do {
    digitLines(num % 10, x, y, scale, out);
    num = Math.trunc(num / 10);
    x -= scale + 7;
  } while (num !== 0 && x > 0);
  return out;
}

// Seven digits with leading zeros, the low digit at x (Highscores.c draws 1000000, then 0, then the
// score over the same cells).
export function paddedNumberLines(value, x, y, scale, width = 7, out = []) {
  let num = Math.abs(Math.trunc(value));
  for (let k = 0; k < width; k++) {
    digitLines(num % 10, x, y, scale, out);
    num = Math.trunc(num / 10);
    x -= scale + 7;
  }
  return out;
}

// VADrawText: characters run rightward from (x, y), scale * 3 + 3 apart; upper case only. Like the
// original it stops at the first character that would not fit before `right`.
export function textLines(text, x, y, scale, out = [], right = Infinity) {
  const u = scale + 1, step = scale * 3 + 3;
  for (const ch of text.toUpperCase()) {
    if (x >= right - step) break;
    const s = CHARACTERS_14[ch];
    if (s) {
      const p = pen(x, y - 4 * u, u, u, out);
      if (s[0]) { p.move(0, 4); p.line(2, 4); }
      if (s[3]) { p.move(0, 0); p.line(2, 0); }
      p.move(1, 4);
      p.stroke(s[11], 1, 2); p.stroke(s[8], 2, 0); p.stroke(s[2], 2, 2); p.stroke(s[9], 1, 2);
      p.stroke(s[10], 2, 4);
      if (s[1]) p.line(2, 2);
      p.move(1, 0);
      p.stroke(s[7], 1, 2); p.stroke(s[12], 0, 4); p.stroke(s[13], 0, 2); p.stroke(s[5], 1, 2);
      p.stroke(s[6], 0, 0);
      if (s[4]) p.line(0, 2);
    }
    x += scale * 3 + 3;
  }
  return out;
}
