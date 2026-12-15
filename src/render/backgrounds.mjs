// SPDX-License-Identifier: GPL-2.0-only
// Backgrounds behind the vectors, chosen on their own (any look, any background):
//   black    nothing: the original.
//   subtle   a faint, still, generic backdrop: a dark blue centre glow and a sparse dust of dim points.
//   dynamic  level-specific: a faint tint of the level's colour and slow echoes of the level's own rim
//            spreading outward behind the field. Other screens get the subtle backdrop.
// Everything is kept dim (at most about 10 % brightness) so it never competes with shots, spikes or
// Pulsar charges. Decorative only: the points come from a fixed seed of this file's own generator
// (never the game's), and movement follows the screen's step counter, so a given step always looks
// the same. With reduced motion the dynamic background stands still.

export const BACKGROUNDS = ['black', 'subtle', 'dynamic'];

function dust() {
  let s = 0x9e3779b9;                                 // fixed seed, own generator (mulberry32)
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pts = [];
  for (let i = 0; i < 140; i++) pts.push([rnd() * 640, rnd() * 480, 0.25 + rnd() * 0.75]);
  return pts;
}
const DUST = dust();

function subtle(ctx, v, tint) {
  const cx = v.ox + v.w * v.scale / 2, cy = v.oy + v.h * v.scale / 2, r = Math.max(v.w, v.h) * v.scale * 0.62;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, tint || 'rgba(22,29,50,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(v.ox, v.oy, v.w * v.scale, v.h * v.scale);
  const size = Math.max(1, v.scale * 0.9);
  for (const [x, y, a] of DUST) {
    ctx.fillStyle = `rgba(150,165,200,${(0.14 * a).toFixed(3)})`;
    ctx.fillRect(v.ox + x * v.scale, v.oy + y * v.scale, size, size);
  }
}

// rgb16: the level's field colour (palette entry 8 in the game).
function dynamic(ctx, v, screen, rgb16, still) {
  const grid = screen.grid;
  if (!grid || !screen.fieldVisible || !rgb16) { subtle(ctx, v); return; }
  const [r, g, b] = rgb16.map((c) => c >> 8);
  subtle(ctx, v, `rgba(${Math.round(r * 0.16)},${Math.round(g * 0.16)},${Math.round(b * 0.16)},0.6)`);
  const t = still ? 0.35 : ((screen.frameCounter || 0) % 160) / 160;   // one echo every 8 s at 20 steps a second
  const cx = grid.xcen + grid.outline.xoff, cy = grid.ycen + grid.outline.yoff;
  ctx.save();
  ctx.setTransform(v.scale, 0, 0, v.scale, v.ox + 0.5 * v.scale, v.oy + 0.5 * v.scale);
  ctx.lineWidth = 1.5 / Math.max(1, v.scale / 2);
  ctx.lineJoin = 'round';
  for (let k = 0; k < 3; k++) {
    const u = (t + k / 3) % 1, scale = 1.08 + u * 0.9, alpha = 0.10 * (1 - u) * Math.min(1, u * 6);
    if (alpha <= 0.002) continue;
    ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
    ctx.beginPath();
    for (let i = 0; i <= grid.numsegs; i++) {
      const x = cx + (grid.x[i][0] - cx) * scale, y = cy + (grid.y[i][0] - cy) * scale;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// Returns a painter for render options, or null for black (so Classic stays exactly as it was).
// palette: the colours being drawn this step (after reduced flashing), for the level tint.
export function backgroundPainter(kind, { reduceMotion = false, palette = null } = {}) {
  if (kind === 'subtle') return (ctx, v) => subtle(ctx, v);
  if (kind === 'dynamic') return (ctx, v, screen) => dynamic(ctx, v, screen, screen.grid ? (palette || screen.screenColors || screen.colors)[8] : null, reduceMotion);
  return null;
}
