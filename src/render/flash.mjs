// SPDX-License-Identifier: GPL-2.0-only
// Reduced flashing. Every flash in the game is a palette change: the title lightning lights the
// background (entry 9), the superzapper turns the field white for one step, an extra ship runs the
// field through six colour tables. With reduced flashing the renderer, not the game, changes what
// it shows: each colour may move only part of the way to its new value per step, and the background
// never gets brighter than a quarter. The game's own palette is never touched.

const MAX_STEP = 0.18 * 65535;                 // at most 18 % of full scale per channel per step
const BACKGROUND_CAP = 0.25 * 65535;

export class FlashLimiter {
  constructor() { this.shown = null; this.owner = null; }

  // palette: the screen's colours this step. advanced: a new step was taken (a redraw while paused
  // does not move the colours on). Returns the palette to draw with.
  apply(palette, owner, advanced = true) {
    const target = palette.map((c, i) => {
      if (i !== 9) return c.slice();
      const m = Math.max(c[0], c[1], c[2]);
      return m > BACKGROUND_CAP ? c.map((v) => Math.round((v * BACKGROUND_CAP) / m)) : c.slice();
    });
    if (!this.shown || owner !== this.owner || this.shown.length !== target.length) {
      // A new screen starts from its own colours, except that a bright background starts dark.
      this.owner = owner;
      this.shown = target.map((c, i) => (i === 9 ? [0, 0, 0] : c));
      if (!advanced) return this.shown.map((c) => c.slice());
    }
    if (advanced) {
      this.shown = this.shown.map((c, i) => c.map((v, k) => {
        const d = target[i][k] - v;
        return Math.abs(d) <= MAX_STEP ? target[i][k] : Math.round(v + Math.sign(d) * MAX_STEP);
      }));
    }
    return this.shown.map((c) => c.slice());
  }
}

// The brightest change between consecutive drawn palettes, 0..1 (for tests and the lab).
export function largestJump(a, b) {
  let m = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(a[i][k] - b[i][k]) / 65535);
  return m;
}
