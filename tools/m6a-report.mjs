// SPDX-License-Identifier: GPL-2.0-only
// M6A measurements in headless Google Chrome, from the design lab's own canvases (dist/m6a-lab.html):
//   hazards  every display-list line (enemies, shots' lines, the ship, debris) and every spike, at
//            dense moments: is its midpoint pixel still its own palette colour with effects on, and
//            how bright is the picture just beside it (local contrast)? Classic is the baseline.
//   light    temporal luminance of whole sequences, every second renderer tick (30 a second): mean
//            relative luminance, the share of the picture that is bright (L >= 0.5), the share that
//            changes by 0.1 or more between frames, and opposing large changes ("flash pairs", the
//            way tools/flash-report.mjs counts them). An estimate for review, not a certification.
//   perf     render time per frame and live effect counts while playing dense sequences.
// Usage: NODE_PATH="$(npm root -g)" node tools/m6a-report.mjs <out.md> [hazards light perf]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LAB } from './m6a-capture.mjs';

const LOOKS = ['classic', 'redux', 'A', 'B', 'C', 'CA'];

// In the page: midpoint colour and side luminance for every hazard line of the shown step.
function pageHazards() {
  const S = window.__m6a.session, g = S.game, out = [];
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const L = (p) => 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]);
  const lines = [];
  for (let i = 0; i < g.dl.lines.length; i += 5) if (g.dl.lines[i + 4] !== 8) lines.push(g.dl.lines.slice(i, i + 5));
  if (g.fieldVisible) for (let i = 0; i < g.grid.numsegs; i++) { const t = g.spikers[i].top; if (t < 120) lines.push([g.grid.xc[i][t], g.grid.yc[i][t], g.grid.xc[i][120], g.grid.yc[i][120], 7]); }
  document.querySelectorAll('canvas.shot').forEach((c) => {
    const ctx = c.getContext('2d'), sc = Math.min(c.width / 640, c.height / 480), ox = (c.width - 640 * sc) / 2, oy = (c.height - 480 * sc) / 2;
    const px = (x, y) => ctx.getImageData(Math.round(ox + (x + 0.5) * sc - 0.5), Math.round(oy + (y + 0.5) * sc - 0.5), 1, 1).data;
    let n = 0, exact = 0, contrasts = [];
    for (const [x1, y1, x2, y2, k] of lines) {
      const len = Math.hypot(x2 - x1, y2 - y1) * sc;
      if (len < 14) continue;
      const want = g.colors[k].map((v) => v >> 8), mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const cx = Math.round(ox + (mx + 0.5) * sc - 0.5), cy = Math.round(oy + (my + 0.5) * sc - 0.5), area = ctx.getImageData(cx - 1, cy - 1, 3, 3).data;
      n++;
      let hit = false;
      for (let q = 0; q < 36 && !hit; q += 4) hit = Math.abs(area[q] - want[0]) <= 8 && Math.abs(area[q + 1] - want[1]) <= 8 && Math.abs(area[q + 2] - want[2]) <= 8;
      if (hit) exact++;
      // The picture 5 canvas pixels to each side of the line, across it.
      const nx = -(y2 - y1) / len * sc, ny = (x2 - x1) / len * sc, side = Math.max(L(px(mx + nx * 5 / sc, my + ny * 5 / sc)), L(px(mx - nx * 5 / sc, my - ny * 5 / sc)));
      contrasts.push((L(want) + 0.05) / (side + 0.05));
    }
    contrasts.sort((a, b) => a - b);
    out.push({ look: c.dataset.look, lines: n, exact, contrasts });
  });
  return out;
}

// In the page: luminance statistics of the panel canvas (640 x 480), compared with the previous frame.
function pageLight() {
  const c = document.querySelector('canvas.shot'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  window.__lin ||= Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  const lin = window.__lin, lum = new Float32Array(c.width * c.height), prev = window.__prevLum;
  let sum = 0, bright = 0, changed = 0;
  for (let p = 0, q = 0; p < d.length; p += 4, q++) {
    const l = 0.2126 * lin[d[p]] + 0.7152 * lin[d[p + 1]] + 0.0722 * lin[d[p + 2]];
    lum[q] = l; sum += l; if (l >= 0.5) bright++;
    if (prev && Math.abs(l - prev[q]) >= 0.1) changed++;
  }
  window.__prevLum = lum;
  return { mean: sum / lum.length, bright: bright / lum.length, changed: prev ? changed / lum.length : 0 };
}

export function flashPairs(frames, fps = 30, area = 0.25) {
  const tr = [];
  frames.forEach((f, i) => { if (i && f.changed >= area) tr.push({ i, dir: Math.sign(f.mean - frames[i - 1].mean) || 1 }); });
  const pairs = [];
  for (let k = 1; k < tr.length; k++) if (tr[k].dir !== tr[k - 1].dir) { pairs.push(tr[k].i); k++; }
  let perSecond = 0;
  for (const end of pairs) perSecond = Math.max(perSecond, pairs.filter((x) => x > end - fps && x <= end).length);
  return { pairs: pairs.length, perSecond };
}

const HAZARD_MOMENTS = [['l40-dense', 'densest'], ['l40-dense', 'ship lost'], ['d131-zap-dense', 'superzap'], ['d131-zap-dense', 'densest'], ['l8-zap', 'densest'], ['d135-plasma', 'densest'], ['d130-capture', 'ship lost']];
const LIGHT_SEQS = ['l1-early', 'l8-zap', 'l40-dense', 'd129-transition', 'd130-capture', 'd131-zap-dense'];
const LIGHT_MODES = [['normal', 'off', 'as is'], ['normal', 'gentle', 'gentle flashing'], ['reduce', 'strict', 'reduced motion + no full-screen flashes']];

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const require = createRequire(import.meta.url);
  const playwright = require('playwright');
  const [out, ...what] = process.argv.slice(2);
  const parts = what.length ? what : ['hazards', 'light', 'perf'];
  const browser = await playwright.chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 2100, height: 1300 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  const load = async (q) => { await page.goto(LAB + '?' + q); await page.waitForFunction(() => window.__m6a && window.__m6a.ready); };
  const md = [`# M6A measurements\n\nMade by \`tools/m6a-report.mjs\` in ${browser.version()} (headless) from \`dist/m6a-lab.html\`. Every number comes from the lab's own canvases at real replay steps. **Estimates for review, not a photosensitivity certification and not a device benchmark.**\n`];
  const json = {};

  if (parts.includes('hazards')) {
    const rows = [], acc = {};
    for (const [seq, label] of HAZARD_MOMENTS) {
      await load(`seq=${seq}&view=all&size=1280`);
      const m = (await page.evaluate((s) => window.__m6a.markers(s), seq)).find((x) => x.label.startsWith(label));
      for (const k of [0, 1, 2]) {
        await page.evaluate(([st, kk]) => window.__m6a.seek(st, kk), [m.step, k]);
        for (const r of await page.evaluate(pageHazards)) {
          const a = (acc[r.look] ||= { lines: 0, exact: 0, all: [] });
          a.lines += r.lines; a.exact += r.exact; a.all.push(...r.contrasts);
        }
      }
      rows.push(`${seq} @ ${label} (step ${m.step})`);
    }
    json.hazards = acc;
    md.push(`## Hazard integrity (1280 × 960)\n\nMoments: ${rows.join('; ')}; three renderer ticks each. A line counts as intact when its own palette colour (within 8/255 per channel) is among the 3 × 3 pixels at its midpoint. Lines can be crossed by another game object drawn later, so no look reaches 100 %; Classic is the baseline. Local contrast: the line's colour against the brighter of the two points 5 pixels to each side, across the line (WCAG contrast formula; 21 = white on black). The 10th percentile shows the hardest cases.\n\n| Look | Lines checked | Intact (own colour at the midpoint) | Local contrast, 10th percentile | Local contrast, median |\n|---|---|---|---|---|`);
    for (const look of ['original', ...LOOKS]) {
      const a = acc[look]; if (!a) continue;
      a.all.sort((x, y) => x - y);
      a.p10 = a.all[Math.floor(a.all.length * 0.1)]; a.median = a.all[a.all.length >> 1]; a.intact = a.exact / a.lines;
      md.push(`| ${look} | ${a.lines} | ${(100 * a.intact).toFixed(1)} % | ${a.p10.toFixed(2)} | ${a.median.toFixed(2)} |`);
      delete a.all;
    }
    md.push('');
  }

  if (parts.includes('light')) {
    md.push(`## Temporal luminance (640 × 480, every 2nd tick = 30 frames a second)\n\nColumns: mean relative luminance (median frame / brightest frame); bright area = share of the picture at L ≥ 0.5 (largest frame); changed area = largest share changing by 0.1 or more between frames; flash pairs = opposing changes over a quarter of the picture, and the most in any one second (WCAG 2.3.1 general-flash threshold: 3 a second).\n\n| Sequence | Look | Mode | Mean (median / peak) | Largest bright area | Largest changed area | Flash pairs (max / s) |\n|---|---|---|---|---|---|---|`);
    json.light = [];
    for (const seq of LIGHT_SEQS) for (const look of LOOKS) for (const [motion, flash, modeLabel] of (look === 'classic' || look === 'redux' ? LIGHT_MODES.filter((m) => m[1] !== 'gentle') : LIGHT_MODES)) {
      await load(`seq=${seq}&view=single&left=${look}&size=640&motion=${motion}&flash=${flash}`);
      await page.evaluate(() => { window.__prevLum = null; });
      const steps = await page.evaluate(() => window.__m6a.session.seq.steps), frames = [];
      for (let t = 0; t < steps * 3; t += 2) { frames.push(await page.evaluate(pageLight)); await page.evaluate(() => window.__m6a.ticks(2)); }
      const means = frames.map((f) => f.mean).sort((a, b) => a - b), fp = flashPairs(frames);
      const row = { seq, look, mode: modeLabel, median: means[means.length >> 1], peak: means[means.length - 1], bright: Math.max(...frames.map((f) => f.bright)), changed: Math.max(...frames.map((f) => f.changed)), ...fp };
      json.light.push(row);
      md.push(`| ${seq} | ${look} | ${modeLabel} | ${row.median.toFixed(4)} / ${row.peak.toFixed(4)} | ${(100 * row.bright).toFixed(2)} % | ${(100 * row.changed).toFixed(1)} % | ${row.pairs} / ${row.perSecond} |`);
    }
    md.push('');
  }

  if (parts.includes('perf')) {
    md.push(`## Frame times and effect counts\n\nThe lab plays the sequence tick by tick and times each panel's render call plus a one-pixel read of the canvas, which forces the browser to finish rasterising the frame (without it only the recording of drawing commands is timed). The read itself adds a small fixed cost. Headless Chrome on this Mac (Intel i7-10700K, macOS 12); real browsers with GPU canvas will differ. 1920 × 1440 is the 960 × 720 view at device pixel ratio 2.\n\n| Look | Canvas | Effects | Sequence | Median ms | 95th pct ms | Worst ms | Peak sparks |\n|---|---|---|---|---|---|---|---|`);
    json.perf = [];
    for (const size of [960, 1920]) for (const look of LOOKS) for (const low of FX_LOWS(look)) for (const seq of ['l40-dense', 'd131-zap-dense']) {
      await load(`seq=${seq}&view=single&left=${look}&size=${size}&low=${low}`);
      const steps = await page.evaluate(() => window.__m6a.session.seq.steps), t = [];
      for (let k = 0; k < steps * 3; k++) { await page.evaluate(() => window.__m6a.session.tick()); t.push((await page.evaluate(() => window.__m6a.renderFlushed()))[0]); }
      const st = await page.evaluate(() => window.__m6a.times()[0].stats);
      t.sort((a, b) => a - b);
      const row = { look, size, low, seq, median: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)], worst: t[t.length - 1], peak: st ? st.peakParticles : 0 };
      json.perf.push(row);
      md.push(`| ${look} | ${size} × ${size * 3 / 4} | ${low ? 'low' : 'full'} | ${seq} | ${row.median.toFixed(2)} | ${row.p95.toFixed(2)} | ${row.worst.toFixed(2)} | ${FX_LOWS(look).length > 1 ? row.peak : '–'} |`);
    }
    md.push('');
  }
  md.push(`Page problems: ${problems.length ? problems.join(' | ') : 'none'}.\n`);
  writeFileSync(out, md.join('\n'));
  writeFileSync(out.replace(/\.md$/, '.json'), JSON.stringify(json, null, 1));
  console.log(md.join('\n'));
  await browser.close();
}

function FX_LOWS(look) { return ['A', 'B', 'C', 'CA'].includes(look) ? [0, 1] : [0]; }
