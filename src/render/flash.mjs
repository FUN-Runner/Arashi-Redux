// SPDX-License-Identifier: GPL-2.0-only
// Reduced flashing. Every flash in the game is a palette change: the title lightning lights the
// background (entry 9), the superzapper turns the field white for one step, an extra ship runs the
// field through six colour tables. With reduced flashing the renderer, not the game, changes what
// it shows, for the two large areas only: the field (palette entry 8) may move only part of the way to
// its new colour per step, and the background (entry 9) is capped. The colours of enemies, shots,
// spikes, the ship and explosions (entries 0 to 7) are never changed, so no hazard is ever dimmed or
// delayed, and no line, spot or pixel is ever left out. The game's own palette is never touched.
//   gentle   18 % of full scale per channel per step; background at most a quarter bright
//   strict   "no full-screen flashes": 6 % per step; the background is never lit at all
// Neither is a guarantee of photosensitivity safety (docs/M3C_VISUALS.md).

export const FLASH_MODES = {
  gentle: { step: 0.18 * 65535, background: 0.25 * 65535 },
  strict: { step: 0.06 * 65535, background: 0 },
};

export class FlashLimiter {
  constructor(mode = 'gentle') { this.shown = null; this.owner = null; this.setMode(mode); }

  setMode(mode) {
    const m = FLASH_MODES[mode] || FLASH_MODES.gentle;
    if (m !== this.limits) { this.limits = m; this.mode = FLASH_MODES[mode] ? mode : 'gentle'; }
  }

  // palette: the screen's colours this step. advanced: a new step was taken (a redraw while paused
  // does not move the colours on). Returns the palette to draw with.
  apply(palette, owner, advanced = true) {
    const MAX_STEP = this.limits.step, BACKGROUND_CAP = this.limits.background;
    const target = palette.map((c, i) => {
      if (i !== 9) return c.slice();
      const m = Math.max(c[0], c[1], c[2]);
      return m > BACKGROUND_CAP ? c.map((v) => (BACKGROUND_CAP ? Math.round((v * BACKGROUND_CAP) / m) : 0)) : c.slice();
    });
    if (!this.shown || owner !== this.owner || this.shown.length !== target.length) {
      // A new screen starts from its own colours, except that a bright background starts dark.
      this.owner = owner;
      this.shown = target.map((c, i) => (i === 9 ? [0, 0, 0] : c));
      if (!advanced) return this.shown.map((c) => c.slice());
    } else if (!advanced) {
      this.shown = this.shown.map((c, i) => (i < 8 ? target[i] : c));   // hazard colours always current
    }
    if (advanced) {
      this.shown = this.shown.map((c, i) => (i < 8 ? target[i] : c.map((v, k) => {
        const d = target[i][k] - v;
        return Math.abs(d) <= MAX_STEP ? target[i][k] : Math.round(v + Math.sign(d) * MAX_STEP);
      })));
    }
    return this.shown.map((c) => c.slice());
  }
}

// The largest change of the large-area colours (field 8, background 9) between consecutive drawn
// palettes, 0..1 (for tests and the lab).
export function largestJump(a, b, entries = [8, 9]) {
  let m = 0;
  for (const i of entries) if (a[i] && b[i]) for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(a[i][k] - b[i][k]) / 65535);
  return m;
}
