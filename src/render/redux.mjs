// SPDX-License-Identifier: GPL-2.0-only
// Redux: a restrained enhanced look over the same display lists as Classic. The same lines, in the
// same places and colours, from the same step; only the way they are drawn changes:
//   thickness  line width, 50 % to 300 % of one original pixel
//   glow       soft halos under each line (two wide, faint strokes added with 'lighter'); the field
//              and other static lines get 60 % of the glow, so shots, spikes and enemies stay on top
//   particles  explosion spots and debris pixels drawn larger with a small halo (no new particles)
//   trails     a fading after-image of the moving vectors, at most 60 %; the current step is always
//              drawn crisp on top, so a trail never hides or moves a hazard
// No new shapes replace the original ones, nothing shakes, and nothing here uses a random number.
import { css, viewport, collectScene } from './scene.mjs';

export const REDUX_LIMITS = { thickness: [50, 300], glow: [0, 100], particles: [0, 100], trails: [0, 60] };

export class ReduxRenderer {
  // createCanvas(w, h): an offscreen canvas for trails (null: trails are skipped, e.g. in Node).
  constructor({ createCanvas = null } = {}) {
    this.createCanvas = createCanvas;
    this.trail = null;
    this.owner = null;
  }

  // opts: { thickness, glow, particles, trails, palette, background, overlay, advanced }
  render(ctx, screen, opts) {
    const canvas = ctx.canvas, s = collectScene(screen, opts.overlay), v = viewport(canvas.width, canvas.height, s.frame);
    const palette = opts.palette, colors = palette.map(css);
    const width = Math.max(1 / v.scale, (opts.thickness ?? 100) / 100);
    const glow = Math.max(0, Math.min(100, opts.glow ?? 0)) / 100;
    const particles = Math.max(0, Math.min(100, opts.particles ?? 0)) / 100;
    const trails = Math.max(0, Math.min(60, opts.trails ?? 0)) / 100;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (opts.background) { opts.background(ctx, v, screen); ctx.setTransform(1, 0, 0, 1, 0, 0); }
    if (palette[9] && (palette[9][0] || palette[9][1] || palette[9][2])) {
      ctx.fillStyle = css(palette[9]);
      ctx.fillRect(v.ox, v.oy, v.w * v.scale, v.h * v.scale);
    }
    const toFrame = (c) => c.setTransform(v.scale, 0, 0, v.scale, v.ox + 0.5 * v.scale, v.oy + 0.5 * v.scale);

    const stroke = (c, byColor, strength, alpha = 1) => {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (const [color, l] of byColor) {
        const path = () => { c.beginPath(); for (let i = 0; i < l.length; i += 4) { c.moveTo(l[i], l[i + 1]); c.lineTo(l[i + 2], l[i + 3]); } };
        c.strokeStyle = colors[color];
        if (strength > 0) {
          c.globalCompositeOperation = 'lighter';
          for (const [w, a] of [[1 + 8 * strength, 0.22 * strength], [1 + 3 * strength, 0.45 * strength]]) {
            c.globalAlpha = a * alpha;
            c.lineWidth = width * w;
            path();
            c.stroke();
          }
          c.globalCompositeOperation = 'source-over';
        }
        c.globalAlpha = alpha;
        c.lineWidth = width;
        path();
        c.stroke();
      }
      c.globalAlpha = 1;
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(v.ox, v.oy, v.w * v.scale, v.h * v.scale);
    ctx.clip();
    toFrame(ctx);
    stroke(ctx, s.staticLines, glow * 0.6);

    // Trails: an offscreen layer that keeps a fading copy of the moving vectors.
    if (trails > 0 && this.createCanvas) {
      if (!this.trail || this.trail.width !== canvas.width || this.trail.height !== canvas.height || this.owner !== screen) {
        this.trail = this.createCanvas(canvas.width, canvas.height);
        this.owner = screen;
      }
      const t = this.trail.getContext('2d');
      if (opts.advanced !== false) {
        t.setTransform(1, 0, 0, 1, 0, 0);
        t.globalCompositeOperation = 'destination-out';
        t.globalAlpha = 1 - trails;
        t.fillRect(0, 0, canvas.width, canvas.height);
        t.globalCompositeOperation = 'source-over';
        t.globalAlpha = 1;
        toFrame(t);
        stroke(t, s.lines, 0, 0.45);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.trail, 0, 0);
      toFrame(ctx);
    } else if (this.trail) { this.trail = null; this.owner = null; }

    stroke(ctx, s.lines, glow);
    if (s.extra.size) stroke(ctx, s.extra, glow);

    // Spots (VASpot, a five-pixel plus) and debris pixels.
    const grow = 1 + 1.5 * particles;
    const dot = (x, y, color, plus) => {
      if (particles > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.25 * particles;
        ctx.fillStyle = colors[color];
        ctx.beginPath();
        ctx.arc(x, y, 2.2 * grow, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = colors[color];
      if (plus) {
        ctx.fillRect(x - 1.5 * grow, y - 0.5 * grow, 3 * grow, grow);
        ctx.fillRect(x - 0.5 * grow, y - 1.5 * grow, grow, 3 * grow);
      } else ctx.fillRect(x - 0.5 * grow, y - 0.5 * grow, grow, grow);
    };
    for (let i = 0; i < s.spots.length; i += 3) dot(s.spots[i], s.spots[i + 1], s.spots[i + 2], true);
    for (let i = 0; i < s.pixels.length; i += 3) dot(s.pixels[i], s.pixels[i + 1], s.pixels[i + 2], false);
    ctx.restore();
  }
}
