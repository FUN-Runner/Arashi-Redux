// SPDX-License-Identifier: GPL-2.0-only
// The title loop ("attract mode"). Translated from Flashmain.c (MainTitle, lightning, Text),
// RectZoom.c (the zooming box), Highmain.c (top-10 page) and the demo call of GameLoop.c,
// Arashi 1.1.1, Copyright (c) 1991-1994 Juri Munkki, Jaf and the Project STORM team (MIT).
// One step() is one VAStep of the original (3 ticks). The loop runs:
//   erase, lightning, logo sweep, pause, lightning, demo game, zoom box with four text pages,
//   zoom to the high-score page, top 10 with fireworks, erase, and again.
import { VARandomGenerator } from '../core/rng.mjs';
import { Game } from '../core/game.mjs';
import { FRAME } from '../core/grid.mjs';
import { MAX_SCALE, FONT_SCALE, BG2, DisplayList, Fractals, Explosions, textBlock, byteColor } from './vector.mjs';
import { LogoSweep, HORIZONTAL } from './logo.mjs';
import { parseCall } from '../audio/sounds.mjs';

const NOEVENT = 0, LIGHTNING = 1, ZOOMSTART = 6, DELAY = 7;
const DELAYTIME = 110;
const ZOOMSTEPS = 20, JITTERTIME = 6;
const MAXINTENSITY = 65535;
const RECT_MAPPINGS = [[1, 2, 3, 0], [3, 0, 1, 2], [2, 3, 0, 1], [2, 1, 0, 3], [0, 3, 2, 1]];

export function titlePalette(data) {
  const p = data.palettes[1002].slice(0, 10).map((c) => c.slice());
  p[8] = [65535, 0, 0];                          // Flashmain.c main(): colour 8 red
  return p;
}

export class TitleSequence {
  // rngSeed stands in for the tick count the original seeds QuickDraw's generator with.
  constructor(data, { rngSeed = 1, restart = 0, scoreTable = null } = {}) {
    this.data = data;
    this.rng = new VARandomGenerator(rngSeed);  // QuickDraw Random() and FastRandom() share it
    this.fractals = new Fractals(this.rng);
    this.palette = titlePalette(data);
    this.colors = this.palette.map((c) => c.slice());
    this.dlist = new DisplayList();
    this.explosions = new Explosions(data.explosions);
    this.restart = restart;
    this.scoreTable = scoreTable || data.scoreTables[restart ? 'practice' : 'arcade'];
    this.mainStage = 0;
    this.specialEvent = NOEVENT;
    this.loop = 0;
    this.boxActive = false;
    this.fireworksActive = false;
    this.zoom = { left: 0, top: 0, right: 0, bottom: 0 };
    this.phaze = 0;
    this.from = []; this.to = []; this.mid = [];
    this.mapping = RECT_MAPPINGS[0];
    this.texts = [];                             // static text: [{ page, text, x, y, scale, color }]
    this.numbers = [];
    this.logo = null;
    this.demo = null;
    this.idle = 0;
    this.events = [];
    this.sounds = [];
    this.stepCount = 0;
  }

  get frame() { return FRAME; }
  get dl() { return this.demo ? this.demo.dl : this.dlist.frame; }
  stepTicks() { return 3; }
  get screenColors() { return this.demo ? this.demo.colors : this.colors; }

  staticScene() {
    if (this.demo) return this.demo.staticScene();
    return { lines: [], texts: this.texts, numbers: this.numbers };
  }

  // What the original does after a game: the top 10 (with any new name) stays up a while, then the
  // loop starts again from the beginning.
  afterGame(scoreTable) {
    this.scoreTable = scoreTable;
    this.mainStage = 16;
    this.specialEvent = DELAY;
    this.loop = -DELAYTIME;
    this.texts = [];
    this.numbers = [];
    this.highMain();
  }

  // input: { start, quit } — any key or click starts a game; Q, Escape or Return leaves.
  step(input = {}) {
    this.events = [];
    this.sounds = [];
    this.stepCount++;
    if (this.demo) {
      if (input.start) { this.endDemo(); return 'start'; }   // GamePeekEvent stops the demo
      this.demo.step();
      this.events = this.demo.events;
      this.sounds = this.demo.sounds;
      if (this.demo.phase === 'over') this.endDemo();
      return null;
    }
    if (input.start) return 'start';
    if (input.quit) return 'quit';
    this.dlist.clear();
    if (this.idle > 0) this.idle--;
    else if (this.logo) this.stepLogo();
    else this.mainTitle();
    this.explosions.step(this.dlist);
    return null;
  }

  endDemo() {
    this.demo = null;
    this.texts = [];                             // VAEraseBuffer
    this.numbers = [];
    this.palette = titlePalette(this.data);
    this.colors = this.palette.map((c) => c.slice());
    this.mainStage++;
    this.idle = 2;                               // the VAStep after the demo and the main loop's
  }

  mainTitle() {
    switch (this.specialEvent) {
      case DELAY:
        this.loop += 5;
        if (this.loop >= DELAYTIME) { this.loop = 0; this.specialEvent = NOEVENT; }
        if (this.fireworksActive) {
          this.loop -= 4;
          if (!(this.rng.posRandom() % 9)) this.firework();
        }
        if (this.boxActive) this.drawBox();
        return;
      case LIGHTNING:
        this.drawLightning();
        return;
      case ZOOMSTART:
        this.drawZoomer();
        return;
      default:
        break;
    }
    switch (this.mainStage) {
      case 0:
        this.boxActive = false;
        this.fireworksActive = false;
        this.erase();
        this.specialEvent = DELAY;
        break;
      case 1: case 4:
        this.lightning();
        break;
      case 2:
        this.hitBlast();
        this.logo = new LogoSweep(this.data.logos.title, HORIZONTAL, this.fractals);
        this.stepLogo();
        return;                                  // MainStage advances when the sweep is over
      case 5: {
        this.hitBlast();
        // PlayDemoGame: TickCount() & 7, halved, picks one of the four demos for levels 16 to 22.
        const id = 128 + ((this.rng.posRandom() & 7) >> 1);
        this.demoId = id;
        this.demo = new Game(this.data, { playback: this.data.demos[id], restart: this.restart, scoreTable: this.scoreTable });
        return;                                  // MainStage advances when the demo ends
      }
      case 6:
        this.zoom = { left: FRAME.left + Math.trunc(FRAME.right / 12), right: FRAME.right - Math.trunc(FRAME.right / 12), top: FRAME.top + Math.trunc(FRAME.bottom / 12), bottom: FRAME.bottom - Math.trunc(FRAME.bottom / 12) };
        this.initZoomer();
        break;
      case 7: case 9: case 11: case 13:
        this.text((this.mainStage - 7) / 2, BG2);
        this.specialEvent = DELAY;
        break;
      case 8: case 10: case 12: case 14:
        this.text((this.mainStage - 8) / 2, 255);
        this.initZoomer();
        break;
      case 15:
        this.highMain();
        this.specialEvent = DELAY;
        this.fireworksActive = true;
        break;
      case 16:
        this.boxActive = false;
        this.fireworksActive = false;
        this.erase();
        break;
      default:
        break;
    }
    this.mainStage++;
    if (this.mainStage === 17) this.mainStage = 0;
  }

  stepLogo() {
    if (!this.logo.done && this.logo.step(this.dlist)) return;
    // titlemain has returned: the palette is set again and the pause begins.
    this.logo = null;
    this.colors = this.palette.map((c) => c.slice());
    this.specialEvent = DELAY;
    this.mainStage++;
  }

  erase() { this.texts = []; this.numbers = []; }
  // Sound Kit calls, as in the game (Game.sound).
  sound(id, ...calls) { this.events.push(id); for (const c of calls) this.sounds.push(parseCall(id, c)); }
  hitBlast() { this.sound('Blast', 'A999', 'B999!'); }
  firework() {
    const x = this.rng.posRandom() % FRAME.right, y = this.rng.posRandom() % FRAME.bottom, c = this.rng.posRandom() % 7;
    this.explosions.add(x, y, 2, c);
  }

  // Text(): a TEXT page inside the zoom box at scale 2, each line drawn twice one pixel apart.
  // Drawing it again in colour 255 (the background) erases it.
  text(page, colorByte) {
    if (colorByte === 255) { this.texts = this.texts.filter((t) => t.page !== page); return; }
    const items = textBlock(this.data.texts[128 + page], this.zoom.left + MAX_SCALE, this.zoom.top + 2 * MAX_SCALE, FONT_SCALE, colorByte, FONT_SCALE * 10, { doubleStrike: FONT_SCALE >= 2 });
    for (const it of items) this.texts.push({ ...it, page });
  }

  // HighMain / DisplayScores: header, then entries 1 to 10, names at the centre, scores to their left.
  highMain() {
    this.texts = this.texts.filter((t) => t.page !== 'hi');
    this.numbers = [];
    const header = this.data.texts[this.restart ? 1011 : 1001], scale = FONT_SCALE + 1;
    const x = (FRAME.right >> 1) - Math.trunc((header.length * (scale * 3 + 3)) / 2);
    for (const it of textBlock(header, x, Math.trunc(FRAME.bottom / 6), scale, BG2, scale * 10, { doubleStrike: true })) this.texts.push({ ...it, page: 'hi' });
    for (let i = 1; i < 11; i++) {
      const y = (FRAME.bottom >> 2) + FONT_SCALE * 10 * i, e = this.scoreTable[i];
      this.texts.push({ text: e.name.slice(0, 5), x: FRAME.right >> 1, y, scale: FONT_SCALE, color: byteColor(BG2), page: 'hi' });
      this.numbers.push({ value: e.score, x: Math.trunc(FRAME.right / 2.5), y, scale: FONT_SCALE * 2, color: byteColor(BG2) });
    }
  }

  // ---- lightning (Flashmain.c) ---------------------------------------------------------------
  lightning() {
    this.initializeLightning();
    this.specialEvent = LIGHTNING;
    this.discharge = 0;
    this.lightninghit = false;
    this.intensity = 0;
    this.block = 10;
    this.blockspeed = Math.trunc(this.maxsegments / 8) + 1;
    this.drawLightning();
  }

  initializeLightning() {
    const N = 200, px = new Array(N).fill(0), py = new Array(N).fill(0), ls = new Array(N).fill(0), le = new Array(N).fill(0);
    let segment = 1, current = 0, hitground = false, forkedlast = true, forkprob = 15;
    px[0] = FRAME.right >> 1;
    py[0] = -20;
    while (!hitground && segment < N - 1) {
      ls[segment] = current;
      le[segment] = segment;
      if (this.rng.random() % forkprob === 0 && !forkedlast) {
        current--;
        forkedlast = true;
        forkprob += 150;
      } else {
        forkedlast = false;
        forkprob -= 1;
        if (forkprob < 5) forkprob = 5;
      }
      const side = this.rng.random() % 2 ? 1 : -1;
      const a = ls[segment], b = ls[current];
      px[a] = px[b] + side * (2 + (this.rng.posRandom() % 30));
      py[a] = py[b] + 20 + (this.rng.posRandom() % 10);
      if (py[a] > FRAME.bottom) hitground = true;
      segment++;
      current++;
    }
    ls[segment] = 0;
    le[segment] = 0;
    Object.assign(this, { px, py, ls, le, maxsegments: segment });
  }

  drawLightning() {
    if (this.intensity || !this.lightninghit) {
      if (!this.lightninghit) this.block += this.blockspeed;
      else if (this.discharge < this.maxsegments) this.discharge += this.blockspeed;
      this.lightningEffect();
      this.flashEffect();
    } else this.specialEvent = NOEVENT;
  }

  lightningEffect() {
    const { px, py, ls, le } = this, dl = this.dlist, at = (arr, i) => arr[i] || 0;
    dl.color = 2;
    for (let i = this.discharge; i < this.block; i++) {
      if (i < this.maxsegments && at(px, at(le, i)) !== 0 && at(px, at(ls, i)) !== 10 && at(py, at(le, i)) !== 0) {
        dl.line(at(px, at(ls, i)), at(py, at(ls, i)), at(px, at(le, i)), at(py, at(le, i)));
      } else {
        if (!this.lightninghit) this.intensity += MAXINTENSITY;
        this.lightninghit = true;
      }
    }
    for (let i = this.discharge; i < this.block && i < px.length; i++) {
      const k = at(ls, i);
      if (px[k] !== 0) {
        px[k] += this.rng.random() % 4;
        py[k] += this.rng.random() % 4;
      }
    }
  }

  // The background (colour 9) flashes blue-white and fades by a third each step.
  flashEffect() {
    if (this.intensity > MAXINTENSITY) this.intensity = MAXINTENSITY;
    this.colors[9] = [Math.trunc(this.intensity / 2), Math.trunc(this.intensity / 2), this.intensity];
    this.intensity = Math.trunc((this.intensity * 2) / 3);
  }

  // ---- zoom box (RectZoom.c) -----------------------------------------------------------------
  initZoomer() {
    this.specialEvent = ZOOMSTART;
    this.boxActive = true;
    this.drawZoomer();
  }

  drawZoomer() {
    if (!this.phaze) {
      const corners = (r) => [[r.left, r.top], [r.left, r.bottom], [r.right, r.bottom], [r.right, r.top]];
      this.from = corners(this.zoom); this.to = corners(this.zoom); this.mid = corners(this.zoom);   // InitZoomRect
      if (this.mainStage >= 13) {
        this.zoom = { right: FRAME.right - Math.trunc(FRAME.right / 12), bottom: FRAME.bottom - (FRAME.bottom >> 2), left: FRAME.left + Math.trunc(FRAME.right / 12), top: FRAME.top + Math.trunc(FRAME.bottom / 12) };
      } else {
        const w = 22 * (FONT_SCALE * 3 + 3), left = this.rng.posRandom() % (FRAME.right - w);
        const top = this.rng.posRandom() % (FRAME.bottom - 90 * FONT_SCALE);
        this.zoom = { left, right: left + w, top, bottom: top + 80 * FONT_SCALE };
      }
      this.from = this.to.map((p) => p.slice());                 // NewZoomRect
      this.to = corners(this.zoom);
      this.mapping = RECT_MAPPINGS[this.rng.posRandom() % RECT_MAPPINGS.length];
      this.phaze = ZOOMSTEPS + 1;
    }
    this.drawZoom();
    if (!this.phaze) { this.sound('PhazerOut', 'B0'); this.specialEvent = NOEVENT; }
  }

  drawZoom() {
    const dl = this.dlist;
    dl.color = 2;
    if (this.phaze > 0) {
      this.phaze--;
      for (let i = 0; i < 4; i++) {
        const f = this.from[this.mapping[i]], t = this.to[i];
        this.mid[i] = [t[0] + Math.trunc((this.phaze * (f[0] - t[0])) / ZOOMSTEPS), t[1] + Math.trunc((this.phaze * (f[1] - t[1])) / ZOOMSTEPS)];
      }
    }
    if (this.phaze > JITTERTIME && this.phaze < ZOOMSTEPS - JITTERTIME) {
      dl.moveTo(this.mid[3][0], this.mid[3][1]);
      for (let i = 0; i < 4; i++) dl.lineTo(this.mid[i][0], this.mid[i][1]);
    } else {
      const siz = (this.phaze >= ZOOMSTEPS - JITTERTIME ? ZOOMSTEPS - this.phaze : this.phaze) + 7;
      for (let i = 0; i < 4; i++) {
        const a = this.mid[i], b = this.mid[(i + 1) & 3];
        this.fractals.line(dl, a[0], a[1], b[0], b[1], 1 << siz, 5);
      }
    }
  }

  drawBox() {
    const dl = this.dlist, z = this.zoom;
    dl.color = 2;
    dl.line(z.left, z.top, z.right, z.top);
    dl.line(z.left, z.top, z.left, z.bottom);
    dl.line(z.right, z.bottom, z.right, z.top);
    dl.line(z.right, z.bottom, z.left, z.bottom);
  }
}
