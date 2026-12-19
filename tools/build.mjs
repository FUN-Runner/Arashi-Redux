// SPDX-License-Identifier: GPL-2.0-only
// Build the standalone pages from the ES modules in src/. No dependencies.
//   dist/index.html        the game (src/app/main.mjs, page tools/page.html)
//   dist/visual-lab.html   the M3C visual lab (src/lab/lab.mjs, page tools/lab.html)
//   dist/m6a-lab.html      the M6A design lab, a prototype (src/lab/m6a.mjs, page tools/m6a-lab.html)
// Usage: node tools/build.mjs            write every page
//        node tools/build.mjs --check    exit 1 if any page is not what the sources produce
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PAGES = {
  'dist/index.html': { entry: 'src/app/main.mjs', page: 'tools/page.html', title: 'Classic (M3C)', start: 'startApp(ARASHI_DATA, window, ARASHI_SOUNDS);', sounds: true },
  'dist/visual-lab.html': { entry: 'src/lab/lab.mjs', page: 'tools/lab.html', title: 'visual lab (M3C)', start: 'startLab(ARASHI_DATA, window);', sounds: false },
  'dist/m6a-lab.html': { entry: 'src/lab/m6a.mjs', page: 'tools/m6a-lab.html', title: 'M6A reactive vector design lab (prototype for owner review)', start: 'startM6aLab(ARASHI_DATA, window);', sounds: false },
  'dist/redux-candidate.html': { entry: 'src/app/redux-candidate.mjs', page: 'tools/page.html', title: 'M6 gameplay visual review candidate', start: 'startReduxCandidate(ARASHI_DATA, window, ARASHI_SOUNDS);', sounds: true, review: true },
  'dist/redux-study.html': { entry: 'src/lab/redux-study.mjs', page: 'tools/redux-study.html', title: 'Real replay Redux visual study (review only)', start: 'startReduxStudy(ARASHI_DATA, window);', sounds: false },
};
const IMPORT = /^import\s*\{[^}]*\}\s*from\s*'([^']+)';?[ \t]*$/gm;

// Modules in dependency order (imports first).
function collect(file, seen, order) {
  if (seen.has(file)) return;
  seen.add(file);
  const source = readFileSync(file, 'utf8');
  for (const m of source.matchAll(IMPORT)) collect(resolve(dirname(file), m[1]), seen, order);
  order.push({ file, source });
}

function escapeHtml(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

export function build(out = 'dist/index.html') {
  const spec = PAGES[out];
  const order = [];
  collect(resolve(root, spec.entry), new Set(), order);
  const names = new Map();
  const parts = order.map(({ file, source }) => {
    const rel = relative(root, file);
    let input=source;
    if(spec.review && rel==='src/app/main.mjs'){
      // Exact, fail-closed seams only in the review build.
      const swaps=[
        ['store = win.localStorage;', 'store = reduxCandidateStore(win.localStorage);'],
        ['const settings = storage.loadSettings();','const settings = migrateCandidateDirections(storage.loadSettings(),store);'],
        ["reverseKeys: false, mouseMode: 'right-clockwise', sensitivity: 4","...CANDIDATE_DIRECTIONS, sensitivity: 4"],
        ["focused, reverseKeys: settings.reverseKeys","focused, reverseKeys: false"],
        ["active, bound, reverseKeys: settings.reverseKeys","active, bound, reverseKeys: false"],
        ["MOUSE_MODES['right-clockwise']);","MOUSE_MODES[CANDIDATE_DIRECTIONS.mouseMode]);"],
        ["th.textContent = ACTION_LABELS[a] +","th.textContent = (a==='right'?'Right steering':a==='left'?'Left steering':ACTION_LABELS[a]) +"],
        ['const display = new Display({','const display = new ReduxCandidateDisplay({'],
        ['const result = stepOne();','const result = display.track(stepped, stepOne);'],
        ["const redux = settings.look === 'redux',","const redux = display.isNewLook || settings.look === 'redux',"],
        ["String(e.key).startsWith(SUSPEND_KEY_PREFIX)","String(e.key).startsWith(CANDIDATE_PREFIX+SUSPEND_KEY_PREFIX)"],
        ['^(INPUT|SELECT)$','^(INPUT|SELECT|TEXTAREA)$']
      ];
      for(const [before,after] of swaps){if(input.split(before).length!==2)throw Error('M6 review seam moved: '+before);input=input.replace(before,after);}
    }
    const body = input.replace(IMPORT, '').replace(/^export\s+(?=(const|let|class|function|async)\b)/gm, '');
    if (/^\s*(import|export)\b/m.test(body)) throw Error(`${rel}: only single-line named imports and exported declarations are supported`);
    // All modules share one scope in the bundle, so top-level names must be unique.
    for (const m of body.matchAll(/^(?:const|let|class|function\*?)\s+([A-Za-z_$][\w$]*)/gm)) {
      if (names.has(m[1])) throw Error(`Top-level name "${m[1]}" is declared in both ${names.get(m[1])} and ${rel}`);
      names.set(m[1], rel);
    }
    return `// ---- ${rel} ----\n${body.trim()}\n`;
  });
  const data = readFileSync(resolve(root, 'src/data/arashi-data.json'), 'utf8').trim();
  const sounds = spec.sounds ? readFileSync(resolve(root, 'src/data/arashi-sounds.json'), 'utf8').trim() : null;
  const script = [
    `// Arashi Redux, ${spec.title}. Licensed under the GNU GPL version 2 only; see "Credits and licences".`,
    '// Built by tools/build.mjs from the modules named below. Do not edit this file; edit src/ and rebuild.',
    '(function () {',
    '"use strict";',
    `const ARASHI_DATA = ${data};`,
    ...(sounds ? [`const ARASHI_SOUNDS = ${sounds};`] : []),
    ...parts,
    spec.start,
    '})();',
  ].join('\n').replace(/<\/script/gi, '<\\/script');
  new vm.Script(script, { filename: 'bundle.js' });   // syntax check, including duplicate declarations
  let page = readFileSync(resolve(root, spec.page), 'utf8');
  if(spec.review){
    const fragment=readFileSync(resolve(root,'tools/redux-candidate-options.html'),'utf8');
    if(page.split('<fieldset id="display-options"').length!==2)throw Error('Review options seam moved');
    page=page.replace('<fieldset id="display-options"',fragment+'\n      <fieldset id="display-options"')
      .replace('Arashi Redux — Classic (M5 candidate build)','Arashi Redux — M6 visual playtest')
      .replace('M5 candidate build · not a release','M6 visual playtest · separate review data')
      .replace('Rotary: right turns clockwise (original default)','Rotary: right turns clockwise (original)')
      .replace('Rotary: left turns clockwise</option>','Rotary: left turns clockwise (default)</option>')
      .replace('Reverse left / right keys and gamepad','Keyboard / gamepad: right moves right at bottom (default)')
      .replace('</style>', '#redux-review-controls label{display:flex;flex-wrap:wrap;justify-content:space-between;margin:.3rem 0}#redux-review-controls label span{flex:1}#redux-review-controls input[type=range]{max-width:45%}#redux-review-controls select{max-width:100%}#candidate-preset{width:100%;min-height:5rem;background:#121722;color:#dce7f3;border:1px solid #47516a}#candidate-tweaks{margin:.5rem 0}#candidate-tweaks>summary{color:#9bdcff;cursor:pointer}#candidate-frame{width:100%;height:auto;aspect-ratio:4/3;margin:.4rem 0;cursor:default}</style>');
  }
  return page
    .replace('__MIT_LICENSE__', () => escapeHtml(readFileSync(resolve(root, 'research/ARASHI-LICENSE.txt'), 'utf8').trim()))
    .replace('__GPL_LICENSE__', () => escapeHtml(readFileSync(resolve(root, 'LICENSE'), 'utf8').trim()))
    .replace('__SCRIPT__', () => script);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let stale = false;
  for (const name of Object.keys(PAGES)) {
    const out = resolve(root, name), html = build(name);
    if (process.argv.includes('--check')) {
      let current = '';
      try { current = readFileSync(out, 'utf8'); } catch { /* missing */ }
      if (current !== html) { console.error(`${name} is out of date; run node tools/build.mjs`); stale = true; } else console.log(`${name} matches the sources`);
    } else {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, html);
      console.log(`wrote ${name} (${html.length} bytes)`);
    }
  }
  if (stale) process.exit(1);
}
