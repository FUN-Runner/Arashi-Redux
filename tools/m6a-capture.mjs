// SPDX-License-Identifier: GPL-2.0-only
// M6A evidence from the design lab (dist/m6a-lab.html), in headless Google Chrome. Every picture is
// the lab's own canvas, stepped deterministically (seek, then renderer ticks), never a page
// screenshot and never a staged scene. Needs Playwright (not a project dependency) and, for motion,
// ffmpeg on the PATH.
//   stills <dir>                before / peak / after stills of each moment: Classic, Redux, A, B, C, C+A
//   motion <dir>                MP4 reels (normal speed, 30.075 frames a second = every 2nd tick)
//   sheet <dir> <query> <ticks> <every>   a contact sheet of frames (for quick review)
// Usage: NODE_PATH="$(npm root -g)" node tools/m6a-capture.mjs <mode> <dir> [...]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LOOKS = ['classic', 'redux', 'A', 'B', 'C', 'CA'];

// name: [sequence, moment, steps before, steps after]. The moment's step comes from the lab's own
// markers (a dry run of the replay), so the stills follow the replay, not hand-picked numbers.
export const MOMENTS = {
  'quiet-l1': ['l1-early', 'quiet', 0, null],
  'fire-l1': ['l1-early', 'first kill', -6, null],
  'kill-l8': ['l8-zap', 'densest', 0, null],
  'zap-l18': ['d129-transition', 'superzap', -4, 8],
  'dense-l40': ['l40-dense', 'densest', 0, null],
  'death-l20': ['d130-capture', 'ship lost', -13, 10],
  'plasma-l14': ['d135-plasma', 'ship lost', -4, 10],
  'transition-l18': ['d129-transition', 'fly-through', -4, 24],
  'arrival-l19': ['d129-transition', 'arrival', -2, 12],
};

// Motion reels: [sequence, from step, to step] clips, joined.
export const REEL = [
  ['l1-early', 100, 175],          // first shots and kills on level 1, after the quiet start
  ['l8-zap', 40, 100],             // dense fire and the superzap on level 8
  ['d130-capture', 50, 95],        // a Flipper drags the ship down (recorded demo)
  ['d129-transition', 45, 150],    // superzap, then the fly-through to level 19 (recorded demo)
];

async function open(browser, width = 1500, height = 1100) {
  const page = await browser.newPage({ viewport: { width, height } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.problems = problems;
  return page;
}

export const LAB = 'file://' + fileURLToPath(new URL('../dist/m6a-lab.html', import.meta.url)).split('/').map(encodeURIComponent).join('/');

async function load(page, query) {
  await page.goto(LAB + '?' + query);
  await page.waitForFunction(() => window.__m6a && window.__m6a.ready);
}

// All of the view's canvases side by side, each with its name above, as one PNG data URL.
async function composite(page, label = true) {
  return page.evaluate((label) => {
    const cs = [...document.querySelectorAll('canvas.shot')], bar = label ? 28 : 0;
    const w = cs.reduce((a, c) => a + c.width, 0) + (cs.length - 1) * 8, h = cs[0].height + bar;
    const out = document.createElement('canvas');
    out.width = w; out.height = h + (h & 1); out.width += out.width & 1;
    const x = out.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, out.width, out.height);
    let ox = 0;
    for (const c of cs) {
      if (label) { x.fillStyle = '#c9cfdc'; x.font = '18px Menlo, monospace'; x.fillText(c.closest('figure').querySelector('figcaption').textContent.split(' — ')[0], ox + 8, 20); }
      x.drawImage(c, ox, bar);
      ox += c.width + 8;
    }
    return out.toDataURL('image/png');
  }, label);
}

const png = (url) => Buffer.from(url.split(',')[1], 'base64');

// Stills are kept as lossless WebP: exactly the canvas pixels, about a quarter of the PNG size.
function webp(buf, out) {
  return new Promise((res, rej) => {
    const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'png_pipe', '-i', '-', '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    p.on('close', (c) => (c ? rej(Error('ffmpeg ' + c)) : res()));
    p.stdin.end(buf);
  });
}

async function stills(browser, dir) {
  mkdirSync(dir, { recursive: true });
  const page = await open(browser);
  const index = [];
  for (const [name, [seq, label, before, after]] of Object.entries(MOMENTS)) {
    await load(page, `seq=${seq}&view=all&size=1280`);
    const m = (await page.evaluate((s) => window.__m6a.markers(s), seq)).find((x) => x.label.startsWith(label));
    if (!m) throw Error(`${name}: no "${label}" marker in ${seq}`);
    const at = { before: m.step + before, peak: m.step + (before < 0 && after != null ? 1 : 0), after: after == null ? null : m.step + after };
    for (const [phase, step] of Object.entries(at)) {
      if (step == null || (phase === 'before' && before === 0)) continue;
      await page.evaluate((st) => window.__m6a.seek(st, 1), step);
      // Named by each canvas's own look. The Original look is left out (Classic minus the Dynamic
      // background; it is in the lab).
      const imgs = await page.evaluate(() => [...document.querySelectorAll('canvas.shot')].map((c) => [c.dataset.look, c.toDataURL('image/png')]));
      for (const [look, u] of imgs) if (look !== 'original') await webp(png(u), `${dir}/${name}-${phase}-${look}.webp`);
      index.push([name, phase, seq, step]);
    }
  }
  if (page.problems.length) throw Error('page problems: ' + page.problems.join(' | '));
  return index;
}

function ffmpeg(out, fps, extra = []) {
  const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', ...extra, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '24', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => p.on('close', (c) => (c ? rej(Error('ffmpeg ' + c)) : res())));
  return { write: (buf) => new Promise((res) => (p.stdin.write(buf) ? res() : p.stdin.once('drain', res))), end: () => { p.stdin.end(); return done; } };
}

// One reel: the REEL clips for a query (look, view, settings), 2 ticks per frame.
async function reel(page, query, out, { label = true } = {}) {
  const enc = ffmpeg(out, (60.15 / 2).toFixed(3));
  let frames = 0;
  for (const [seq, from, to] of REEL) {
    await load(page, `seq=${seq}&${query}`);
    await page.evaluate((st) => window.__m6a.seek(st, 0), from);
    for (let t = from * 3; t < to * 3; t += 2) {
      await page.evaluate(() => window.__m6a.ticks(2));
      await enc.write(png(await composite(page, label)));
      frames++;
    }
  }
  await enc.end();
  return frames;
}

export const REELS = {
  'reel-A': 'view=single&left=A&size=960', 'reel-B': 'view=single&left=B&size=960', 'reel-C': 'view=single&left=C&size=960',
  'reel-CA': 'view=single&left=CA&size=960', 'reel-classic-CA': 'view=pair&left=classic&right=CA&size=640', 'reel-CA-reduced': 'view=modes&left=CA&size=640',
  'reel-abc': 'view=abc&size=640',
  'reel-A-reduced': 'view=modes&left=A&size=640', 'reel-B-reduced': 'view=modes&left=B&size=640', 'reel-C-reduced': 'view=modes&left=C&size=640',
  'reel-classic-redux': 'view=pair&left=classic&right=redux&size=640',
};

async function sheet(browser, dir, query, ticks, every, name = 'sheet') {
  mkdirSync(dir, { recursive: true });
  const page = await open(browser, 1500, 1100);
  await load(page, query);
  const frames = [];
  for (let t = 0; t < ticks; t += every) { frames.push(await composite(page, false)); await page.evaluate((n) => window.__m6a.ticks(n), every); }
  const enc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-i', '-', '-vf', `scale=iw/2:ih/2,tile=4x${Math.ceil(frames.length / 4)}:padding=4`, '-frames:v', '1', `${dir}/${name}.png`], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (const f of frames) enc.stdin.write(png(f));
  enc.stdin.end();
  await new Promise((r) => enc.on('close', r));
  return page.problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const require = createRequire(import.meta.url);
  const playwright = require('playwright');
  const [mode, dir, ...rest] = process.argv.slice(2);
  const browser = await playwright.chromium.launch({ channel: 'chrome' });
  if (mode === 'stills') {
    const index = await stills(browser, dir);
    console.log(`${index.length} moments × ${LOOKS.length} looks written to ${dir}`);
  } else if (mode === 'motion') {
    mkdirSync(dir, { recursive: true });
    const page = await open(browser, 2100, 1100);
    const only = rest.length ? rest : Object.keys(REELS);
    for (const name of only) console.log(name, await reel(page, REELS[name], `${dir}/${name}.mp4`), 'frames');
    if (page.problems.length) throw Error('page problems: ' + page.problems.join(' | '));
  } else if (mode === 'sheet') {
    const [query, ticks = '36', every = '3', name] = rest;
    const problems = await sheet(browser, dir, query, Number(ticks), Number(every), name);
    console.log('sheet written; page problems:', problems.length ? problems.join(' | ') : 'none');
  } else console.error('modes: stills, motion, sheet');
  console.log(browser.version());
  await browser.close();
}
