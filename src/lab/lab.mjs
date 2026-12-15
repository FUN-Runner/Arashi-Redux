// SPDX-License-Identifier: GPL-2.0-only
// The M3C visual lab: real game and title screens (seeded scenes, src/lab/scenes.mjs) drawn by the
// real renderers with any look, background, effect setting and title candidate, alone or side by side.
// Every setting is in the page address, so a link or a screenshot can be reproduced exactly.
import { SCENES, stepScene } from './scenes.mjs';
import { Display } from '../render/display.mjs';
import { TitleBrand, TITLE_TREATMENTS, TITLE_TREATMENT_LABELS } from '../shell/brand.mjs';
import { TitleSequence } from '../shell/title.mjs';
import { largestJump } from '../render/flash.mjs';
import { screenPalette } from '../render/scene.mjs';

// The approved defaults (owner, 2026-12-15): Classic renderer, Dynamic background, title B; Redux values
// glow 40, lines 125, particles 40, trails off.
const DEFAULTS = { scene: 'level-8', look: 'classic', bg: 'dynamic', glow: 40, thick: 125, part: 40, trail: 0, flash: 'off', motion: 'normal', title: 'outline', view: 'single', size: 1280, step: 0 };
const FLASH_LABELS = { off: 'Flashing as is', on: 'Gentle flashing', strict: 'No full-screen flashes' };
const VIEWS = { single: 'Single view', looks: 'Original look | these settings', flash: 'Flashing as is | reduced' };

export function labSettings(search) {
  const p = new URLSearchParams(search), s = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) if (p.has(k)) s[k] = typeof DEFAULTS[k] === 'number' ? Number(p.get(k)) || 0 : p.get(k);
  if (!SCENES[s.scene]) s.scene = DEFAULTS.scene;
  if (!VIEWS[s.view]) s.view = 'single';
  if (![640, 1280, 1920].includes(s.size)) s.size = 1280;
  if (!TITLE_TREATMENTS.includes(s.title)) s.title = 'outline';
  if (!FLASH_LABELS[s.flash]) s.flash = 'off';
  return s;
}

// The display settings for one panel of a view.
export function panelSettings(s, view, side) {
  const own = { look: s.look, background: s.bg, glow: s.glow, thickness: s.thick, particles: s.part, trails: s.trail, reduceFlashing: s.flash };
  if (view === 'looks' && side === 0) return { look: 'classic', background: 'black', reduceFlashing: 'off', glow: 0, thickness: 100, particles: 0, trails: 0, label: 'Original look (Classic, black, original title)', title: 'classic' };
  if (view === 'flash') { const mode = side ? (s.flash === 'off' ? 'strict' : s.flash) : 'off'; return { ...own, reduceFlashing: mode, label: FLASH_LABELS[mode], title: s.title }; }
  return { ...own, label: view === 'looks' ? 'These settings' : '', title: s.title };
}

// ctx: the panel's canvas, drawn on at every lead-in step as in play (trails build up); without one
// only reduced flashing watches the steps.
export function makePanel(data, s, view, side, createCanvas, ctx = null, { lead: useLead = true } = {}) {
  const settings = panelSettings(s, view, side);
  const scene = SCENES[s.scene].make(data);
  const display = new Display({ createCanvas, prefersReducedMotion: s.motion === 'reduce' });
  display.configure(settings);
  const brand = new TitleBrand(settings.title);
  const panel = { scene, display, brand, settings, steps: 0, jump: 0, lastPalette: null };
  // The scene's lead-in, then any extra steps from the address. Reduced flashing and the title
  // branding watch every step, as they would in play.
  const lead = (useLead && SCENES[s.scene].lead) || {};
  const watch = () => (ctx ? drawPanel(ctx, panel, true) : prime(panel));
  for (let i = 0; i < 2000 && (lead.until ? !lead.until(scene) : i < (lead.steps || 0)); i++) { advance(panel); watch(); }
  for (let i = 0; i < s.step; i++) { advance(panel); watch(); }
  return panel;
}

export function advance(panel) {
  stepScene(panel.scene);
  panel.steps++;
  panel.brand.step(panel.scene instanceof TitleSequence && !panel.scene.demo ? panel.scene : null);
}

function prime(panel) {
  panel.display.observe(panel.scene);
  const shown = panel.display.reducingFlashes ? panel.display.flash.shown : screenPalette(panel.scene);
  if (panel.lastPalette && shown) panel.jump = Math.max(panel.jump, largestJump(panel.lastPalette, shown));
  panel.lastPalette = shown && shown.map((c) => c.slice());
}

export function drawPanel(ctx, panel, advanced) {
  panel.display.draw(ctx, panel.scene, { overlay: panel.scene instanceof TitleSequence ? panel.brand.lines : null, advanced });
  const shown = panel.display.reducingFlashes ? panel.display.flash.shown : screenPalette(panel.scene);
  if (panel.lastPalette && shown) panel.jump = Math.max(panel.jump, largestJump(panel.lastPalette, shown));
  panel.lastPalette = shown && shown.map((c) => c.slice());
}

// Temporal luminance of a scene as drawn, for the flash report (tools/flash-report.mjs): draws every
// step on a small canvas and returns, per step, the mean relative luminance (sRGB, 0..1) and the
// share of the picture whose luminance changed by 0.1 or more since the previous step.
export function measureScene(data, query, steps, createCanvas) {
  const s = labSettings(query), canvas = createCanvas(320, 240), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const panel = makePanel(data, { ...s, step: 0 }, 'single', 0, createCanvas, null, { lead: false });
  const lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  let previous = null;
  const out = [];
  for (let i = 0; i < steps; i++) {
    advance(panel);
    drawPanel(ctx, panel, true);
    const d = ctx.getImageData(0, 0, 320, 240).data, lum = new Float32Array(320 * 240);
    let sum = 0, changed = 0;
    for (let p = 0, q = 0; p < d.length; p += 4, q++) {
      lum[q] = 0.2126 * lin[d[p]] + 0.7152 * lin[d[p + 1]] + 0.0722 * lin[d[p + 2]];
      sum += lum[q];
      if (previous && Math.abs(lum[q] - previous[q]) >= 0.1) changed++;
    }
    out.push({ mean: sum / lum.length, changed: previous ? changed / lum.length : 0 });
    previous = lum;
  }
  return out;
}

export function startLab(data, win = window) {
  const doc = win.document, $ = (id) => doc.getElementById(id);
  let s = labSettings(win.location.search), panels = [], playing = false, timer = null;
  const stage = $('stage'), info = $('info'), link = $('link');
  const createCanvas = (w, h) => { const c = doc.createElement('canvas'); c.width = w; c.height = h; return c; };
  const fill = (id, entries) => { const el = $(id); for (const [v, label] of entries) { const o = doc.createElement('option'); o.value = v; o.textContent = label; el.appendChild(o); } };
  fill('scene', Object.entries(SCENES).map(([k, v]) => [k, v.label]));
  fill('view', Object.entries(VIEWS));
  fill('title', TITLE_TREATMENTS.map((t) => [t, TITLE_TREATMENT_LABELS[t]]));
  const controls = { scene: 'scene', look: 'look', bg: 'bg', glow: 'glow', thick: 'thick', part: 'part', trail: 'trail', flash: 'flash', motion: 'motion', title: 'title', view: 'view', size: 'size' };

  function toForm() { for (const [k, id] of Object.entries(controls)) $(id).value = String(s[k]); }
  function fromForm() {
    const next = { ...s };
    for (const [k, id] of Object.entries(controls)) next[k] = typeof DEFAULTS[k] === 'number' ? Number($(id).value) : $(id).value;
    return next;
  }
  function address() {
    const p = new URLSearchParams();
    for (const k of Object.keys(DEFAULTS)) if (s[k] !== DEFAULTS[k]) p.set(k, String(s[k]));
    return win.location.pathname + (p.toString() ? '?' + p : '');
  }

  function build() {
    stage.textContent = '';
    const views = s.view === 'single' ? [0] : [0, 1];
    panels = views.map((side) => {
      const canvas = createCanvas(s.size, s.size * 3 / 4), ctx = canvas.getContext('2d');
      const panel = makePanel(data, s, s.view, side, createCanvas, ctx);
      const box = doc.createElement('figure');
      canvas.className = 'shot';
      canvas.dataset.side = String(side);
      const cap = doc.createElement('figcaption');
      cap.textContent = panel.settings.label || `${s.look === 'redux' ? 'Redux' : 'Classic'} · ${s.bg} background`;
      box.append(canvas, cap);
      stage.appendChild(box);
      panel.canvas = canvas;
      panel.ctx = ctx;
      return panel;
    });
    stage.className = panels.length > 1 ? 'two' : 'one';
    for (const p of panels) drawPanel(p.ctx, p, false);
    show();
  }

  function show() {
    const p = panels[0], g = p.scene;
    const where = g.level ? `level ${g.level.lvNumber}, phase ${g.phase}, game step ${g.frameCounter}` : g.constructor.name;
    info.textContent = `${SCENES[s.scene].label} · ${where} · ${p.steps} steps since the scene's start` +
      (panels.length > 1 ? ` · largest field/background change per step: ${panels.map((x) => Math.round(x.jump * 100) + '%').join(' vs ')}` : '');
    link.value = win.location.origin === 'null' || win.location.protocol === 'file:' ? address() : win.location.origin + address();
    for (const id of ['glow', 'thick', 'part', 'trail']) $(id).disabled = s.look !== 'redux';
  }

  function step() {
    for (const p of panels) { advance(p); drawPanel(p.ctx, p, true); }
    show();
  }

  function changed() {
    const next = fromForm(), rebuild = ['scene', 'view', 'size', 'motion'].some((k) => next[k] !== s[k]) || next.title !== s.title;
    s = next;
    s.step = 0;
    win.history.replaceState(null, '', address());
    if (rebuild) { build(); return; }
    for (const p of panels) {
      p.settings = panelSettings(s, s.view, panels.indexOf(p));
      p.display.configure(p.settings);
      drawPanel(p.ctx, p, false);
    }
    show();
  }

  for (const id of Object.values(controls)) $(id).addEventListener(['glow', 'thick', 'part', 'trail'].includes(id) ? 'input' : 'change', changed);
  $('play').addEventListener('click', () => {
    playing = !playing;
    $('play').textContent = playing ? 'Pause' : 'Play';
    if (playing) timer = win.setInterval(step, 1000 / 20.05); else win.clearInterval(timer);
  });
  $('step').addEventListener('click', step);
  $('reset').addEventListener('click', () => { s.step = 0; build(); });

  toForm();
  build();
  win.__lab = { get settings() { return s; }, get panels() { return panels; }, step, measure: (query, steps) => measureScene(data, query, steps, createCanvas), ready: true };
}
