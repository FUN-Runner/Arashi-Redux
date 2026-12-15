// SPDX-License-Identifier: GPL-2.0-only
// Save the visual lab's canvases as PNG files at their actual resolution (canvas pixels, not a page
// screenshot), for a list of lab views. Needs a Playwright install (not a project dependency).
// Usage: NODE_PATH="$(npm root -g)" node tools/lab-shots.mjs <output-folder> [chrome|firefox] [name=query ...]
// Without views it takes the standard M3C evidence set (EVIDENCE below).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Every view names its look, background and title, so it does not depend on the lab's defaults.
export const EVIDENCE = {
  // The approved defaults (owner, 2026-12-15): Classic renderer, Dynamic background, title B
  'default-level-1': 'scene=level-1&look=classic&bg=dynamic', 'default-level-8': 'scene=level-8&look=classic&bg=dynamic',
  'default-level-17': 'scene=level-17&look=classic&bg=dynamic', 'default-level-40': 'scene=level-40&look=classic&bg=dynamic',
  'default-title-B': 'scene=title-logo&look=classic&bg=dynamic&title=outline',
  // The Original look preset: exactly the original presentation
  'original-level-1': 'scene=level-1&look=classic&bg=black&title=classic', 'original-level-8': 'scene=level-8&look=classic&bg=black&title=classic',
  'original-level-17': 'scene=level-17&look=classic&bg=black&title=classic', 'original-level-40': 'scene=level-40&look=classic&bg=black&title=classic',
  'original-title': 'scene=title-logo&look=classic&bg=black&title=classic',
  // Redux with the PMO starting values (glow 40, lines 125, particles 40, trails off), each background
  'redux-dynamic-level-8': 'scene=level-8&look=redux&bg=dynamic', 'redux-dynamic-level-17': 'scene=level-17&look=redux&bg=dynamic',
  'redux-dynamic-level-40': 'scene=level-40&look=redux&bg=dynamic', 'redux-subtle-level-8': 'scene=level-8&look=redux&bg=subtle',
  'redux-black-level-8': 'scene=level-8&look=redux&bg=black', 'redux-title-B': 'scene=title-logo&look=redux&bg=dynamic&title=outline',
  // Effect range
  'redux-noglow-thin-level-40': 'scene=level-40&look=redux&bg=black&glow=0&thick=60&part=0', 'redux-strong-level-40': 'scene=level-40&look=redux&bg=black&glow=100&thick=200&part=100',
  'redux-trails-level-17': 'scene=level-17&look=redux&bg=black&trail=50&step=8',
  // Title alternatives (still selectable)
  'alt-title-A': 'scene=title-logo&look=classic&bg=dynamic&title=rule', 'alt-title-C': 'scene=title-logo&look=classic&bg=dynamic&title=segment',
  // Reduced flashing (left as is, right reduced)
  'flash-superzap-strict': 'scene=superzap&view=flash&flash=strict', 'flash-superzap-gentle': 'scene=superzap&view=flash&flash=on',
  'flash-lightning-strict': 'scene=title-lightning&view=flash&flash=strict', 'flash-lightning-gentle': 'scene=title-lightning&view=flash&flash=on',
  'flash-extra-ship-strict': 'scene=extra-ship&view=flash&flash=strict',
  // Other screens, default look
  'default-level-select': 'scene=level-select&look=classic&bg=dynamic', 'default-game-over': 'scene=game-over&look=classic&bg=dynamic', 'default-title-demo': 'scene=title-demo&look=classic&bg=dynamic',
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
