// SPDX-License-Identifier: GPL-2.0-only
// Save the visual lab's canvases as PNG files at their actual resolution (canvas pixels, not a page
// screenshot), for a list of lab views. Needs a Playwright install (not a project dependency).
// Usage: NODE_PATH="$(npm root -g)" node tools/lab-shots.mjs <output-folder> [chrome|firefox] [name=query ...]
// Without views it takes the standard M3C evidence set (EVIDENCE below).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const EVIDENCE = {
  // Classic reference, every scene
  'classic-level-1': 'scene=level-1&look=classic', 'classic-level-8': 'scene=level-8&look=classic',
  'classic-level-17': 'scene=level-17&look=classic', 'classic-level-40': 'scene=level-40&look=classic',
  'classic-title-logo': 'scene=title-logo&look=classic&title=classic',
  // Redux, default effect values, each background
  'redux-black-level-1': 'scene=level-1', 'redux-black-level-8': 'scene=level-8',
  'redux-black-level-17': 'scene=level-17', 'redux-black-level-40': 'scene=level-40',
  'redux-subtle-level-8': 'scene=level-8&bg=subtle', 'redux-dynamic-level-8': 'scene=level-8&bg=dynamic',
  'redux-dynamic-level-17': 'scene=level-17&bg=dynamic', 'redux-dynamic-level-40': 'scene=level-40&bg=dynamic',
  'classic-dynamic-level-40': 'scene=level-40&look=classic&bg=dynamic',
  // Effect range
  'redux-noglow-thin-level-40': 'scene=level-40&glow=0&thick=60&part=0', 'redux-strong-level-40': 'scene=level-40&glow=100&thick=200&part=100',
  'redux-trails-level-17': 'scene=level-17&trail=50&step=8',
  // Title candidates, hard lines and enhanced
  'title-A-classic-lines': 'scene=title-logo&look=classic&title=rule', 'title-A-redux': 'scene=title-logo&title=rule',
  'title-B-classic-lines': 'scene=title-logo&look=classic&title=outline', 'title-B-redux': 'scene=title-logo&title=outline',
  'title-C-classic-lines': 'scene=title-logo&look=classic&title=segment', 'title-C-redux': 'scene=title-logo&title=segment',
  // Reduced flashing comparisons (left as is, right reduced)
  'flash-superzap': 'scene=superzap&view=flash', 'flash-title-lightning': 'scene=title-lightning&view=flash&look=classic',
  // Other screens
  'redux-level-select': 'scene=level-select&bg=subtle', 'redux-game-over': 'scene=game-over&bg=subtle', 'redux-title-demo': 'scene=title-demo&bg=dynamic',
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const require = createRequire(import.meta.url);
  const playwright = require('playwright');
  const [out, engine = 'chrome', ...pairs] = process.argv.slice(2);
  if (!out) { console.error('Usage: node tools/lab-shots.mjs <output-folder> [chrome|firefox] [name=query ...]'); process.exit(2); }
  const views = pairs.length ? Object.fromEntries(pairs.map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)])) : EVIDENCE;
  mkdirSync(out, { recursive: true });
  const browser = engine === 'firefox' ? await playwright.firefox.launch() : await playwright.chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  const base = 'file://' + fileURLToPath(new URL('../dist/visual-lab.html', import.meta.url)).split('/').map(encodeURIComponent).join('/');
  for (const [name, query] of Object.entries(views)) {
    await page.goto(base + '?' + query);
    await page.waitForFunction(() => window.__lab && window.__lab.ready);
    const shots = await page.evaluate(() => [...document.querySelectorAll('canvas.shot')].map((c) => c.toDataURL('image/png')));
    shots.forEach((url, i) => writeFileSync(`${out}/${name}${shots.length > 1 ? (i ? '-right' : '-left') : ''}.png`, Buffer.from(url.split(',')[1], 'base64')));
    console.log(`${name}: ${query}`);
  }
  console.log(`${browser.version()}: ${Object.keys(views).length} views; page problems: ${problems.length ? problems.join(' | ') : 'none'}`);
  await browser.close();
}
