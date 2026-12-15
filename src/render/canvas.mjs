// SPDX-License-Identifier: GPL-2.0-only
// Classic: the hard-vector Canvas 2D renderer, the original look. It only reads the screen's display
// list and static scene; it holds no game state. Black background, plain lines, no glow or trails.
// Its canvas calls are fixed: tests/render-classic.test.mjs compares them with the M3B renderer.
import { css, viewport, collectScene, screenPalette } from './scene.mjs';

// Draws any screen that offers { colors, dl, staticScene() } and a frame (the game, the title, the
// level select, the game-over sequence). The background is palette entry 9, as in the original,
// so the title lightning can flash it.
// options (all optional; without them the drawing is exactly the original look):
//   palette     colours to use instead of the screen's (reduced flashing)
//   background  (ctx, viewport, screen) => void, painted after the black fill (background choice)
//   overlay     extra lines drawn with this step's vectors (title branding candidates)
export function render(ctx, screen, lineScale = 1, options = {}) {
  const canvas = ctx.canvas, s = collectScene(screen, options.overlay), v = viewport(canvas.width, canvas.height, s.frame);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (options.background) { options.background(ctx, v, screen); ctx.setTransform(1, 0, 0, 1, 0, 0); }
  const palette = options.palette || screenPalette(screen);
  if (palette[9] && (palette[9][0] || palette[9][1] || palette[9][2])) {
    ctx.fillStyle = css(palette[9]);
    ctx.fillRect(v.ox, v.oy, v.w * v.scale, v.h * v.scale);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(v.ox, v.oy, v.w * v.scale, v.h * v.scale);
  ctx.clip();
  ctx.setTransform(v.scale, 0, 0, v.scale, v.ox + 0.5 * v.scale, v.oy + 0.5 * v.scale);
  ctx.lineWidth = Math.max(1 / v.scale, lineScale);
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';

  const colors = palette.map(css);
  const stroke = (byColor) => {
    for (const [color, l] of byColor) {
      ctx.strokeStyle = colors[color];
      ctx.beginPath();
      for (let i = 0; i < l.length; i += 4) { ctx.moveTo(l[i], l[i + 1]); ctx.lineTo(l[i + 2], l[i + 3]); }
      ctx.stroke();
    }
  };
  // Static layer first (field, score, spare ships, level number), then this step's vectors.
  stroke(s.staticLines);
  stroke(s.lines);
  if (s.extra.size) stroke(s.extra);
  // VASpot: a five-pixel plus. VAPixel: one pixel.
  const dl = s;
  for (let i = 0; i < dl.spots.length; i += 3) {
    ctx.fillStyle = colors[dl.spots[i + 2]];
    ctx.fillRect(dl.spots[i] - 1.5, dl.spots[i + 1] - 0.5, 3, 1);
    ctx.fillRect(dl.spots[i] - 0.5, dl.spots[i + 1] - 1.5, 1, 3);
  }
  for (let i = 0; i < dl.pixels.length; i += 3) {
    ctx.fillStyle = colors[dl.pixels[i + 2]];
    ctx.fillRect(dl.pixels[i] - 0.5, dl.pixels[i + 1] - 0.5, 1, 1);
  }
  ctx.restore();
}
