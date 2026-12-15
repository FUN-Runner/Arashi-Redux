// SPDX-License-Identifier: GPL-2.0-only
// Shared drawing helpers for the screens around the game (title, level select, game over).
// Translated from the VA kit of the original Arashi 1.1.1 (VAFractalLine.c, VAExplode.c, VALines.c,
// VA7Segment.c, VA14Segment.c), Copyright (c) 1989-1993 Juri Munkki (MIT).
// A screen builds a display list each step ({ lines, spots, pixels }, coordinates in the original
// 640 x 480 frame, colours are palette entries 0..9) and keeps "static" drawings (text and numbers
// written straight into the frame buffer in the original) in plain lists.
import { ANGLES, SINS, FRAME } from '../core/grid.mjs';
export const MAX_SCALE = 13;                   // Flashmain.c InitScale on 640 x 480
export const FONT_SCALE = 2;                   // Getfontscale() = MaxScale / 6
export const BG1 = 127, BG2 = 191, BGC = 255;  // background colour bytes (VA.h)

// Text and numbers are written straight into the 8-bit frame buffer; the byte's palette entry is
// that of the animated field unless that field is 7, else one of the three background colours.
export function byteColor(v) {
  if ((v & 7) !== 7) return v & 7;
  return v < 128 ? 7 : v < 192 ? 8 : 9;
}

export class DisplayList {
  constructor() { this.clear(); this.x = 0; this.y = 0; this.color = 0; }
  clear() { this.lines = []; this.spots = []; this.pixels = []; }
  moveTo(x, y) { this.x = x; this.y = y; }
  lineTo(x, y) { this.line(this.x, this.y, x, y); this.x = x; this.y = y; }
  line(x1, y1, x2, y2) { if (this.color !== 7) this.lines.push(x1, y1, x2, y2, this.color); }
  pixel(x, y) {
    if (this.color !== 7 && x >= FRAME.left && x < FRAME.right && y >= FRAME.top && y < FRAME.bottom) this.pixels.push(x, y, this.color);
  }
  get frame() { return { lines: this.lines, spots: this.spots, pixels: this.pixels }; }
}

// VAFractalLine: a line whose midpoints are pushed sideways by a jitter table, recursively.
// The table is built once from the random generator (VAInitFractalLines).
export class Fractals {
  constructor(rng) {
    this.rng = rng;
    this.jitter = new Int8Array(256);
    for (let i = 0; i < 256; i++) {
      const a = ((rng.random() >> 4) & 15), b = SINS[rng.posRandom() % ANGLES];
      this.jitter[i] = Math.trunc((a * b) / 256);
    }
    this.point = 0;
  }

  line(dl, x1, y1, x2, y2, factor, level) {
    this.factor = factor;
    this.step = this.rng.random();
    this.level = level;
    dl.moveTo(x1, y1);
    this.sizzle(dl, x1, y1, x2, y2);
  }

  sizzle(dl, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    // The index is the first byte of a 16-bit int in memory: the high byte on the 68000.
    const sizzler = this.jitter[((this.point & 0xffff) >> 8) & 0xff];
    this.point = (this.point + this.step) & 0xffff;
    const midx = x1 + (dx >> 1) + Math.trunc((dy * sizzler) / this.factor);
    const midy = y1 + (dy >> 1) - Math.trunc((dx * sizzler) / this.factor);
    if (--this.level > 0) {
      this.sizzle(dl, x1, y1, midx, midy);
      this.sizzle(dl, midx, midy, x2, y2);
    } else {
      dl.lineTo(midx, midy);
      dl.lineTo(x2, y2);
    }
    this.level++;
  }
}

// VAExplosion: precomputed pixel bursts (GNRL 1000-1003), one frame per step.
export class Explosions {
  constructor(tables) { this.tables = tables; this.list = []; }
  add(x, y, size, color) { if (this.list.length < 30) this.list.push({ x, y, size, color, frame: 0 }); }
  step(dl) {
    for (let n = 0; n < this.list.length; n++) {
      const e = this.list[n], frames = this.tables[e.size], frame = frames[e.frame];
      dl.color = e.color;
      for (let i = 0; i < frame.length; i += 2) dl.pixel(e.x + frame[i], e.y + frame[i + 1]);
      if (++e.frame >= frames.length) { this.list[n] = this.list[this.list.length - 1]; this.list.pop(); n--; }
    }
  }
}

// Text written into the frame buffer line by line (Flashmain.c Text, Highscores.c WriteCongrats):
// returns { text, x, y, scale, color } items, one per non-empty line, each line `lineStep` lower.
export function textBlock(text, x, y, scale, colorByte, lineStep, { doubleStrike = false, strikeColorByte = colorByte } = {}) {
  const out = [];
  let rest = text;
  for (;;) {
    const cr = rest.indexOf('\r');
    if (cr < 0) break;
    const line = rest.slice(0, cr);
    if (line.length) {
      out.push({ text: line, x, y, scale, color: byteColor(colorByte) });
      if (doubleStrike) out.push({ text: line, x: x + 1, y, scale, color: byteColor(strikeColorByte) });
    }
    y += lineStep;
    rest = rest.slice(cr + 1);
  }
  return out;
}

// VADrawNumber(1000000) + VADrawNumber(0) + VADrawNumber(score): the score with leading zeros to
// seven digits, digits stepping left from x by scale + 7 (Highscores.c).
export function paddedNumber(value, x, y, scale, color) {
  return { value, x, y, scale, color, pad: 7 };
}
