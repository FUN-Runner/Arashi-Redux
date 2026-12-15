// SPDX-License-Identifier: GPL-2.0-only
// Browser shell: page wiring, the screen sequence, the fixed-step loop, pause rules, mouse capture
// storage and sound. Game rules live in src/core, the screens around the game in src/shell, sound in
// src/audio (which only hears the sound calls each step makes; it never affects the game).
//
// The sequence follows the original (Flashmain.c main, PlayGame, DoCompleteGame): the options
// panel (the original's start-up dialog), then the title loop; any key or click goes to the level
// select; a game; game over with the score tables; back to the title loop.
import { Game, DEFAULT_OPTIONS } from '../core/game.mjs';
import { TitleSequence } from '../shell/title.mjs';
import { LevelSelect } from '../shell/levelselect.mjs';
import { GameOver } from '../shell/gameover.mjs';
import { Display } from '../render/display.mjs';
import { TitleBrand } from '../shell/brand.mjs';
import { visualDefaults, ORIGINAL_PRESET, VISUAL_KEYS } from '../shell/records.mjs';
import { InputState, packInput, MOUSE_MODES } from './input.mjs';
import { Storage, MemoryStore } from './storage.mjs';
import { AudioEngine } from '../audio/engine.mjs';
import { SOUND_IDS, UNREACHED } from '../audio/sounds.mjs';
import { originalSounds } from '../audio/originals.mjs';
import { renderSound } from '../audio/synth.mjs';

const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space', 'KeyE'];
const TICK_MS = 1000 / 60.15;                    // one Macintosh tick
const MAX_STEPS_PER_FRAME = 8;                   // a longer stall is dropped, not replayed
const VOLUME_KEYS = { '-': -1, '_': -1, '=': 1, '+': 1 };   // GameEvent.c: SKVolume(volume -/+ 1), 0 to 8

// soundPack: the original sound effects (arashi-sounds.json), or null to have only the authored ones.
export function startApp(data, win = window, soundPack = null) {
  const doc = win.document, $ = (id) => doc.getElementById(id);
  const canvas = $('screen'), ctx = canvas.getContext('2d');
  const overlay = $('overlay'), heading = $('panel-heading'), text = $('panel-text'), primary = $('primary');
  const note = $('note'), modeSelect = $('mouse-mode'), sensSelect = $('sensitivity'), reverseKeys = $('reverse-keys');
  const gameModeSelect = $('game-mode'), fuseScores = $('fuse-scores'), saveButton = $('save-game'), endButton = $('end-game');
  const shellOptions = $('shell-options'), status = $('status');
  const masterVolume = $('master-volume'), sfxVolume = $('sfx-volume'), muted = $('muted'), loudSounds = $('loud-sounds');
  const lookSelect = $('look'), backgroundSelect = $('background'), glowRange = $('glow'), thicknessRange = $('thickness');
  const particlesRange = $('particles'), trailsRange = $('trails'), reduceFlashSelect = $('reduce-flashing'), titleSelect = $('title-treatment');
  const soundSet = $('sound-set'), audioMixing = $('audio-mixing'), soundCheck = $('sound-check'), soundPlay = $('sound-play'), audioState = $('audio-state');
  const params = new URLSearchParams(win.location.search);
  // Review starts (?level=N, ?seed=N) skip the title and level select and never touch the tables.
  const review = params.has('level') || params.has('seed') ? { level: Math.max(1, Math.trunc(Number(params.get('level')) || 1)), seed: params.has('seed') ? Number(params.get('seed')) : null } : null;

  let store;
  try { store = win.localStorage; store.getItem('arashi-redux.probe'); } catch { store = new MemoryStore(); }
  const storage = new Storage(store, data);
  const settings = storage.loadSettings();
  const records = storage.loadRecords();
  const input = new InputState();
  const originals = soundPack ? originalSounds(soundPack) : null;
  const soundsFor = (name) => (name === 'original' && originals ? originals : renderSound);
  let audio;
  try { audio = new AudioEngine({ settings, sounds: soundsFor(settings.soundSet) }); } catch { audio = new AudioEngine({ createContext: null, settings }); }
  const motionQuery = win.matchMedia ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const display = new Display({
    createCanvas: (w, h) => { const c = doc.createElement('canvas'); c.width = w; c.height = h; return c; },
    prefersReducedMotion: !!(motionQuery && motionQuery.matches),
  });
  let brand = new TitleBrand('classic');
  let audioClock = 0;                               // game time in seconds: the steps' ticks, never the wall clock
  const options = { ...DEFAULT_OPTIONS };
  const selectMemory = { thelevel: 0 };            // STLevelSelect.c keeps it in a static variable
  let highestLastLevel = 9;                         // GameLoop.c: kept while the program runs
  let screen = null, mode = 'panel', paused = false, dragging = false, captureFailed = false;
  let replay = null, acc = 0, last = null, pending = { start: false, quit: false, click: false, keys: [], scroll: 0 };
  const modeName = () => (settings.restart ? 'practice' : 'arcade');
  const freshSeed = () => (Math.floor(win.performance.now() * 1000 + Date.now()) % 2147483646) + 1;

  // ---- settings -------------------------------------------------------------------------------
  function settingsToForm() {
    modeSelect.value = settings.mouseMode;
    sensSelect.value = String(settings.sensitivity);
    reverseKeys.checked = settings.reverseKeys;
    gameModeSelect.value = String(settings.restart);
    fuseScores.checked = settings.showFuseScores;
    masterVolume.value = String(settings.masterVolume);
    sfxVolume.value = String(settings.sfxVolume);
    muted.checked = settings.muted;
    loudSounds.checked = settings.loudSounds;
    audioMixing.value = settings.audioMixing;
    lookSelect.value = settings.look;
    backgroundSelect.value = settings.background;
    glowRange.value = String(settings.glow);
    thicknessRange.value = String(settings.thickness);
    particlesRange.value = String(settings.particles);
    trailsRange.value = String(settings.trails);
    reduceFlashSelect.value = settings.reduceFlashing;
    titleSelect.value = settings.titleTreatment;
    soundSet.value = originals ? settings.soundSet : 'authored';
    soundSet.querySelector('option[value=original]').disabled = !originals;
  }
  function readOptions() {
    settings.mouseMode = modeSelect.value;
    settings.sensitivity = Number(sensSelect.value);
    settings.reverseKeys = reverseKeys.checked;
    if (!inGame()) {
      settings.restart = Number(gameModeSelect.value) ? 1 : 0;
      settings.showFuseScores = fuseScores.checked;
    }
    Object.assign(options, MOUSE_MODES[settings.mouseMode] || MOUSE_MODES['right-clockwise']);
    options.sensitivity = settings.sensitivity;
    options.showFuseScores = settings.showFuseScores;
    input.reverseKeys = settings.reverseKeys;
    settings.masterVolume = Math.max(0, Math.min(100, Math.round(Number(masterVolume.value)) || 0));
    settings.sfxVolume = Math.max(0, Math.min(100, Math.round(Number(sfxVolume.value)) || 0));
    settings.muted = muted.checked;
    settings.loudSounds = loudSounds.checked;
    settings.audioMixing = audioMixing.value === 'layered' ? 'layered' : 'classic';
    if (originals) settings.soundSet = soundSet.value === 'authored' ? 'authored' : 'original';
    audio.apply(settings);
    audio.useSounds(soundsFor(settings.soundSet));
    readDisplay();
    showAudioState();
    if (screen instanceof Game) {
      Object.assign(screen.options, { absMove: options.absMove, rotationType: options.rotationType, sensitivity: options.sensitivity });
      if (replay) replay.optionChanges.push({ step: replay.steps.length, options: { ...screen.options } });
    }
    storage.saveSettings(settings);
  }
  const inGame = () => screen instanceof Game || screen instanceof GameOver;

  // ---- display (M3C): look, background, effects, reduced flashing, title branding --------------------
  // A display setting the player changes is remembered as chosen (settings.explicit); the others keep
  // following the defaults.
  function readDisplay() {
    const lookBefore = settings.look, before = Object.fromEntries(VISUAL_KEYS.map((k) => [k, settings[k]]));
    const int = (el, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(el.value)) || lo));
    settings.look = lookSelect.value === 'redux' ? 'redux' : 'classic';
    settings.background = ['subtle', 'dynamic'].includes(backgroundSelect.value) ? backgroundSelect.value : 'black';
    settings.glow = int(glowRange, 0, 100);
    settings.thickness = int(thicknessRange, 50, 300);
    settings.particles = int(particlesRange, 0, 100);
    settings.trails = int(trailsRange, 0, 60);
    settings.reduceFlashing = ['on', 'off', 'strict'].includes(reduceFlashSelect.value) ? reduceFlashSelect.value : 'auto';
    settings.titleTreatment = ['rule', 'outline', 'segment'].includes(titleSelect.value) ? titleSelect.value : 'classic';
    for (const k of VISUAL_KEYS) if (settings[k] !== before[k] && !settings.explicit.includes(k)) settings.explicit.push(k);
    display.configure(settings);
    if (brand.kind !== settings.titleTreatment) brand = new TitleBrand(settings.titleTreatment);
    for (const el of [glowRange, thicknessRange, particlesRange, trailsRange]) el.disabled = settings.look !== 'redux';
    if (lookBefore !== settings.look) resize();
  }

  // Presets: the exact original presentation (chosen, so later default changes leave it alone), or
  // back to the current defaults for every display setting.
  function applyPreset(values, chosen) {
    Object.assign(settings, values);
    settings.explicit = chosen;
    settingsToForm();
    readOptions();
    draw();
  }

  // ---- sound ----------------------------------------------------------------------------------
  function showAudioState() {
    const s = audio.state;
    audioState.textContent = s === 'unavailable' ? 'No sound in this browser (Web Audio missing).'
      : s === 'failed' ? 'Sound could not be started in this browser.'
        : s === 'locked' ? 'Sound starts with the first click or key.'
          : settings.muted ? 'Sound muted.' : `Sound on (${settings.masterVolume}%).`;
  }
  function unlockAudio() { audio.unlock(); showAudioState(); }
  // Original -/+ keys: the volume in eight steps (SKVolume 0..8), here the master volume.
  const VOLUME_STEPS = [0, 13, 25, 38, 50, 63, 75, 88, 100];
  function volumeKey(dir) {
    const v = settings.masterVolume;
    const next = dir < 0 ? [...VOLUME_STEPS].reverse().find((x) => x < v) ?? 0 : VOLUME_STEPS.find((x) => x > v) ?? 100;
    masterVolume.value = String(next);
    readOptions();
  }

  // ---- drawing --------------------------------------------------------------------------------
  function resize() {
    // Redux draws more per line, so it caps the backing store: at most 2x the CSS size and about
    // 8 million pixels. Classic keeps the full device resolution, as before.
    const redux = settings.look === 'redux', r = canvas.getBoundingClientRect();
    let dpr = win.devicePixelRatio || 1;
    if (redux) dpr = Math.min(dpr, 2, Math.sqrt(8.3e6 / Math.max(1, r.width * r.height)));
    const w = Math.max(320, Math.round(r.width * dpr)), h = Math.max(240, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    draw();
  }
  function draw(advanced = false) {
    if (screen) display.draw(ctx, screen, { overlay: screen instanceof TitleSequence ? brand.lines : null, advanced });
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  }

  function showPanel(title, body, button) {
    heading.textContent = title;
    text.textContent = body;
    primary.textContent = button;
    const gamePause = paused && screen instanceof Game;
    saveButton.hidden = !gamePause;
    saveButton.disabled = !(gamePause && screen.phase === 'play' && !review);   // GamePause.c: only during play
    endButton.hidden = !gamePause;
    shellOptions.disabled = inGame();
    status.textContent = '';
    overlay.hidden = false;
    primary.focus();
  }

  function describe() {
    const prefix = review ? `Review start (level ${review.level}${review.seed !== null ? ', seed ' + review.seed : ''}): not recorded. ` : '';
    const m = settings.restart ? 'Practice' : 'Arcade';
    if (screen instanceof Game) {
      note.textContent = prefix + `${m} · level ${screen.level.lvNumber}` + (screen.level.doomsday === 1 ? ' · doomsday level' : '');
    } else if (screen instanceof LevelSelect) note.textContent = `${m} · choose a starting level: move the mouse, wheel or arrow keys; click or any key starts; Q or Return goes back`;
    else if (screen instanceof TitleSequence) note.textContent = `${m} · click or press a key to choose a starting level`;
    else if (screen instanceof GameOver) note.textContent = `${m} · game over`;
    else note.textContent = prefix;
  }

  function capture() {
    if (captureFailed || !canvas.requestPointerLock) return;
    try {
      const p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { captureFailed = true; });
    } catch { captureFailed = true; }
  }

  // ---- screens --------------------------------------------------------------------------------
  function toTitle(afterGameTable) {
    screen = new TitleSequence(data, { rngSeed: freshSeed(), restart: settings.restart, scoreTable: records.scores[modeName()] });
    if (afterGameTable) screen.afterGame(afterGameTable);
    describe();
  }
  function toSelect() {
    screen = new LevelSelect(data, { restart: settings.restart, highestLastLevel, saved: records.saved[modeName()], memory: selectMemory });
    describe();
  }
  function toGame(level, saved) {
    const seed = review && review.seed !== null ? review.seed : freshSeed();
    screen = new Game(data, { seed, startLevel: level, options: { ...options }, restart: settings.restart, scoreTable: records.scores[modeName()], savedGame: saved ? records.saved[modeName()] : null });
    replay = { seed, startLevel: level, saved: saved ? { ...records.saved[modeName()] } : null, restart: settings.restart, options: { ...screen.options }, optionChanges: [], steps: [] };
    describe();
  }
  function toGameOver(game) {
    if (game.highestLastLevel !== null) highestLastLevel = game.highestLastLevel;
    screen = new GameOver(data, { score: game.hero.score, restart: settings.restart, table: records.scores[modeName()], rngSeed: freshSeed() });
    describe();
  }
  function gameOverDone(go) {
    if (go.rank < 51) {
      records.scores[modeName()] = go.table;
      if (!storage.saveRecords(records)) status.textContent = 'Scores could not be stored in this browser.';
    }
    toTitle(go.table);
  }

  function begin() {
    unlockAudio();
    audio.resume();
    overlay.hidden = true;
    paused = false;
    input.clear();
    acc = 0; last = null;
    canvas.focus();
    capture();
    if (!screen) {
      mode = 'run';
      if (review) toGame(review.level, false); else toTitle();
    }
    describe();
  }

  function pause(reason) {
    if (paused || overlay.hidden === false) return;
    paused = true;
    input.clear();
    acc = 0; last = null;
    dragging = false;
    if (doc.pointerLockElement === canvas) doc.exitPointerLock();
    audio.suspend();                               // stop now; nothing is kept to play later
    showPanel('Paused', reason + ' Nothing happens while paused; select Resume to continue.', 'Resume');
    draw();
  }

  // One step of whichever screen is up. Inputs that only mean "a press happened" are consumed here.
  function stepScreen() {
    const stepped = screen, ticks = screen.stepTicks();
    const result = stepOne();
    if (stepped instanceof TitleSequence) brand.step(stepped.demo ? null : stepped);
    audio.handle(stepped.sounds, audioClock);       // after the step; the game never sees this
    audioClock += ticks / 60.15;
    return result;
  }
  function stepOne() {
    const presses = pending;
    pending = { start: false, quit: false, click: false, keys: [], scroll: 0 };
    if (screen instanceof Game) {
      const record = input.take(), level = screen.level.lvNumber;
      replay.steps.push(packInput(record));
      screen.step(record);
      if (screen.level.lvNumber !== level) describe();
      if (screen.phase === 'over') {
        if (doc.pointerLockElement === canvas) doc.exitPointerLock();
        if (review) {
          paused = false;
          showPanel('Review game over', `Score ${screen.hero.score}, level ${screen.level.lvNumber}. Review starts are not recorded.`, 'Play again');
          screen = null;
          return 'stop';
        }
        toGameOver(screen);
      }
      return null;
    }
    const raw = input.take();
    if (screen instanceof TitleSequence) {
      const r = screen.step({ start: presses.start || presses.click, quit: presses.quit });
      if (r === 'start') toSelect();
      else if (r === 'quit') { screen = null; mode = 'panel'; showPanel('Arashi Redux', 'Options: the original start-up dialog.', 'Start'); return 'stop'; }
      return null;
    }
    if (screen instanceof LevelSelect) {
      const scroll = presses.scroll + Math.sign(raw.wheel);
      const r = screen.step({ mx: raw.mx, scroll, choose: presses.click || presses.start, cancel: presses.quit });
      if (r === 'cancel') toTitle();
      else if (r && r.level) toGame(r.level, r.saved);
      return null;
    }
    if (screen instanceof GameOver) {
      const key = presses.keys.find((k) => k.length === 1);
      const r = screen.step({
        any: presses.click || presses.start || presses.keys.length > 0, mx: raw.mx + raw.wheel * 20 / 8, click: presses.click,
        key, enter: presses.keys.includes('Enter'), backspace: presses.keys.includes('Backspace'),
      });
      if (r === 'done') gameOverDone(screen);
    }
    return null;
  }

  function frame(now) {
    if (screen && !paused && overlay.hidden) {
      if (last === null) last = now;
      acc += now - last;
      last = now;
      let steps = 0;
      while (screen && acc >= screen.stepTicks() * TICK_MS && steps < MAX_STEPS_PER_FRAME) {
        acc -= screen.stepTicks() * TICK_MS;
        steps++;
        if (stepScreen() === 'stop') break;
      }
      if (steps >= MAX_STEPS_PER_FRAME) acc = 0;
      if (steps) draw(true);
    }
    win.requestAnimationFrame(frame);
  }

  // ---- controls -------------------------------------------------------------------------------
  primary.addEventListener('click', () => {
    if (paused) { paused = false; overlay.hidden = true; input.clear(); acc = 0; last = null; unlockAudio(); audio.resume(); canvas.focus(); capture(); describe(); return; }
    screen = null;
    begin();
  });
  saveButton.addEventListener('click', () => {
    if (!(screen instanceof Game) || screen.phase !== 'play' || review) return;
    records.saved[modeName()] = screen.saveRecord();
    status.textContent = storage.saveRecords(records) ? `Game saved (${settings.restart ? 'Practice' : 'Arcade'}): level ${screen.level.lvNumber}, score ${screen.hero.score}.` : 'The game could not be saved in this browser.';
  });
  endButton.addEventListener('click', () => {
    if (!(screen instanceof Game)) return;
    screen.quit();                                // GameLoop.c: Q, Escape or Return ends the game
    paused = false;
    overlay.hidden = true;
    input.clear();
    acc = 0; last = null;
    stepScreen();
    draw();
  });
  for (const control of [modeSelect, sensSelect, reverseKeys, gameModeSelect, fuseScores, muted, loudSounds, audioMixing, soundSet, lookSelect, backgroundSelect, reduceFlashSelect, titleSelect]) control.addEventListener('change', readOptions);
  for (const control of [masterVolume, sfxVolume]) control.addEventListener('input', readOptions);
  for (const control of [glowRange, thicknessRange, particlesRange, trailsRange]) control.addEventListener('input', () => { readOptions(); draw(); });
  if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener('change', (e) => { display.prefersReducedMotion = e.matches; draw(); });
  for (const id of SOUND_IDS) {
    if (UNREACHED.includes(id)) continue;
    const o = doc.createElement('option');
    o.value = o.textContent = id;
    soundCheck.appendChild(o);
  }
  $('preset-original').addEventListener('click', () => applyPreset(ORIGINAL_PRESET, [...new Set([...settings.explicit, ...Object.keys(ORIGINAL_PRESET)])]));
  $('preset-default').addEventListener('click', () => applyPreset(visualDefaults(), []));
  soundPlay.addEventListener('click', () => { audio.preview(soundCheck.value); showAudioState(); });

  canvas.addEventListener('mousedown', (e) => {
    if (paused || !screen) return;
    e.preventDefault();
    unlockAudio();
    canvas.focus();
    if (e.button === 1) { pause('Middle button pressed.'); return; }
    if (e.button === 0 && doc.pointerLockElement !== canvas) { dragging = true; capture(); }
    if (screen instanceof Game) input.mouseDown(e.button);
  });
  win.addEventListener('mouseup', (e) => {
    if (e.button === 0) dragging = false;
    if (screen instanceof Game) input.mouseUp(e.button);
    else if (screen && !paused && overlay.hidden && e.button === 0) pending.click = true;   // mouseUp starts, chooses, picks
  });
  doc.addEventListener('mousemove', (e) => {
    if (paused || !screen) return;
    if (doc.pointerLockElement === canvas || dragging) input.mouseMove(e.movementX, e.movementY);
  });
  canvas.addEventListener('wheel', (e) => {
    if (paused || !screen) return;
    e.preventDefault();
    input.wheelNotches(e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('auxclick', (e) => e.preventDefault());

  win.addEventListener('keydown', (e) => {
    if (Object.hasOwn(VOLUME_KEYS, e.key) && !(e.target && /^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'checkbox')) {
      e.preventDefault();
      volumeKey(VOLUME_KEYS[e.key]);
      return;
    }
    if (screen && !paused && overlay.hidden) unlockAudio();
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (screen && !paused && overlay.hidden) { e.preventDefault(); pause(e.code === 'KeyP' ? 'P pressed.' : 'Escape pressed.'); }
      return;
    }
    if (!screen || paused || !overlay.hidden) return;
    if (screen instanceof Game) {
      if (GAME_KEYS.includes(e.code)) e.preventDefault();
      if (!e.repeat) input.keyDown(e.code);
      return;
    }
    e.preventDefault();
    if (screen instanceof GameOver) { pending.keys.push(e.key); return; }
    if (e.code === 'KeyQ' || e.code === 'Enter' || e.code === 'NumpadEnter') { pending.quit = true; return; }
    if (screen instanceof LevelSelect && ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) {   // one level per press (browser addition)
      pending.scroll += (e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : -1) * (settings.reverseKeys ? -1 : 1);
      return;
    }
    if (!e.repeat) pending.start = true;           // any other key
  });
  win.addEventListener('keyup', (e) => input.keyUp(e.code));
  win.addEventListener('blur', () => { if (screen) pause('The window lost focus.'); });
  doc.addEventListener('visibilitychange', () => { if (doc.hidden && screen) pause('The tab was hidden.'); });
  doc.addEventListener('pointerlockchange', () => {
    if (doc.pointerLockElement !== canvas && screen && !paused && overlay.hidden && !captureFailed && !dragging) pause('Mouse capture was released.');
  });
  doc.addEventListener('pointerlockerror', () => { captureFailed = true; });
  win.addEventListener('resize', resize);

  // Handle for browser checks and for saving a replay from the console.
  win.__arashi = {
    get screen() { return screen; },
    get game() { return screen instanceof Game ? screen : null; },
    get mode() { return !screen ? 'panel' : paused ? 'paused' : screen instanceof Game ? (screen.phase === 'over' ? 'over' : 'running') : screen.constructor.name; },
    get replay() { return replay; },
    get captureFailed() { return captureFailed; },
    get highestLastLevel() { return highestLastLevel; },
    get audioClock() { return audioClock; },
    get brand() { return brand; },
    records, settings, review, input, pause, audio, display, storageProblems: storage.problems,
  };

  settingsToForm();
  readOptions();
  showAudioState();
  resize();
  showPanel('Arashi Redux', review
    ? `Review start: level ${review.level}${review.seed !== null ? ', seed ' + review.seed : ''}. Goes straight into the game; scores and progress are not recorded.`
    : 'The original options dialog: choose controls and Arcade or Practice, then Start for the title loop. Click or press a key there to choose a starting level.', 'Start');
  describe();
  win.requestAnimationFrame(frame);
}
