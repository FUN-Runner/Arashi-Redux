// SPDX-License-Identifier: GPL-2.0-only
// Title branding (M3C). The owner chose B ("outline") on 2026-12-15; it is the default with every
// renderer. The original title, and alternatives A and C, stay selectable. The original title is untouched: the PICT 131
// lettering, the lightning and the sweep run exactly as before, and the "classic" treatment adds
// nothing. A candidate adds a small "REDUX" mark under the original logo once the sweep has lit
// every logo segment, revealed with the logo's own treatment (each stroke sizzles, then turns solid)
// and gone when the logo goes. It only reads the title's state: the title's steps, timing and random
// numbers are the same with any candidate (it has its own generator for the sizzle).
//
//   rule      a thin rule under the logo and small angular capitals, centred
//   outline   larger slanted capitals drawn as double strokes, echoing the logo's outlined letters,
//             aligned to the logo's right edge
//   segment   the angular capitals drawn as broken, segment-display strokes (like the score digits),
//             widely spaced across half the logo between two short dashes
// The angular letters are drawn for this project on a 6 x 10 grid; they are not a font.
import { VARandomGenerator } from '../core/rng.mjs';
import { DisplayList, Fractals } from './vector.mjs';

export const TITLE_TREATMENTS = ['classic', 'rule', 'outline', 'segment'];
export const TITLE_TREATMENT_LABELS = {
  outline: 'Arashi Redux (B, default)',
  classic: 'Original Arashi title',
  rule: 'Alternative A: rule + small REDUX',
  segment: 'Alternative C: segment-style REDUX',
};

// Strokes on a 6 x 10 grid (y down), one polyline per array.
const LETTERS = {
  R: [[[0, 10], [0, 0], [5, 0], [6, 1], [6, 4], [5, 5], [0, 5]], [[3, 5], [6, 10]]],
  E: [[[6, 0], [0, 0], [0, 10], [6, 10]], [[0, 5], [4, 5]]],
  D: [[[0, 0], [4, 0], [6, 2], [6, 8], [4, 10], [0, 10], [0, 0]]],
  U: [[[0, 0], [0, 8], [2, 10], [4, 10], [6, 8], [6, 0]]],
  X: [[[0, 0], [6, 10]], [[6, 0], [0, 10]]],
};

function letterSegments(word, x0, y0, unit, gap, slant = 0) {
  const segs = [];
  let x = x0;
  for (const ch of word) {
    for (const line of LETTERS[ch]) {
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, ay] = line[i], [bx, by] = line[i + 1];
        const px = (gx, gy) => x + gx * unit + (10 - gy) * unit * slant;
        segs.push({ x: px(ax, ay), y: y0 + ay * unit, x2: px(bx, by), y2: y0 + by * unit });
      }
    }
    x += 6 * unit + gap;
  }
  return segs;
}

function bounds(segs) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const s of segs) {
    left = Math.min(left, s.x, s.x + s.sx); right = Math.max(right, s.x, s.x + s.sx);
    top = Math.min(top, s.y, s.y + s.sy); bottom = Math.max(bottom, s.y, s.y + s.sy);
  }
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}

// The mark's strokes for a logo box, in the original 640 x 480 frame. Returns [{ x, y, x2, y2, color }].
export function brandSegments(kind, box) {
  const r = (v) => Math.round(v);
  const out = [];
  if (kind === 'rule') {
    const unit = Math.max(2, box.height / 36), gap = unit * 2.4, w = 5 * 6 * unit + 4 * gap;
    const y0 = box.bottom + unit * 4.5, ruleY = box.bottom + unit * 2;
    out.push({ x: box.left, y: ruleY, x2: box.right, y2: ruleY, color: 1 });
    for (const s of letterSegments('REDUX', box.left + (box.width - w) / 2, y0, unit, gap)) out.push({ ...s, color: 0 });
  } else if (kind === 'outline') {
    const unit = Math.max(2, box.height / 22), gap = unit * 1.6, w = 5 * 6 * unit + 4 * gap + 10 * unit * 0.25;
    const x0 = box.right - w, y0 = box.bottom + unit * 2.2, off = Math.max(1, unit * 0.45);
    for (const s of letterSegments('REDUX', x0, y0, unit, gap, 0.25)) {
      const dx = s.x2 - s.x, dy = s.y2 - s.y, len = Math.hypot(dx, dy) || 1, nx = (-dy / len) * off, ny = (dx / len) * off;
      out.push({ x: s.x + nx, y: s.y + ny, x2: s.x2 + nx, y2: s.y2 + ny, color: 4 });
      out.push({ x: s.x - nx, y: s.y - ny, x2: s.x2 - nx, y2: s.y2 - ny, color: 4 });
    }
  } else if (kind === 'segment') {
    const unit = Math.max(2, box.height / 30), gap = unit * 7, w = 5 * 6 * unit + 4 * gap;
    const x0 = box.left + (box.width - w) / 2, y0 = box.bottom + unit * 4;
    for (const s of letterSegments('REDUX', x0, y0, unit, gap)) {
      const dx = s.x2 - s.x, dy = s.y2 - s.y, len = Math.hypot(dx, dy), cut = Math.min(unit * 0.9, len * 0.2) / (len || 1);
      out.push({ x: s.x + dx * cut, y: s.y + dy * cut, x2: s.x2 - dx * cut, y2: s.y2 - dy * cut, color: 8 });
    }
    const mid = y0 + 5 * unit;
    out.push({ x: x0 - gap * 1.4, y: mid, x2: x0 - gap * 0.6, y2: mid, color: 8 });
    out.push({ x: x0 + w + gap * 0.6, y: mid, x2: x0 + w + gap * 1.4, y2: mid, color: 8 });
  }
  return out.map((s) => ({ x: r(s.x), y: r(s.y), x2: r(s.x2), y2: r(s.y2), color: s.color }));
}

const SPARK_STEPS = 5, REVEAL_STEPS = 10;

export class TitleBrand {
  constructor(kind = 'classic') {
    this.kind = TITLE_TREATMENTS.includes(kind) ? kind : 'classic';
    this.fractals = new Fractals(new VARandomGenerator(0x52454458));   // its own generator ("REDX")
    this.dlist = new DisplayList();
    this.lines = [];
    this.logo = null;
    this.segs = null;
    this.age = -1;
  }

  // Call after each title step with the title screen (anything else clears the mark).
  step(title) {
    this.dlist.clear();
    this.lines = this.dlist.lines;
    const logo = title && title.logo;
    if (this.kind === 'classic' || !logo || logo.direction !== 1) { this.logo = null; this.segs = null; this.age = -1; return; }
    if (logo !== this.logo) { this.logo = logo; this.segs = null; this.age = -1; }
    if (this.age < 0) {
      if (!logo.segs.every((s) => s.state !== 0)) return;   // wait until the sweep has lit every segment
      const box = bounds(logo.segs);
      this.segs = brandSegments(this.kind, box).map((s) => ({ ...s, delay: Math.round(((s.x - box.left) / Math.max(1, box.width)) * REVEAL_STEPS) }));
      this.age = 0;
    }
    this.age++;
    for (const s of this.segs) {
      const t = this.age - s.delay;
      if (t <= 0) continue;
      if (t <= SPARK_STEPS) {
        this.dlist.color = 1;
        this.fractals.line(this.dlist, s.x, s.y, s.x2, s.y2, 1 << (8 - ((SPARK_STEPS - t) >> 1)), 3);
      } else {
        this.dlist.color = s.color;
        this.dlist.line(s.x, s.y, s.x2, s.y2);
      }
    }
  }
}
