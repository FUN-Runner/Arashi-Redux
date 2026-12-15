// SPDX-License-Identifier: GPL-2.0-only
// The logo sweep of the title and game-over screens. Translated from NewTitleEffect.c
// (ConvertToPolys, ScalePolyThingToRect, titlemain), Arashi 1.1.1, Copyright (c) 1993 Juri Munkki
// (MIT). The logo is the original's own picture (PICT 131 title, PICT 133 game over), taken as
// QuickDraw would pass its polygons to the original's polyProc: each polygon becomes the line
// segments between its consecutive points.
import { FRAME } from '../core/grid.mjs';

export const HORIZONTAL = 1, VERTICAL = 2;
const START = 0, SPARK = 1, SOLID = 2;

export function polygonSegments(polygons) {
  const segs = [];
  for (const pts of polygons) {
    for (let i = 0; i + 1 < pts.length; i++) {
      segs.push({ x: pts[i][0], y: pts[i][1], sx: pts[i + 1][0] - pts[i][0], sy: pts[i + 1][1] - pts[i][1], state: START, timer: 0 });
    }
  }
  return segs;
}

// ScalePolyThingToRect: fit the segment start points into the rectangle, keeping the aspect ratio.
export function scaleSegments(segs, rect) {
  let left = 32767, top = 32767, right = -32768, bottom = -32768;
  for (const s of segs) {
    if (s.x > right) right = s.x;
    if (s.x < left) left = s.x;
    if (s.y > bottom) bottom = s.y;
    if (s.y < top) top = s.y;
  }
  const o1x = Math.trunc((left + right) / 2), o1y = Math.trunc((top + bottom) / 2);
  let s1x = right - left;
  const s1y = bottom - top;
  const o2x = Math.trunc((rect.left + rect.right) / 2), o2y = Math.trunc((rect.top + rect.bottom) / 2);
  let s2x = rect.right - rect.left;
  const s2y = rect.bottom - rect.top;
  if (s1x * s2y < s1y * s2x) { s2x = s2y; s1x = s1y; }
  for (const s of segs) {
    s.x = o2x + Math.trunc(((s.x - o1x) * s2x) / s1x);
    s.y = o2y + Math.trunc(((s.y - o1y) * s2x) / s1x);
    s.sx = Math.trunc((s.sx * s2x) / s1x);
    s.sy = Math.trunc((s.sy * s2x) / s1x);
  }
  return segs;
}

// titlemain: a sweep line lights the segments one by one: 7 steps of sizzling line in colour 1,
// then 101 steps solid in colour 0. When the first segment lit has finished, the sweep is over.
// Iterations with nothing to draw take no time in the original (VACatchUp instead of VAStep).
export class LogoSweep {
  constructor(polygons, direction, fractals) {
    const r = FRAME;
    this.rect = { left: r.left + (r.right >> 3), top: r.top + (r.bottom >> 3), right: r.right - (r.right >> 3), bottom: r.bottom - (r.bottom >> 3) };
    this.segs = scaleSegments(polygonSegments(polygons), this.rect);
    this.direction = direction;
    this.fractals = fractals;
    this.sweep = 0;
    if (direction === HORIZONTAL) this.dsweep = 1 + (this.rect.right >> 6);
    else { this.dsweep = 1 + (this.rect.bottom >> 7); this.sweep += 2 * this.dsweep; }
    this.done = false;
  }

  // Runs iterations until one draws something (one animation step) or the sweep ends.
  step(dl) {
    for (let guard = 0; guard < 4000 && !this.done; guard++) {
      let needsDraw = false;
      this.sweep += this.dsweep;
      for (const s of this.segs) {
        if (s.state === START) {
          const reached = this.direction === HORIZONTAL ? this.sweep > s.x + (s.sx >> 1) : this.sweep > s.y + (s.sy >> 1);
          if (reached) { s.state = SPARK; s.timer = 6; }
        } else if (s.state === SPARK) {
          needsDraw = true;
          dl.color = 1;
          this.fractals.line(dl, s.x, s.y, s.x + s.sx, s.y + s.sy, 1 << (8 - (s.timer >> 1)), 3);
          if (s.timer-- <= 0) { s.state = SOLID; s.timer = 100; }
        } else {
          needsDraw = true;
          dl.color = 0;
          dl.line(s.x, s.y, s.x + s.sx, s.y + s.sy);
          s.timer--;
          if (s.timer < 0) { s.state = START; this.sweep = 0; }
        }
      }
      if (this.sweep === 0) this.done = true;
      if (needsDraw) return true;
    }
    this.done = true;
    return false;
  }
}
