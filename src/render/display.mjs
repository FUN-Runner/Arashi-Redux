// SPDX-License-Identifier: GPL-2.0-only
// Chooses how a screen is drawn, from the display settings: the look (Classic or Redux), the
// background (independent of the look), reduced flashing, and the title branding overlay. It reads
// screens and never changes them; its own state (the flash limiter, the trail layer) is drawing state
// only. With the default settings it calls the Classic renderer with no options at all, so the
// default picture is exactly the original look.
import { render } from './canvas.mjs';
import { ReduxRenderer } from './redux.mjs';
import { FlashLimiter } from './flash.mjs';
import { backgroundPainter, BACKGROUNDS } from './backgrounds.mjs';
import { screenPalette } from './scene.mjs';

export const LOOKS = ['classic', 'redux'];
export const REDUCE_FLASHING = ['auto', 'on', 'off'];

export class Display {
  // createCanvas: offscreen canvases for Redux trails; prefersReducedMotion: the system setting.
  constructor({ createCanvas = null, prefersReducedMotion = false } = {}) {
    this.redux = new ReduxRenderer({ createCanvas });
    this.flash = new FlashLimiter();
    this.prefersReducedMotion = prefersReducedMotion;
    this.configure({});
  }

  configure(s) {
    this.s = {
      look: LOOKS.includes(s.look) ? s.look : 'classic', background: BACKGROUNDS.includes(s.background) ? s.background : 'black',
      glow: s.glow ?? 50, thickness: s.thickness ?? 150, particles: s.particles ?? 40, trails: s.trails ?? 0,
      reduceFlashing: REDUCE_FLASHING.includes(s.reduceFlashing) ? s.reduceFlashing : 'auto',
    };
  }

  get reducingFlashes() { return this.s.reduceFlashing === 'on' || (this.s.reduceFlashing === 'auto' && this.prefersReducedMotion); }

  // overlay: extra lines (title branding); advanced: a step was taken since the last draw.
  draw(ctx, screen, { overlay = null, advanced = true } = {}) {
    const s = this.s, reduceMotion = this.prefersReducedMotion;
    let palette = screenPalette(screen);
    if (this.reducingFlashes) palette = this.flash.apply(palette, screen, advanced);
    else this.flash.shown = null;
    const background = backgroundPainter(s.background, { reduceMotion, palette });
    if (s.look === 'classic') {
      const options = {};
      if (this.reducingFlashes) options.palette = palette;
      if (background) options.background = background;
      if (overlay && overlay.length) options.overlay = overlay;
      render(ctx, screen, 1, options);
      return;
    }
    this.redux.render(ctx, screen, {
      thickness: s.thickness, glow: s.glow, particles: s.particles, trails: reduceMotion ? 0 : s.trails,
      palette, background, overlay, advanced,
    });
  }
}
