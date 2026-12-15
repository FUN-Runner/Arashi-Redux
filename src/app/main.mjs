// SPDX-License-Identifier: GPL-2.0-only
// Browser shell: page wiring, fixed-step loop, pause rules, mouse capture. Game rules live in src/core.
import { Game, STEP_MS, DEFAULT_OPTIONS } from '../core/game.mjs';
import { render } from '../render/canvas.mjs';
import { InputState, StepClock, packInput, MOUSE_MODES } from './input.mjs';

const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space', 'KeyE'];

export function startApp(data, win = window) {
  const doc = win.document, $ = (id) => doc.getElementById(id);
  const canvas = $('screen'), ctx = canvas.getContext('2d');
  const overlay = $('overlay'), heading = $('panel-heading'), text = $('panel-text'), primary = $('primary');
  const note = $('note'), modeSelect = $('mouse-mode'), sensSelect = $('sensitivity'), reverseKeys = $('reverse-keys');
  const SETTINGS_KEY = 'arashi-redux.controls.v1';
  const params = new URLSearchParams(win.location.search);
  const input = new InputState(), clock = new StepClock(STEP_MS);
  const options = { ...DEFAULT_OPTIONS };
  let game = null, mode = 'title', dragging = false, captureFailed = false, replay = null;

  // Control choices are remembered in this browser; nothing else is stored.
  function loadSettings() {
    try {
      const saved = JSON.parse(win.localStorage.getItem(SETTINGS_KEY) || 'null');
      if (!saved) return;
      if (MOUSE_MODES[saved.mouseMode]) modeSelect.value = saved.mouseMode;
      if ([2, 3, 4, 7].includes(saved.sensitivity)) sensSelect.value = String(saved.sensitivity);
      reverseKeys.checked = saved.reverseKeys === true;
    } catch { /* storage unavailable or unreadable: keep the defaults */ }
  }
  function saveSettings() {
    try {
      win.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ mouseMode: modeSelect.value, sensitivity: Number(sensSelect.value), reverseKeys: reverseKeys.checked }));
    } catch { /* storage unavailable */ }
  }

  function readOptions() {
    Object.assign(options, MOUSE_MODES[modeSelect.value] || MOUSE_MODES['right-clockwise']);
    options.sensitivity = Number(sensSelect.value);
    input.reverseKeys = reverseKeys.checked;
    if (game) {
      Object.assign(game.options, options);
      replay.optionChanges.push({ step: replay.steps.length, options: { ...options } });
    }
  }

  function resize() {
    const dpr = win.devicePixelRatio || 1, r = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(r.width * dpr)), h = Math.max(240, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    draw();
  }

  function draw() {
    if (game) render(ctx, game);
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  }

  function showPanel(title, body, button) {
    heading.textContent = title;
    text.textContent = body;
    primary.textContent = button;
    overlay.hidden = false;
    primary.focus();
  }

  function describeLevel() {
    if (!game) { note.textContent = ''; return; }
    const o = game.level.omitted, missing = [];
    if (o.fuseballs) missing.push(o.fuseballs + ' Fuseballs');
    if (o.pulsars) missing.push(o.pulsars + ' Pulsars');
    if (o.fuseTankers) missing.push(o.fuseTankers + ' Fuseball Tankers');
    if (o.pulsarTankers) missing.push(o.pulsarTankers + ' Pulsar Tankers');
    note.textContent = `Level ${game.level.lvNumber}` + (missing.length
      ? ` — the original also sends ${missing.join(', ')} here; not in this build yet.`
      : ' — original enemy roster.');
  }

  function capture() {
    if (captureFailed || !canvas.requestPointerLock) return;
    try {
      const p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { captureFailed = true; });
    } catch { captureFailed = true; }
  }

  function newGame() {
    const seed = params.has('seed') ? Number(params.get('seed')) : (Date.now() % 2147483646) + 1;
    const startLevel = Math.max(1, Math.trunc(Number(params.get('level')) || 1));
    game = new Game(data, { seed, startLevel, options });
    replay = { seed, startLevel, options: { ...options }, optionChanges: [], steps: [] };
    run();
  }

  function run() {
    input.clear();
    clock.reset();
    dragging = false;
    mode = 'running';
    overlay.hidden = true;
    canvas.focus();
    capture();
    describeLevel();
  }

  function pause(reason) {
    if (mode !== 'running') return;
    mode = 'paused';
    input.clear();
    clock.reset();
    dragging = false;
    if (doc.pointerLockElement === canvas) doc.exitPointerLock();
    showPanel('Paused', reason + ' Nothing happens while paused; select Resume to continue.', 'Resume');
    draw();
  }

  function frame(now) {
    if (mode === 'running') {
      const steps = clock.advance(now);
      for (let i = 0; i < steps && game.phase !== 'over'; i++) {
        const record = input.take(), level = game.level.lvNumber;
        replay.steps.push(packInput(record));
        game.step(record);
        if (game.level.lvNumber !== level) describeLevel();
      }
      if (steps) draw();
      if (game.phase === 'over') {
        mode = 'over';
        if (doc.pointerLockElement === canvas) doc.exitPointerLock();
        showPanel('Game over', `Score ${game.hero.score}, reached level ${game.level.lvNumber}.`, 'Play again');
      }
    }
    win.requestAnimationFrame(frame);
  }

  primary.addEventListener('click', () => {
    if (mode === 'paused') run(); else newGame();
  });
  for (const control of [modeSelect, sensSelect, reverseKeys]) control.addEventListener('change', () => { readOptions(); saveSettings(); });

  canvas.addEventListener('mousedown', (e) => {
    if (mode !== 'running') return;
    e.preventDefault();
    canvas.focus();
    if (e.button === 1) { pause('Middle button pressed.'); return; }
    if (e.button === 0) {
      if (doc.pointerLockElement !== canvas) { dragging = true; capture(); }
    }
    input.mouseDown(e.button);
  });
  win.addEventListener('mouseup', (e) => {
    if (e.button === 0) dragging = false;
    input.mouseUp(e.button);
  });
  doc.addEventListener('mousemove', (e) => {
    if (mode !== 'running') return;
    if (doc.pointerLockElement === canvas || dragging) input.mouseMove(e.movementX, e.movementY);
  });
  canvas.addEventListener('wheel', (e) => {
    if (mode !== 'running') return;
    e.preventDefault();
    const notches = e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100;
    input.wheelNotches(notches);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('auxclick', (e) => e.preventDefault());

  win.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (mode === 'running') { e.preventDefault(); pause(e.code === 'KeyP' ? 'P pressed.' : 'Escape pressed.'); }
      return;
    }
    if (mode !== 'running') return;
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    if (!e.repeat) input.keyDown(e.code);
  });
  win.addEventListener('keyup', (e) => input.keyUp(e.code));
  win.addEventListener('blur', () => pause('The window lost focus.'));
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) pause('The tab was hidden.'); });
  doc.addEventListener('pointerlockchange', () => {
    if (doc.pointerLockElement !== canvas && mode === 'running' && !captureFailed && !dragging) pause('Mouse capture was released.');
  });
  doc.addEventListener('pointerlockerror', () => { captureFailed = true; });
  win.addEventListener('resize', resize);

  // Handle for browser checks and for saving a replay from the console.
  win.__arashi = {
    get game() { return game; },
    get mode() { return mode; },
    get replay() { return replay; },
    get captureFailed() { return captureFailed; },
    input, pause,
  };

  loadSettings();
  readOptions();
  resize();
  showPanel('Arashi Redux', 'Classic slice for review: original fields, ship, shots, Flippers, Tankers, Spikers and spikes at the original 20 steps per second. Levels 1 to 10 have their full original enemy roster.', 'Start');
  win.requestAnimationFrame(frame);
}
