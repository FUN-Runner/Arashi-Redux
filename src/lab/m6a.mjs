// SPDX-License-Identifier: GPL-2.0-only
// M6A design lab (issue #22): Classic, the current Redux and the three reactive vector prototypes
// (A Vector Current, B Deep Field, C Pulse / Impact) drawing the SAME game at the SAME step.
//
// One game is stepped; every panel only reads it. The clock runs in renderer ticks, three per game
// step (the original's 60.15 Hz Macintosh tick), so effects move smoothly between the 20.05 game
// steps a second while game objects stay where the step put them. Playing uses the real clock
// (with no backlog: at most 6 ticks per frame); seeking replays the sequence from its start tick by
// tick, so a given address always shows exactly the same picture. Everything is in the address.
import { M6A_SEQUENCES, m6aMarkers } from './m6a-scenes.mjs';
import { Display } from '../render/display.mjs';
import { VectorFieldRenderer, FX_TREATMENTS } from '../render/fx/vectorfield.mjs';
import { FX_TICKS_PER_STEP, FX_TICK_MS } from '../render/fx/fxcore.mjs';

export const M6A_LOOKS = {
  original: { label: 'Original look', note: 'Classic, black background (the exact original)' },
  classic: { label: 'Classic (default)', note: 'Classic + Dynamic background: the approved default' },
  redux: { label: 'Redux (current M3C)', note: 'Redux at its approved values: glow 40, lines 125 %, particles 40, trails off, Dynamic' },
  A: { label: FX_TREATMENTS.A.label, note: 'light runs in the lines' },
  B: { label: FX_TREATMENTS.B.label, note: 'light lives in space' },
  C: { label: FX_TREATMENTS.C.label, note: 'light lives in events' },
  CA: { label: FX_TREATMENTS.CA.label, note: "C's events and restrained field, with A's rim rail and hit registration" },
};
export const M6A_VIEWS = {
  single: 'Single (full size)', pair: 'Pair: left | right', abc: 'A | B | C', all: 'Classic, Redux, A, B, C, C+A', modes: 'Normal | reduced motion + no full-screen flashes',
};
const M6A_DEFAULTS = { seq: 'd129-transition', view: 'single', left: 'A', right: 'C', t: 0, k: 0, int: 100, motion: 'normal', flash: 'off', size: 1280, dpr: 0, speed: 1, loop: 1, low: 0, play: 0 };

export function m6aSettings(search) {
  const p = new URLSearchParams(search), s = { ...M6A_DEFAULTS };
  for (const k of Object.keys(M6A_DEFAULTS)) if (p.has(k)) s[k] = typeof M6A_DEFAULTS[k] === 'number' ? Number(p.get(k)) || 0 : p.get(k);
  if (!M6A_SEQUENCES[s.seq]) s.seq = M6A_DEFAULTS.seq;
  if (!M6A_VIEWS[s.view]) s.view = 'single';
  if (!M6A_LOOKS[s.left]) s.left = 'A';
  if (!M6A_LOOKS[s.right]) s.right = 'C';
  if (![640, 960, 1280, 1920].includes(s.size)) s.size = 1280;
  if (!['off', 'gentle', 'strict'].includes(s.flash)) s.flash = 'off';
  if (!['normal', 'reduce'].includes(s.motion)) s.motion = 'normal';
  if (![1, 0.5, 0.25].includes(s.speed)) s.speed = 1;
  s.int = Math.max(0, Math.min(150, s.int));
  s.t = Math.max(0, Math.min(M6A_SEQUENCES[s.seq].steps, Math.trunc(s.t)));
  s.k = Math.max(0, Math.min(FX_TICKS_PER_STEP - 1, Math.trunc(s.k)));
  return s;
}

// Which looks a view shows, and with which motion and flash settings.
export function m6aPanels(s) {
  const own = { motion: s.motion, flash: s.flash };
  switch (s.view) {
    case 'pair': return [{ look: s.left, ...own }, { look: s.right, ...own }];
    case 'abc': return ['A', 'B', 'C'].map((look) => ({ look, ...own }));
    case 'all': return ['classic', 'redux', 'A', 'B', 'C', 'CA'].map((look) => ({ look, ...own }));
    case 'modes': return [{ look: s.left, ...own }, { look: s.left, motion: 'reduce', flash: 'strict', tag: 'reduced motion, no full-screen flashes' }];
    default: return [{ look: s.left, ...own }];
  }
}

// One panel: a look drawing the shared game.
export class M6aPanel {
  constructor(spec, s, createCanvas) {
    this.spec = spec;
    this.look = spec.look;
    this.times = [];
    if (FX_TREATMENTS[spec.look]) {
      this.fx = new VectorFieldRenderer({ treatment: spec.look });
      this.fx.configure({ intensity: s.int / 100, reducedMotion: spec.motion === 'reduce', flashMode: spec.flash, lowFx: !!s.low });
    } else {
      this.display = new Display({ createCanvas, prefersReducedMotion: spec.motion === 'reduce' });
      const reduce = { off: 'off', gentle: 'on', strict: 'strict' }[spec.flash];
      this.display.configure(spec.look === 'original' ? { look: 'classic', background: 'black', reduceFlashing: reduce }
        : spec.look === 'classic' ? { look: 'classic', background: 'dynamic', reduceFlashing: reduce }
          : { look: 'redux', background: 'dynamic', glow: 40, thickness: 125, particles: 40, trails: 0, reduceFlashing: reduce });
    }
  }
  afterStep(game) { if (this.fx) this.fx.step(game); else this.display.observe(game); }
  tick() { if (this.fx) this.fx.tick(); }
  render(ctx, game, sub) {
    if (this.fx) this.fx.render(ctx, game, { sub });
    else this.display.draw(ctx, game, { advanced: false });
  }
  get stats() { return this.fx ? this.fx.stats : null; }
}

// A sequence being played: the driven game, the panels, the tick counter.
export class M6aSession {
  constructor(data, s, createCanvas) {
    this.data = data;
    this.s = s;
    this.seq = M6A_SEQUENCES[s.seq];
    this.createCanvas = createCanvas;
    this.specs = m6aPanels(s);
    this.restart();
  }
  restart() {
    this.driver = this.seq.make(this.data);
    this.panels = this.specs.map((spec) => new M6aPanel(spec, this.s, this.createCanvas));
    this.ticks = 0;
    for (const p of this.panels) p.afterStep(this.game);   // attach: nothing already on screen is replayed
  }
  get game() { return this.driver.game; }
  get step() { return Math.floor(this.ticks / FX_TICKS_PER_STEP); }
  get done() { return this.step >= this.seq.steps; }
  // One renderer tick; every third one also takes a game step.
  tick() {
    if (this.done) return false;
    for (const p of this.panels) p.tick();
    this.ticks++;
    if (this.ticks % FX_TICKS_PER_STEP === 0) { this.driver.step(); for (const p of this.panels) p.afterStep(this.game); }
    return true;
  }
  seek(step, k = 0) {
    this.restart();
    const target = Math.min(this.seq.steps * FX_TICKS_PER_STEP, step * FX_TICKS_PER_STEP + k);
    while (this.ticks < target) this.tick();
  }
}

export function startM6aLab(data, win = window) {
  const doc = win.document, $ = (id) => doc.getElementById(id);
  let s = m6aSettings(win.location.search), session = null, canvases = [], playing = false, last = 0, acc = 0, markers = [];
  const createCanvas = (w, h) => { const c = doc.createElement('canvas'); c.width = w; c.height = h; return c; };
  const fill = (id, entries) => { const el = $(id); el.textContent = ''; for (const [v, label] of entries) { const o = doc.createElement('option'); o.value = v; o.textContent = label; el.appendChild(o); } };
  fill('seq', Object.entries(M6A_SEQUENCES).map(([k, v]) => [k, v.label]));
  fill('view', Object.entries(M6A_VIEWS));
  fill('left', Object.entries(M6A_LOOKS).map(([k, v]) => [k, v.label]));
  fill('right', Object.entries(M6A_LOOKS).map(([k, v]) => [k, v.label]));
  const controls = { seq: 'seq', view: 'view', left: 'left', right: 'right', int: 'int', motion: 'motion', flash: 'flash', size: 'size', dpr: 'dpr', speed: 'speed', loop: 'loop', low: 'low' };
  const dpr = () => (s.dpr ? Math.min(2, win.devicePixelRatio || 1) : 1);

  function toForm() {
    for (const [k, id] of Object.entries(controls)) { const el = $(id); if (el.type === 'checkbox') el.checked = !!s[k]; else el.value = String(s[k]); }
    $('right').disabled = s.view !== 'pair';
    $('left').disabled = s.view === 'abc' || s.view === 'all';
  }
  function fromForm() {
    const next = { ...s };
    for (const [k, id] of Object.entries(controls)) { const el = $(id); next[k] = el.type === 'checkbox' ? (el.checked ? 1 : 0) : typeof M6A_DEFAULTS[k] === 'number' ? Number(el.value) : el.value; }
    return next;
  }
  function address() {
    const p = new URLSearchParams();
    const cur = { ...s, t: session ? session.step : s.t, k: session ? session.ticks % FX_TICKS_PER_STEP : 0, play: playing ? 1 : 0 };
    for (const k of Object.keys(M6A_DEFAULTS)) if (cur[k] !== M6A_DEFAULTS[k]) p.set(k, String(cur[k]));
    return win.location.pathname + (p.toString() ? '?' + p : '');
  }

  function build() {
    const stage = $('stage');
    stage.textContent = '';
    session = new M6aSession(data, s, createCanvas);
    session.seek(s.t, s.k);
    const n = session.panels.length, w = s.size, h = (w * 3) / 4;
    stage.className = 'n' + n;
    canvases = session.panels.map((p) => {
      const c = createCanvas(Math.round(w * dpr()), Math.round(h * dpr()));
      c.className = 'shot';
      c.dataset.look = p.look;
      c.style.maxWidth = w + 'px';
      const fig = doc.createElement('figure'), cap = doc.createElement('figcaption');
      cap.textContent = M6A_LOOKS[p.look].label + ' — ' + (p.spec.tag || M6A_LOOKS[p.look].note);
      fig.append(c, cap);
      stage.appendChild(fig);
      return c;
    });
    markers = m6aMarkers(data, s.seq);
    const bar = $('marks');
    bar.textContent = '';
    for (const m of markers) {
      const b = doc.createElement('button');
      b.type = 'button';
      b.textContent = `${m.label} @${m.step}`;
      b.title = `Jump to 12 steps before ${m.label} (window step ${m.step})`;
      b.addEventListener('click', () => { seekTo(Math.max(0, m.step - 12)); });
      bar.appendChild(b);
    }
    $('time').max = String(session.seq.steps);
    $('source').textContent = 'Source: ' + session.seq.source;
    draw(0);
  }

  function draw(sub) {
    session.panels.forEach((p, i) => {
      const ctx = canvases[i].getContext('2d'), t0 = win.performance.now();
      p.render(ctx, session.game, sub);
      const dt = win.performance.now() - t0;
      p.times.push(dt);
      if (p.times.length > 240) p.times.shift();
    });
    show();
  }

  function stat(times) {
    if (!times.length) return '';
    const a = times.slice().sort((x, y) => x - y), med = a[a.length >> 1], worst = a[a.length - 1];
    return `${med.toFixed(1)}/${worst.toFixed(1)} ms`;
  }
  function show() {
    const g = session.game, lv = g.level ? g.level.lvNumber : '-';
    const ev = session.game.events && session.game.events.length ? session.game.events.join(' ') : '—';
    $('info').textContent = `step ${session.step} of ${session.seq.steps} (tick ${session.ticks % FX_TICKS_PER_STEP}) · level ${lv} · phase ${g.phase} · sounds this step: ${ev}`;
    $('perf').textContent = session.panels.map((p) => `${M6A_LOOKS[p.look].label.split(' ')[0]}: ${stat(p.times)}${p.stats ? ` · ${p.stats.particles} sparks, ${p.stats.pulses} pulses, ${p.stats.fronts} fronts (peak ${p.stats.peakParticles})` : ''}`).join('  |  ');
    $('time').value = String(session.step);
    $('link').value = (win.location.protocol === 'file:' || win.location.origin === 'null' ? '' : win.location.origin) + address();
  }

  function seekTo(step, k = 0) { session.seek(step, k); acc = 0; draw(0); win.history.replaceState(null, '', address()); }

  function frame(now) {
    if (playing) {
      const dt = Math.min(100, now - (last || now));
      acc += dt * s.speed;
      let n = 0;
      while (acc >= FX_TICK_MS && n < 6) { acc -= FX_TICK_MS; n++; if (!session.tick()) break; }
      if (acc > FX_TICK_MS) acc = FX_TICK_MS * 0.99;   // never build a backlog
      if (session.done) {
        if (s.loop) { session.seek(0); acc = 0; } else setPlaying(false);
      }
      draw(Math.min(0.999, acc / FX_TICK_MS));
    }
    last = now;
    win.requestAnimationFrame(frame);
  }
  function setPlaying(on) {
    playing = on;
    $('play').textContent = playing ? 'Pause' : 'Play';
    last = 0;
    win.history.replaceState(null, '', address());
  }

  function changed() {
    const next = fromForm();
    s = { ...next, t: session.step, k: session.ticks % FX_TICKS_PER_STEP };
    if (next.seq !== session.s.seq) { s.t = 0; s.k = 0; }
    s = m6aSettings('?' + new URLSearchParams(Object.entries(s).map(([k, v]) => [k, String(v)])).toString());
    toForm();
    build();
    win.history.replaceState(null, '', address());
  }

  for (const id of Object.values(controls)) $(id).addEventListener('change', changed);
  $('int').addEventListener('input', () => { $('intv').textContent = $('int').value + ' %'; });
  $('play').addEventListener('click', () => setPlaying(!playing));
  $('step').addEventListener('click', () => { setPlaying(false); seekTo(Math.min(session.seq.steps, session.step + 1)); });
  $('back').addEventListener('click', () => { setPlaying(false); seekTo(Math.max(0, session.step - 1)); });
  $('tickb').addEventListener('click', () => { setPlaying(false); session.tick(); draw(0); win.history.replaceState(null, '', address()); });
  $('restart').addEventListener('click', () => seekTo(0));
  $('time').addEventListener('input', () => seekTo(Number($('time').value)));
  doc.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return;
    const keys = { ' ': () => setPlaying(!playing), ArrowRight: () => $('step').click(), ArrowLeft: () => $('back').click(), '.': () => $('tickb').click(), r: () => seekTo(0) };
    const looks = Object.keys(M6A_LOOKS);
    if (/^[1-7]$/.test(e.key)) { $('left').value = looks[Number(e.key) - 1]; changed(); e.preventDefault(); return; }
    if (keys[e.key]) { keys[e.key](); e.preventDefault(); }
  });

  toForm();
  $('intv').textContent = s.int + ' %';
  build();
  if (s.play) setPlaying(true);
  win.requestAnimationFrame(frame);

  // For tools/m6a-capture.mjs: deterministic stepping and canvas access.
  win.__m6a = {
    ready: true,
    get settings() { return { ...s }; },
    get session() { return session; },
    markers: (name) => m6aMarkers(data, name || s.seq),
    sequences: () => Object.fromEntries(Object.entries(M6A_SEQUENCES).map(([k, v]) => [k, { label: v.label, steps: v.steps, source: v.source }])),
    pause: () => setPlaying(false),
    seek: (step, k = 0) => { setPlaying(false); seekTo(step, k); return session.step; },
    ticks: (n) => { let i = 0; for (; i < n; i++) if (!session.tick()) break; draw(0); return i; },
    images: (type = 'image/png', q) => canvases.map((c) => c.toDataURL(type, q)),
    times: () => session.panels.map((p) => ({ look: p.look, times: p.times.slice(), stats: p.stats ? { ...p.stats } : null })),
    // Render time including rasterisation: a one-pixel read forces the canvas to finish drawing
    // (otherwise the browser may defer the work and only the command recording is timed).
    renderFlushed: () => session.panels.map((p, i) => {
      const ctx = canvases[i].getContext('2d'), t0 = win.performance.now();
      p.render(ctx, session.game, 0);
      ctx.getImageData(0, 0, 1, 1);
      return win.performance.now() - t0;
    }),
  };
}
