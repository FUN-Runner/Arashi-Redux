// SPDX-License-Identifier: GPL-2.0-only
// Temporal luminance report for the reduced-flashing modes (M3C). Draws real scenes step by step in
// the visual lab (headless Chrome), measures every drawn step (mean relative luminance; share of the
// picture whose luminance changed by 0.1 or more) and counts flash pairs the way WCAG 2.3.1 describes
// a "general flash": two opposing changes of 0.1 or more in relative luminance. Here a change counts
// when it covers a quarter of the picture or more (WCAG: 25 % of a 10-degree field of view, which is a
// smaller area; so this count is an estimate, not a pass or fail). Steps run at 20.05 a second.
// Usage: NODE_PATH="$(npm root -g)" node tools/flash-report.mjs [output.md]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SEQUENCES = [
  ['Title loop from the start (two lightning strikes)', 'scene=title-start', 700],
  ['Superzapper (level 8)', 'scene=superzap', 40],
  ['Extra ship colour run (level 1)', 'scene=extra-ship', 40],
  ['Ordinary play (level 40)', 'scene=level-40', 200],
];
const MODES = [['off', 'Off (original)'], ['on', 'Gentle'], ['strict', 'No full-screen flashes']];
const AREA = 0.25, STEPS_PER_SECOND = 20;

export function analyse(frames) {
  let maxDelta = 0, maxArea = 0;
  const transitions = [];
  frames.forEach((f, i) => {
    if (!i) return;
    const d = f.mean - frames[i - 1].mean;
    maxDelta = Math.max(maxDelta, Math.abs(d));
    maxArea = Math.max(maxArea, f.changed);
    if (f.changed >= AREA) transitions.push({ i, dir: Math.sign(d) || 1 });
  });
  const flashes = [];
  for (let k = 1; k < transitions.length; k++) if (transitions[k].dir !== transitions[k - 1].dir) { flashes.push(transitions[k].i); k++; }
  let perSecond = 0;
  for (const end of flashes) perSecond = Math.max(perSecond, flashes.filter((x) => x > end - STEPS_PER_SECOND && x <= end).length);
  return { maxDelta, maxArea, flashes: flashes.length, perSecond, peak: Math.max(...frames.map((f) => f.mean)) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const require = createRequire(import.meta.url);
  const playwright = require('playwright');
  const out = process.argv[2];
  const browser = await playwright.chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  const lab = 'file://' + fileURLToPath(new URL('../dist/visual-lab.html', import.meta.url)).split('/').map(encodeURIComponent).join('/');
  await page.goto(lab);
  await page.waitForFunction(() => window.__lab && window.__lab.ready);
  const rows = [];
  for (const [label, query, steps] of SEQUENCES) {
    for (const [mode, modeLabel] of MODES) {
      const frames = await page.evaluate(([q, n]) => window.__lab.measure('?' + q, n), [query + '&flash=' + mode, steps]);
      const a = analyse(frames);
      rows.push(`| ${label} | ${modeLabel} | ${a.peak.toFixed(3)} | ${a.maxDelta.toFixed(3)} | ${Math.round(a.maxArea * 100)} % | ${a.flashes} | ${a.perSecond} |`);
      console.log(label, mode, JSON.stringify(a));
    }
  }
  const text = `# Temporal luminance report (M3C)

Made by \`tools/flash-report.mjs\` in ${browser.version()} from the visual lab with the approved defaults (Classic renderer, Dynamic background, title B), measured on a 320 × 240 drawing of every step. **An estimate for review, not a photosensitivity certification.**

Columns: highest mean relative luminance of a step; largest change of mean luminance between two steps; largest share of the picture whose luminance changed by 0.1 or more between two steps; flash pairs (two opposing changes over a quarter of the picture or more); most flash pairs within any one second (WCAG 2.3.1's general flash threshold is 3 a second).

| Sequence | Reduce flashing | Peak mean | Largest step change | Largest changed area | Flash pairs | Most per second |
|---|---|---|---|---|---|---|
${rows.join('\n')}
`;
  if (out) writeFileSync(out, text);
  console.log(text);
  await browser.close();
}
