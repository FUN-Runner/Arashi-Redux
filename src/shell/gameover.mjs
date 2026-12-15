// SPDX-License-Identifier: GPL-2.0-only
// Game over and the score tables. Translated from Highscores.c (Highscores, Ranking, ScrollScores,
// WriteCongrats, WriteCongrats2, WriteNoCongrats, GetInitials), Arashi 1.1.1, Copyright (c)
// 1990-1994 Juri Munkki and Jaf (MIT). Arcade and Practice keep separate tables of 50 (SCOR 128
// and 129); entry 0 is never shown.
import { ANGLES, SINS, COSINS, FRAME } from '../core/grid.mjs';
import { VARandomGenerator } from '../core/rng.mjs';
import { FONT_SCALE, BG2, DisplayList, Fractals, Explosions, textBlock, byteColor } from './vector.mjs';
import { LogoSweep, VERTICAL } from './logo.mjs';
import { titlePalette } from './title.mjs';
import { parseCall } from '../audio/sounds.mjs';

export const TABLE_SIZE = 51;
const OWN = 2 * 9, RANK_COLOUR = 4 * 9, GAMEOVERDELAY = 60, MAXROTLETTER = 20, SUBROTATION = 5;
const FIRST = 64, LAST = 93;                     // the letter ring runs '@' to ']'

// Ranking: the first entry the score beats (strictly greater); entries below move down one and the
// new one gets a blank name. Returns 51 when the score does not make the table.
export function ranking(table, score) {
  let pos = 51;
  for (let i = 50; i > 0; i--) if (score > table[i].score) pos = i;
  if (pos === 51) return pos;
  for (let i = 50; i > pos; i--) table[i] = { score: table[i - 1].score, name: table[i - 1].name };
  table[pos] = { score, name: '      ' };
  return pos;
}

export class GameOver {
  constructor(data, { score, restart = 0, table, rngSeed = 1 }) {
    this.data = data;
    this.restart = restart;
    this.score = score;
    this.table = table.map((e) => ({ ...e }));
    this.rank = ranking(this.table, score);
    this.rng = new VARandomGenerator(rngSeed);
    this.fractals = new Fractals(this.rng);
    this.explosions = new Explosions(data.explosions);
    this.colors = titlePalette(data);
    this.dlist = new DisplayList();
    this.texts = [];
    this.numbers = [];
    this.stage = 'blank';                        // the VAStep before the screen is cleared
    this.events = [];
    this.sounds = [];
    this.entered = false;
    this.ticks = 3;
  }

  get frame() { return FRAME; }
  get dl() { return this.dlist.frame; }
  stepTicks() { return this.ticks; }
  staticScene() {
    // The entry box is drawn into the background plane in colour 8 (VA.field 1, offset 1).
    const lines = [], b = this.stage === 'initials' ? this.boxLines : [];
    for (let i = 0; i < b.length; i += 4) lines.push(b[i], b[i + 1], b[i + 2], b[i + 3], 8);
    return { lines, texts: this.texts.concat(this.ringTexts || []), numbers: this.numbers };
  }

  // input: { any, mx, click, key, enter, backspace }. Returns 'done' when the sequence is over;
  // this.table then holds the table to keep (unchanged when the score did not make it).
  // Sound Kit calls, as in the game (Game.sound).
  sound(id, ...calls) { this.events.push(id); for (const c of calls) this.sounds.push(parseCall(id, c)); }

  step(input = {}) {
    this.events = [];
    this.sounds = [];
    this.dlist.clear();
    this.ticks = 3;
    let out = null;
    switch (this.stage) {
      case 'blank':
        this.stage = 'logo';
        this.logo = new LogoSweep(this.data.logos.gameOver, VERTICAL, this.fractals);
        break;
      case 'logo':
        if (input.any || this.logo.done || !this.logo.step(this.dlist)) this.startMessage();
        break;
      case 'nocongrats':
        if (!(this.rng.posRandom() % 5)) this.firework();
        if (input.any || ++this.count >= GAMEOVERDELAY) out = 'done';
        break;
      case 'scroll':
        this.scrollStep(input);
        break;
      case 'initials':
        out = this.initialsStep(input);
        break;
      default:
        out = 'done';
    }
    this.explosions.step(this.dlist);
    return out;
  }

  firework() {
    const x = this.rng.posRandom() % FRAME.right, y = this.rng.posRandom() % FRAME.bottom, c = this.rng.posRandom() % 7;
    this.explosions.add(x, y, 2, c);
  }

  // WriteCongrats / WriteCongrats2 / WriteNoCongrats: each line in BG2 with a copy one pixel right
  // in colour 4.
  startMessage() {
    this.logo = null;
    const f = FRAME, practice = this.restart;
    const block = (id, x, y) => textBlock(this.data.texts[id], x, y, FONT_SCALE, BG2, FONT_SCALE * 10, { doubleStrike: true, strikeColorByte: RANK_COLOUR });
    if (this.rank < 11) this.texts = block(practice ? 1010 : 1000, Math.trunc(practice ? f.right / 4 : f.right / 3.5), f.bottom >> 3);
    else if (this.rank < 51) this.texts = block(practice ? 136 : 132, Math.trunc(practice ? f.right / 4 : f.right / 3.5), f.bottom >> 3);
    else {
      this.texts = block(133, f.right >> 2, f.bottom >> 2);
      const y = f.bottom >> 1;
      this.texts.push({ text: 'score', x: f.right >> 2, y, scale: FONT_SCALE, color: byteColor(OWN) });
      this.numbers = [{ value: this.score, x: f.right >> 1, y, scale: FONT_SCALE * 2, color: byteColor(OWN), pad: 7 }];
      this.stage = 'nocongrats';
      this.count = 0;
      return;
    }
    this.stage = 'scroll';
    this.del = 20;
    this.doneloop = Math.min(0, -(this.rank - 4));
    this.sy = f.bottom;
    this.headTexts = this.texts;
  }

  // ScrollScores: the table scrolls up 20 pixels per step, slowly at first (a delay of 20 ticks,
  // one less each step), until the new entry is near the top. Any input skips the delay.
  scrollStep(input) {
    const f = FRAME, num = FONT_SCALE * 2, rowH = num * 4 + 4;
    this.sy -= rowH;
    if (this.sy < f.bottom / 4) this.doneloop++;
    let done = this.doneloop > 0;
    if (this.sy < f.bottom / 4 + rowH && this.rank < 4) done = true;
    this.sound('Bonk', 'A1');
    this.del = Math.max(0, this.del - 1);
    if (input.any) this.del = 0;
    this.ticks = this.del + 2;
    this.texts = this.headTexts.slice();
    this.numbers = [];
    for (let i = 1; i <= this.rank + 2 && i < 51; i++) {
      const y = this.sy + (i - 1) * rowH;
      if (y >= f.bottom / 4 && y < f.bottom - rowH) {
        this.numbers.push({ value: i, x: Math.trunc(f.right / 3), y: y - 1, scale: FONT_SCALE, color: byteColor(RANK_COLOUR) });
        const own = i === this.rank;
        this.texts.push({ text: own ? '.....' : this.table[i].name.slice(0, 5), x: (f.right >> 1) + 6 * num, y, scale: FONT_SCALE, color: byteColor(own ? OWN : BG2), row: own ? 'own' : i });
        this.numbers.push({ value: own ? this.score : this.table[i].score, x: f.right >> 1, y, scale: num, color: byteColor(own ? OWN : BG2), pad: 7 });
        if (own) this.ranky = y;
      }
    }
    if (done) this.startInitials();
  }

  // GetInitials: a ring of letters turned with the mouse; the letter in front is taken with a click,
  // or letters are typed. Five letters or Return finish.
  startInitials() {
    this.stage = 'initials';
    this.index = 0;
    this.name = [' ', ' ', ' ', ' ', ' ', ' '];
    this.bigrotho = 0;
    this.history = 0;
    this.olddirection = 1;
    this.rotho = 90;
    this.oldrotho = 1;
    // The original leaves its first ring letter uninitialised; 'I' puts 'A' in front once the ring
    // settles (docs/M3A_FIDELITY.md).
    this.bar = 'I'.charCodeAt(0);
    this.currentchar = '@';
    this.rankx = (FRAME.right >> 1) + 6 * FONT_SCALE * 2;
    this.typed = [];
    const num = FONT_SCALE * 2, vx = num * 3 + 3 + 12, vy = num * 4 + 4 + 14;
    const x = (FRAME.right >> 1) - (vx >> 1) - 4;
    const y = Math.trunc(FRAME.bottom / 5) + Math.trunc((150 * FRAME.right) / (Math.trunc(SINS[90] / 2) + 500)) - num * 4 - 5;
    this.boxLines = [x, y - 7, x + vx, y - 7, x, y - 6, x, y - 7, x + vx, y - 6, x + vx, y - 7, x, y + vy - 7, x + vx, y + vy - 7, x, y + vy - 7, x, y + vy - 8, x + vx, y + vy - 8, x + vx, y + vy - 7];
    this.ringTexts = [];
  }

  initialsStep(input) {
    let done = false;
    if (input.click) {
      this.sound('Springy', 'A1');
      this.name[this.index] = this.currentchar;
      this.typed[this.index] = this.currentchar;
      if (++this.index === 5) done = true;
    }
    if (input.enter) done = true;
    else if (input.backspace) {
      if (this.index > 0) { this.sound('Whiz', 'B1'); this.index--; this.name[this.index] = ' '; this.typed[this.index] = '.'; }
    } else if (input.key) {
      this.sound('Bonk', 'A1');
      const ch = input.key.toUpperCase();
      this.name[this.index] = ch;
      this.typed[this.index] = ch;
      if (++this.index === 5) done = true;
    }
    // The ring: mouse movement turns it (at most one letter per step); left alone it settles.
    let delta = Math.trunc(input.mx || 0) + this.history;
    this.history = delta;
    if (delta > MAXROTLETTER) delta = MAXROTLETTER;
    if (delta < -MAXROTLETTER) delta = -MAXROTLETTER;
    this.history -= delta;
    this.history = Math.trunc((this.history * 3) / 4);
    if (delta) { this.olddirection = delta > 0 ? SUBROTATION : -SUBROTATION; this.bigrotho += delta; }
    else if ((this.rotho + ANGLES) % 4 !== 1) this.bigrotho += this.olddirection;
    this.bigrotho %= SUBROTATION * ANGLES;
    this.rotho = Math.trunc(this.bigrotho / SUBROTATION);
    if (this.rotho >= ANGLES) this.rotho -= ANGLES;
    if (this.rotho < 0) this.rotho += ANGLES;
    if (this.rotho !== this.oldrotho) this.drawRing();
    this.renderOwnName();
    if (done) {
      this.table[this.rank] = { score: this.score, name: this.name.join('') };
      this.entered = true;
      return 'done';
    }
    return null;
  }

  drawRing() {
    const direction = this.oldrotho < this.rotho ? -1 : 1, rotstep = 4 * direction;
    this.oldrotho = this.rotho;
    let ang = this.rotho;
    const f = FRAME, num = FONT_SCALE * 2;
    this.ringTexts = [];
    for (let i = 0; i < ANGLES; i += 4) {
      if (ang >= ANGLES) ang -= ANGLES;
      if (ang < 0) ang += ANGLES;
      const x = Math.trunc(COSINS[ang] / 2), y = Math.trunc(SINS[ang] / 2) + 500;
      const front = ang > 87 && ang < 92, letter = String.fromCharCode(this.bar);
      if (front) this.currentchar = letter;
      this.ringTexts.push({ text: letter, x: (f.right >> 1) + Math.trunc((x * f.right) / y), y: Math.trunc(f.bottom / 5) + Math.trunc((150 * f.right) / y), scale: y < 500 ? num + 1 : num, color: byteColor(front ? OWN : BG2) });
      this.bar += direction;
      if (this.bar < FIRST) this.bar = LAST;
      if (this.bar > LAST) this.bar = FIRST;
      ang += rotstep;
    }
  }

  renderOwnName() {
    this.texts = this.texts.filter((t) => t.row !== 'own');
    for (let k = 0; k < 5; k++) {
      const ch = this.typed[k] || '.';
      this.texts.push({ text: ch, x: this.rankx + (FONT_SCALE * 3 + 3) * k, y: this.ranky, scale: FONT_SCALE, color: byteColor(OWN), row: 'own' });
    }
  }

}
