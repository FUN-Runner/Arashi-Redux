// SPDX-License-Identifier: GPL-2.0-only
// What a screen asks to have drawn, gathered once for any renderer: the static layer (field, score,
// ships, text) and this step's vectors, each as lines grouped by palette entry in drawing order, plus
// spots and pixels. Read-only: nothing here changes the screen.
import { numberLines, textLines, paddedNumberLines } from './segments.mjs';

export function css(rgb16) { return `rgb(${rgb16[0] >> 8},${rgb16[1] >> 8},${rgb16[2] >> 8})`; }

// Fit the original 640 x 480 frame into the canvas, centred, integer-free scaling.
export function viewport(canvasWidth, canvasHeight, frame) {
  const w = frame.right - frame.left, h = frame.bottom - frame.top;
  const scale = Math.min(canvasWidth / w, canvasHeight / h);
  return { scale, ox: (canvasWidth - w * scale) / 2, oy: (canvasHeight - h * scale) / 2, w, h };
}

export const screenFrame = (screen) => screen.frame || screen.grid.frame;
export const screenPalette = (screen) => screen.screenColors || screen.colors;

function adder(map) {
  return (color, x1, y1, x2, y2) => {
    let list = map.get(color);
    if (!list) map.set(color, list = []);
    list.push(x1, y1, x2, y2);
  };
}

// overlay: optional extra lines [x1, y1, x2, y2, color, ...] drawn with this step's vectors
// (the title branding candidates).
export function collectScene(screen, overlay = null) {
  const frame = screenFrame(screen);
  const staticLines = new Map(), lines = new Map();
  let add = adder(staticLines);
  const scene = screen.staticScene();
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
  add = adder(lines);
  const dl = screen.dl;
  for (let i = 0; i < dl.lines.length; i += 5) add(dl.lines[i + 4], dl.lines[i], dl.lines[i + 1], dl.lines[i + 2], dl.lines[i + 3]);
  const extra = new Map();
  if (overlay) { const a = adder(extra); for (let i = 0; i < overlay.length; i += 5) a(overlay[i + 4], overlay[i], overlay[i + 1], overlay[i + 2], overlay[i + 3]); }
  return { frame, staticLines, lines, extra, spots: dl.spots, pixels: dl.pixels };
}
