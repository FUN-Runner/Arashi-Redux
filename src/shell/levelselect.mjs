// SPDX-License-Identifier: GPL-2.0-only
// Choosing the starting level. Translated from STLevelSelect.c (CreateStable, DoLevelSelect,
// DrawLevelPresentation), Arashi 1.1.1, Copyright (c) 1991-1994 Juri Munkki and Mike Zimmerman (MIT).
// Arcade lists the levels the script allows for an Arcade start up to the highest level completed
// in the previous game (at least 9); Practice lists every Practice start up to level 95. Slot 0 is
// the saved game. The screen runs at 6 ticks per step (VA.FrameSpeed = 6), half the game's rate.
import { ANGLES, SINS, COSINS, FRAME } from '../core/grid.mjs';
import { createLevelScript, loadForSelect } from '../core/level.mjs';
import { BG1, BG2, DisplayList, byteColor } from './vector.mjs';
import { parseCall } from '../audio/sounds.mjs';

const MAXSELECTABLES = 96;
const SAVEDGAMECOLOR = 7;
export const TICKER = ' ARASHI *** Copyright 1991-1994 Project STORM Team, All Rights Reserved *** Version 1.1.1 *** Please select your starting level ***';

// CreateStable: slot 0 is the saved game; then the selectable levels in order.
export function createStable(data, restart, highestLastLevel, saved) {
  const highlvl = highestLastLevel < 9 ? 9 : highestLastLevel;
  const script = createLevelScript(data), stable = [];
  const savedField = loadForSelect(script, saved.lvnum, restart).lvField;
  stable.push({ levelnumber: saved.lvnum, levelresource: savedField, levelcolor: data.palettes[SAVEDGAMECOLOR][8], levelbonus: saved.score, saved: true });
  let next = 1, level = null, flag;
  do {
    do { level = loadForSelect(script, next, restart); next = level.lvNext; flag = level.flag; } while (flag === 0);
    if (flag === 1) {
      const colorId = level.lvColor === 5 ? level.lvColor + 128 : level.lvColor;   // grey for the invisible levels
      stable.push({ levelnumber: level.lvNumber, levelresource: level.lvField, levelcolor: data.palettes[colorId][8], levelbonus: level.lvStBonus });
    }
  } while (stable.length < MAXSELECTABLES && flag >= 0 && (level.lvNumber <= highlvl || restart));
  if (!restart && highlvl < stable[stable.length - 1].levelnumber) stable.pop();   // Arcade: not past the limit
  return stable;
}

// DrawLevelPresentation: the field shape in a box, from the integer sine tables.
export function presentationLines(dl, shape, offset, box) {
  let x = 0, y = 0, xmin = 0, ymin = 0, xmax = 0, ymax = 0, angle = 0;
  for (const a of shape.ang) {
    angle += a;
    while (angle < 0) angle += ANGLES;
    while (angle >= ANGLES) angle -= ANGLES;
    x += COSINS[angle]; y -= SINS[angle];
    if (x > xmax) xmax = x; if (y > ymax) ymax = y;
    if (x < xmin) xmin = x; if (y < ymin) ymin = y;
  }
  xmax += 512; ymax += 512; xmin -= 512; ymin -= 512;
  x = -Math.trunc((xmin + xmax) / 2);
  y = -Math.trunc((ymin + ymax) / 2);
  xmax -= xmin; ymax -= ymin;
  if (xmax < ymax) xmax = ymax;
  const bh = (box >> 1) + offset, bv = FRAME.bottom - box;
  dl.moveTo(Math.trunc((x * box) / xmax) + bh, Math.trunc((y * box) / xmax) + bv);
  angle = 0;
  for (const a of shape.ang) {
    angle += a;
    while (angle < 0) angle += ANGLES;
    while (angle >= ANGLES) angle -= ANGLES;
    x += COSINS[angle]; y -= SINS[angle];
    dl.lineTo(Math.trunc((x * box) / xmax) + bh, Math.trunc((y * box) / xmax) + bv);
  }
}

export class LevelSelect {
  // memory: { thelevel } — the original keeps the last position in a static variable.
  constructor(data, { restart = 0, highestLastLevel = 9, saved, memory = { thelevel: 0 }, frameCounter = 0 } = {}) {
    this.data = data;
    this.restart = restart;
    this.stable = createStable(data, restart, highestLastLevel, saved || data.savedGames[restart ? 'practice' : 'arcade']);
    this.lastSelect = this.stable.length - 1;
    this.memory = memory;
    this.box = FRAME.right / 5;                  // BoxSize: 128 on a 640-pixel frame
    this.theoffset = 0;
    this.direction = 0;
    this.memory.thelevel = Math.min(Math.max(this.memory.thelevel, 0), this.lastSelect);
    this.palette = data.palettes[128].slice(0, 10).map((c) => c.slice());
    this.colors = this.palette;
    this.dlist = new DisplayList();
    this.frameCounter = frameCounter;
    this.events = [];
    this.sounds = [];
    this.render();
  }

  get frame() { return FRAME; }
  get dl() { return this.dlist.frame; }
  stepTicks() { return 6; }
  get thelevel() { return this.memory.thelevel; }
  get current() { return this.stable[this.thelevel + (this.theoffset > this.box / 2 ? 1 : 0)]; }

  // input: { mx, choose, cancel, scroll } — mx is horizontal mouse movement in pixels; scroll is a
  // whole-level move (browser addition for keys and wheel). Returns { level, saved } when chosen,
  // 'cancel' to go back, else null.
  step(input = {}) {
    this.events = [];
    this.sounds = [];
    const reallevel = this.thelevel + (this.theoffset > this.box / 2 ? 1 : 0);
    if (input.cancel) return 'cancel';
    if (input.choose) {
      this.events.push('PhazerIn');
      this.sounds.push(parseCall('PhazerIn', 'A0'), parseCall('PhazerIn', 'B0'));
      const e = this.stable[reallevel];
      return { level: e.levelnumber, saved: !!e.saved };
    }
    const mh = Math.trunc(input.mx || 0);
    if (mh) {
      this.theoffset -= mh;
      this.direction = Math.trunc(this.direction / 2) + mh;
      if (this.direction === 0) this.direction = mh;
    } else if (this.theoffset !== 0) {
      this.theoffset -= this.direction;
      if (this.theoffset < 0) this.theoffset = 0;
      if (this.theoffset > this.box) this.theoffset = this.box;
    }
    if (input.scroll) { this.memory.thelevel += input.scroll; this.theoffset = 0; this.direction = 0; }
    while (this.theoffset < 0) { this.theoffset += this.box; this.memory.thelevel--; }
    if (this.memory.thelevel < 0) { this.memory.thelevel = 0; this.theoffset = 0; }
    while (this.theoffset >= this.box) { this.theoffset -= this.box; this.memory.thelevel++; }
    if (this.memory.thelevel >= this.lastSelect) { this.memory.thelevel = this.lastSelect; this.theoffset = 0; }
    this.frameCounter++;
    this.render();
    return null;
  }

  render() {
    const dl = this.dlist, box = this.box, f = FRAME;
    dl.clear();
    this.colors = this.palette.map((c) => c.slice());
    for (let i = 0; i < 6; i++) {
      const lvnum = this.thelevel + i - 2;
      if (lvnum >= 0 && lvnum <= this.lastSelect) {
        dl.color = i + 1;
        presentationLines(dl, this.data.shapes[this.stable[lvnum].levelresource], i * box - this.theoffset, box);
        this.colors[i + 1] = this.stable[lvnum].levelcolor.slice();
      }
    }
    const scale = Math.max(1, box >> 4), entry = this.current;
    this.numbers = [
      { value: entry.levelnumber, x: 2 * box + (box >> 1), y: f.bottom - 4 * scale, scale, color: byteColor(BG1) },
      { value: entry.levelbonus, x: 2 * box + (box >> 1) + 4 * scale, y: Math.trunc(f.bottom - box * 1.6), scale, color: byteColor(BG1) },
    ];
    dl.color = 0;
    let x = box * 2, y = f.bottom - box / 2;
    dl.moveTo(x, y); dl.lineTo(x + box, y); dl.lineTo(x + box, y - box); dl.lineTo(x, y - box); dl.lineTo(x, y);
    y -= box * 1.5;
    const info = f.right / 10;
    x = (f.right - info) >> 1;
    dl.moveTo(x, y); dl.lineTo(x + info, y); dl.lineTo(x + info, y - info); dl.lineTo(x, y - info); dl.lineTo(x, y);
    const small = Math.max(2, scale >> 2);
    const label = entry.saved ? 'Saved Game Score' : ' Starting Bonus ';
    this.texts = [
      { text: label, x: (f.right - ((small * 3 + 3) << 4)) >> 1, y: y - info - 3, scale: small, color: byteColor(BG1) },
      { text: 'Level number', x: (f.right - (small * 3 + 3) * 12) >> 1, y: y + small * 7 + 2, scale: small, color: byteColor(BG1) },
    ];
    // The ticker scrolls by one character per step (rotated by the frame counter).
    const tick = Math.max(2, Math.trunc(small / 3)), rot = this.frameCounter % TICKER.length;
    this.texts.push({ text: TICKER.slice(rot) + TICKER.slice(0, rot), x: 12, y: f.top + tick * 7 + box / 2, scale: tick, color: byteColor(BG2), clipRight: true });
  }

  staticScene() { return { lines: [], texts: this.texts, numbers: this.numbers }; }
}
