// SPDX-License-Identifier: GPL-2.0-only
// FROZEN COPY of src/render/canvas.mjs at 8f6aeb8 (M3B), the Classic renderer before the Redux work.
// tests/render-classic.test.mjs requires the live Classic path to make exactly the same canvas calls.
// Hard-vector Canvas 2D renderer. It only reads the game's display list and static scene;
// it holds no game state. Black background, plain lines, no glow or trails.
import { numberLines, textLines, paddedNumberLines } from '../../src/render/segments.mjs';

function css(rgb16) { return `rgb(${rgb16[0] >> 8},${rgb16[1] >> 8},${rgb16[2] >> 8})`; }

// Fit the original 640 x 480 frame into the canvas, centred, integer-free scaling.
export function viewport(canvasWidth, canvasHeight, frame) {
  const w = frame.right - frame.left, h = frame.bottom - frame.top;
  const scale = Math.min(canvasWidth / w, canvasHeight / h);
  return { scale, ox: (canvasWidth - w * scale) / 2, oy: (canvasHeight - h * scale) / 2, w, h };
}

// Draws any screen that offers { colors, dl, staticScene() } and a frame (the game, the title, the
// level select, the game-over sequence). The background is palette entry 9, as in the original,
// so the title lightning can flash it.
export function render(ctx, screen, lineScale = 1) {
  const game = screen, canvas = ctx.canvas, frame = screen.frame || screen.grid.frame, v = viewport(canvas.width, canvas.height, frame);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const palette = screen.screenColors || screen.colors;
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
  const byColor = new Map();
  const add = (color, x1, y1, x2, y2) => {
    let list = byColor.get(color);
    if (!list) byColor.set(color, list = []);
    list.push(x1, y1, x2, y2);
  };
  const stroke = () => {
    for (const [color, l] of byColor) {
      ctx.strokeStyle = colors[color];
      ctx.beginPath();
      for (let i = 0; i < l.length; i += 4) { ctx.moveTo(l[i], l[i + 1]); ctx.lineTo(l[i + 2], l[i + 3]); }
      ctx.stroke();
    }
    byColor.clear();
  };

  // Static layer first (field, score, spare ships, level number), then this step's vectors.
  const scene = game.staticScene();
  for (let i = 0; i < scene.lines.length; i += 5) add(scene.lines[i + 4], scene.lines[i], scene.lines[i + 1], scene.lines[i + 2], scene.lines[i + 3]);
  for (const item of [scene.score, scene.level, ...(scene.numbers || [])]) {
    if (!item) continue;
    const l = item.pad ? paddedNumberLines(item.value, item.x, item.y, item.scale, item.pad) : numberLines(item.value, item.x, item.y, item.scale);
    for (let i = 0; i < l.length; i += 4) add(item.color, l[i], l[i + 1], l[i + 2], l[i + 3]);
  }
  for (const m of [scene.message, scene.credit, ...(scene.texts || [])]) {
    if (!m) continue;
    const l = textLines(m.text, m.x, m.y, m.scale, [], m.clipRight ? frame.right : Infinity);
    for (let i = 0; i < l.length; i += 4) add(m.color, l[i], l[i + 1], l[i + 2], l[i + 3]);
  }
  if (scene.scoreToBeat) {
    const b = scene.scoreToBeat;
    const l = textLines(b.text, b.x, b.y, b.textScale);
    numberLines(b.score, b.scoreX, b.scoreY, b.scoreScale, l);
    for (let i = 0; i < l.length; i += 4) add(b.color, l[i], l[i + 1], l[i + 2], l[i + 3]);
  }
  for (const c of scene.counters || []) {
    const l = numberLines(c.value, c.x, c.y, c.scale);
    for (let i = 0; i < l.length; i += 4) add(c.color, l[i], l[i + 1], l[i + 2], l[i + 3]);
  }
  stroke();

  const dl = game.dl;
  for (let i = 0; i < dl.lines.length; i += 5) add(dl.lines[i + 4], dl.lines[i], dl.lines[i + 1], dl.lines[i + 2], dl.lines[i + 3]);
  stroke();
  // VASpot: a five-pixel plus. VAPixel: one pixel.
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
