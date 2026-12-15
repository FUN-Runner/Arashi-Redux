// M4A reliability pass (PMO review of f3eb016, PR #17): one group per correction.
import test from 'node:test';
import assert from 'node:assert/strict';
import { presetBindings, assignKey, validKeys, actionForKey } from '../src/app/bindings.mjs';
import { keyRoute, selectScroll, padRoute } from '../src/app/routing.mjs';
import { InputState } from '../src/app/input.mjs';
import { GamepadInput } from '../src/app/gamepad.mjs';
import { defaultProgress, checkpointArcade, recordGame, resetProgress, arcadeLimit } from '../src/shell/progress.mjs';
import { Storage, MemoryStore, PROGRESS_KEY, RECORDS_KEY } from '../src/app/storage.mjs';
import { Game } from '../src/core/game.mjs';
import { data, playing, clearRoster, input, runUntil } from './helpers.mjs';

const modern = presetBindings('modern').keys;
const key = (code, k = {}) => ({ code, key: k.key ?? code, ctrl: !!k.ctrl, alt: !!k.alt, meta: !!k.meta, repeat: !!k.repeat, inField: !!k.inField });
const ctx = (screen, extra = {}) => ({ capturing: false, resumePending: false, screen, active: screen !== 'none', bound: null, reverseKeys: false, ...extra });

// ---- 1. browser shortcuts come first ------------------------------------------------------------------
test('1: Ctrl, Alt and Cmd combinations go to the browser before the game, volume, pause, menus and key capture', () => {
  for (const mod of [{ ctrl: true }, { alt: true }, { meta: true }]) {
    for (const code of ['KeyD', 'KeyA', 'KeyP', 'KeyE', 'Space', 'ArrowRight', 'KeyT', 'KeyR', 'Escape']) {
      const bound = actionForKey(modern, code);
      for (const screen of ['game', 'title', 'select', 'gameover', 'none']) {
        const r = keyRoute(key(code, mod), ctx(screen, { bound }));
        assert.deepEqual(r, { route: 'browser', prevent: false }, `${JSON.stringify(mod)} ${code} on ${screen} (bound ${bound})`);
      }
      assert.equal(keyRoute(key(code, mod), ctx('none', { capturing: true, bound })).route, 'browser', 'not captured as a binding');
      assert.equal(keyRoute(key(code, mod), ctx('game', { active: false, resumePending: true, bound })).route, 'browser', 'not taken by the auto-resume countdown');
    }
    assert.equal(keyRoute(key('Minus', { ...mod, key: '-' }), ctx('game')).route, 'browser', 'Ctrl/Cmd - is zoom, not volume');
    assert.equal(keyRoute(key('Equal', { ...mod, key: '=' }), ctx('game')).route, 'browser');
  }
  // Without a modifier the same keys still do their jobs.
  assert.deepEqual(keyRoute(key('KeyD'), ctx('game', { bound: 'right' })), { route: 'game', prevent: true });
  assert.deepEqual(keyRoute(key('KeyT'), ctx('game')), { route: 'game', prevent: false }, 'unbound keys in the game are not blocked');
  assert.equal(keyRoute(key('KeyP'), ctx('game', { bound: 'pause' })).route, 'pause');
  assert.equal(keyRoute(key('Minus', { key: '-' }), ctx('game')).route, 'volume');
  assert.equal(keyRoute(key('Minus', { key: '-', inField: true }), ctx('none')).route, 'ignore', 'typing into a number field');
  assert.equal(keyRoute(key('KeyK'), ctx('none', { capturing: true })).route, 'capture');
  assert.equal(keyRoute(key('Escape'), ctx('game', { active: false, resumePending: true })).route, 'stay-paused');
  // Shift is not a browser-shortcut modifier: the original keyboard turns with it.
  assert.equal(keyRoute(key('ShiftLeft', { key: 'Shift' }), ctx('game', { bound: 'left' })).route, 'game');
  // On the name entry P types; Escape still pauses.
  assert.equal(keyRoute(key('KeyP', { key: 'p' }), ctx('gameover', { bound: 'pause' })).route, 'type');
  assert.equal(keyRoute(key('Escape'), ctx('gameover')).route, 'pause');
  assert.deepEqual(keyRoute(key('KeyP'), ctx('game', { active: false, bound: 'pause' })), { route: 'ignore', prevent: false }, 'nothing while paused');
});

test('1: Ctrl, Alt / Option, Cmd and Fn cannot be bound; Shift can', () => {
  for (const code of ['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'AltGraph', 'MetaLeft', 'MetaRight', 'Fn']) {
    assert.ok(assignKey(modern, 'fire', code).refused, code);
    assert.equal(validKeys({ ...modern, fire: [code] }), false, 'a stored binding to ' + code + ' is refused');
  }
  assert.equal(assignKey(modern, 'fire', 'ShiftRight').refused, undefined);
  assert.ok(validKeys(presetBindings('original').keys), 'the original preset (Shift) stays valid');
});

test('1: a Cmd press lets go of held keys (macOS sends no key-up while Cmd is down)', () => {
  const s = new InputState();
  s.keyDown('ArrowRight');
  assert.equal(s.take().right, true);
  s.releaseKeys();
  assert.equal(s.take().right, false);
});

// ---- 2. controller handoff and focus ----------------------------------------------------------------
const pad = (index, id, down = [], axes = [0, 0]) => ({ index, id, mapping: 'standard', connected: true, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })) });

test('2: another controller taking over is reported, and its held input is ignored until released', () => {
  const g = new GamepadInput();
  assert.equal(g.read([pad(0, 'A'), pad(1, 'B')]).event, 'connected');
  assert.equal(g.index, 0, 'the first standard pad is used');
  g.read([pad(0, 'A'), pad(1, 'B')]);
  // A is unplugged while B is holding fire, Start and the stick right.
  let r = g.read([null, pad(1, 'B', [0, 9], [0.9, 0])]);
  assert.equal(r.event, 'replaced');
  assert.deepEqual([g.index, g.id], [1, 'B']);
  assert.deepEqual([r.held.fire, r.held.pause, r.held.right, r.pressed.pause], [false, false, false, false], 'nothing B holds counts');
  r = g.read([null, pad(1, 'B', [0, 9], [0.9, 0])]);
  assert.deepEqual([r.event, r.held.fire, r.held.right], [null, false, false], 'still held: still ignored');
  r = g.read([null, pad(1, 'B')]);
  r = g.read([null, pad(1, 'B', [9], [0.9, 0])]);
  assert.deepEqual([r.held.right, r.pressed.pause], [true, true], 'pressed again after release: counts');
  // A comes back: B stays in use, no event.
  assert.equal(g.read([pad(0, 'A'), pad(1, 'B')]).event, null);
  assert.equal(g.index, 1);
  // A different controller at the same index (unplug one, plug another quickly) is a replacement too.
  const h = new GamepadInput();
  h.read([pad(0, 'A')]);
  r = h.read([pad(0, 'C', [0])]);
  assert.deepEqual([r.event, r.held.fire], ['replaced', false]);
  assert.equal(h.read([]).event, 'disconnected');
});

test('2: the gamepad does nothing while the page has no focus', () => {
  const p = { pause: true, accept: true, back: true, fire: true, left: true, right: true };
  for (const screen of ['none', 'title', 'select', 'game', 'gameover']) {
    assert.deepEqual(padRoute(p, { screen, paused: true, panel: true, focused: false }), [], screen + ' paused');
    assert.deepEqual(padRoute(p, { screen, paused: false, panel: false, focused: false }), [], screen);
  }
  assert.deepEqual(padRoute({ pause: true }, { screen: 'game', paused: true, panel: true, focused: true }), [{ action: 'resume-or-start' }]);
  // What is held while unfocused stays blocked after focus returns (the page calls clear() each frame).
  const g = new GamepadInput();
  g.read([pad(0, 'A')]); g.read([pad(0, 'A')]);
  g.read([pad(0, 'A', [9])]); g.clear();             // Start went down while the page had no focus
  let r = g.read([pad(0, 'A', [9])]);                 // focus is back, Start still held
  assert.equal(r.pressed.pause, false);
  g.read([pad(0, 'A')]);
  r = g.read([pad(0, 'A', [9])]);
  assert.equal(r.pressed.pause, true);
});

// ---- 3. gamepad menus by screen; level-select remaps ------------------------------------------------
test('3: gamepad presses by screen: Start finishes the name entry, pauses elsewhere, resumes a pause', () => {
  const on = (screen, p, extra = {}) => padRoute(p, { screen, paused: false, panel: false, focused: true, reverseKeys: false, ...extra });
  assert.deepEqual(on('gameover', { pause: true }), [{ action: 'key', key: 'Enter' }], 'Start = Return on the name entry, not pause');
  assert.deepEqual(on('gameover', { accept: true }), [{ action: 'click' }], 'A picks the letter');
  assert.deepEqual(on('gameover', { back: true }), [{ action: 'key', key: 'Backspace' }], 'B deletes');
  assert.deepEqual(on('gameover', { left: true }), [{ action: 'ring', dx: 20 }]);
  assert.deepEqual(on('gameover', { right: true }), [{ action: 'ring', dx: -20 }]);
  for (const s of ['title', 'select', 'game']) assert.deepEqual(on(s, { pause: true, accept: true }), [{ action: 'pause' }], 'Start pauses ' + s);
  assert.deepEqual(on('title', { accept: true }), [{ action: 'start' }]);
  assert.deepEqual(on('title', { back: true }), [{ action: 'quit' }]);
  assert.deepEqual(on('select', { right: true }), [{ action: 'scroll', dir: 1 }]);
  assert.deepEqual(on('select', { left: true }, { reverseKeys: true }), [{ action: 'scroll', dir: 1 }]);
  assert.deepEqual(on('select', { accept: true, back: true }), [{ action: 'start' }, { action: 'quit' }]);
  assert.deepEqual(on('game', { accept: true, fire: true, left: true }), [], 'in the game held controls are read directly');
  assert.deepEqual(on('none', { pause: true }, { panel: true }), [{ action: 'resume-or-start' }], 'Start on the options panel starts');
  assert.deepEqual(on('select', { accept: true }, { panel: true, paused: true }), [], 'A does nothing on the pause panel (focus stays with the page)');
  assert.deepEqual(on('game', { pause: true }, { panel: true, paused: false }), [], 'a panel that is not a pause is left alone');
});

test('3: the level select scrolls the way a key is bound; arrows only when unbound', () => {
  let keys = assignKey(modern, 'left', 'ArrowRight').keys;      // ArrowRight now turns counter-clockwise
  assert.equal(selectScroll(actionForKey(keys, 'ArrowRight'), 'ArrowRight'), -1, 'explicit binding wins over the arrow');
  assert.equal(selectScroll(actionForKey(keys, 'KeyD'), 'KeyD'), 1);
  assert.deepEqual(keyRoute(key('ArrowRight'), ctx('select', { bound: actionForKey(keys, 'ArrowRight') })), { route: 'scroll', dir: -1, prevent: true });
  keys = assignKey(modern, 'fire', 'ArrowLeft').keys;            // an arrow bound to something else
  assert.equal(selectScroll(actionForKey(keys, 'ArrowLeft'), 'ArrowLeft'), 0);
  assert.equal(keyRoute(key('ArrowLeft'), ctx('select', { bound: 'fire' })).route, 'start', 'it acts as any other key');
  const orig = presetBindings('original').keys;                  // arrows unbound: they still move
  assert.equal(selectScroll(actionForKey(orig, 'ArrowRight'), 'ArrowRight'), 1);
  assert.equal(selectScroll(actionForKey(orig, 'KeyZ'), 'KeyZ'), 1);
  assert.equal(selectScroll(actionForKey(orig, 'ShiftLeft'), 'ShiftLeft', true), 1, 'reversed');
});

// ---- 4. mouse fire buttons one by one; toggle autofire on every device --------------------------------
test('4: fire on two mouse buttons: letting go of one keeps firing while the other is held', () => {
  const s = new InputState();
  s.configure({ mouse: { 0: 'fire', 1: 'pause', 2: 'fire' } });
  s.mouseDown(0);
  let t = s.take();
  assert.deepEqual([t.button, t.buttonDown], [true, true]);
  s.mouseDown(2);
  assert.deepEqual([s.take().button, s.take().buttonDown], [true, false], 'the second button is not a second press of the one button');
  s.mouseUp(0);
  assert.equal(s.take().button, true, 'button 2 still held');
  s.mouseUp(2);
  assert.equal(s.take().button, false);
  s.mouseDown(0); s.mouseDown(2); s.take();
  s.clear();                                              // pause
  assert.equal(s.take().button, false, 'pause lets go of everything');
  s.mouseUp(0); s.mouseUp(2);                             // the releases arriving after the pause are harmless
  s.mouseDown(2);
  t = s.take();
  assert.deepEqual([t.button, t.buttonDown], [true, true], 'a new press after the pause fires again');
  s.mouseUp(1);                                           // a non-fire button changes nothing
  assert.equal(s.take().button, true);
});

test('4: toggle autofire behaves the same from a key, a mouse button and the gamepad', () => {
  const s = new InputState();
  s.configure({ autofire: 'toggle' });
  s.mouseDown(0);                                         // on, from the mouse
  let t = s.take();
  assert.deepEqual([t.fire, t.button, t.buttonDown], [true, false, false], 'the press switches; the original button stays up');
  s.mouseUp(0);
  assert.equal(s.take().fire, true, 'stays on after release');
  s.keyDown('Space'); s.keyUp('Space');                   // off, from the keyboard
  assert.equal(s.take().fire, false);
  s.padFirePress();                                       // on, from the pad
  assert.equal(s.take().fire, true);
  s.mouseDown(0);                                         // off from the mouse, even while held
  t = s.take();
  assert.deepEqual([t.fire, t.button], [false, false], 'holding the mouse button does not fire while toggled off');
  s.mouseUp(0);
  s.mouseDown(0); s.clear();
  assert.equal(s.take().fire, false, 'pause switches it off');
});

test('4: no faster fire: the same game with toggle autofire from the mouse as with a fire key held', () => {
  const run = (setup) => {
    const g = new Game(data, { seed: 7, startLevel: 1 }), s = new InputState();
    setup(s);
    let shots = 0;
    for (let i = 0; i < 500; i++) { g.step(s.take()); shots += g.events.filter((e) => e === 'PhazerIn').length; }
    return { snap: JSON.stringify(g.snapshot()), shots };
  };
  const held = run((s) => s.keyDown('Space'));
  const mouseToggle = run((s) => { s.configure({ autofire: 'toggle' }); s.mouseDown(0); s.mouseUp(0); });
  const twoButtons = run((s) => { s.configure({ mouse: { 0: 'fire', 1: 'none', 2: 'fire' } }); s.mouseDown(0); s.mouseDown(2); s.mouseUp(0); });
  const oneButton = run((s) => s.mouseDown(0));
  assert.ok(held.shots > 10);
  assert.equal(mouseToggle.snap, held.snap, 'toggle from the mouse = holding the fire key');
  assert.equal(twoButtons.snap, oneButton.snap, 'two fire buttons = one');
});

// ---- 5. Arcade progress written when a level is completed ------------------------------------------
test('5: checkpointArcade only raises the completed level and touches nothing else', () => {
  const p = defaultProgress();
  const a = checkpointArcade(p, 3);
  assert.deepEqual([a.arcadeHighest, p.arcadeHighest], [3, null], 'a new record; the old one is unchanged');
  assert.deepEqual(a.stats, p.stats, 'statistics wait for the end of the game');
  assert.equal(checkpointArcade(a, 2), a, 'lower: unchanged');
  assert.equal(checkpointArcade(a, 3), a, 'same: unchanged');
  for (const bad of [-1, 1.5, NaN, null, '4', 40000]) assert.equal(checkpointArcade(a, bad), a, String(bad));
  assert.equal(recordGame(checkpointArcade(p, 5), { restart: 0, startLevel: 1, lastLevel: 4, completed: 3, steps: 0 }).arcadeHighest, 5, 'a game ending lower never lowers it');
});

test('5: the level completion the shell sees is the one the original records at game end', () => {
  // Arcade from level 1: clear it, the next level begins; ending the game there records the same number.
  const g = playing({ seed: 3, startLevel: 1 });
  clearRoster(g);
  let seen = null, before = g.level.lvNumber;
  runUntil(g, (x) => { if (x.level.lvNumber > before && seen === null) seen = { completed: x.level.lvNumber - 1, phase: x.phase }; return seen !== null; }, () => input(), 600);
  assert.deepEqual(seen, { completed: 1, phase: 'intro' }, 'level 2 begins: level 1 completed');
  g.quit();
  assert.equal(g.highestLastLevel, seen.completed, 'GameLoop.c: lvNumber - 1 at the end, the same value');
  // A saved game resumed on level 3 completes level 3 when level 4 begins; the saved record is untouched.
  const saved = { lvnum: 3, doomsday: 0, score: 5000, lives: 2, freelives: 0, restart: 0, flags: 0, numZaps: 1 };
  const copy = JSON.stringify(saved);
  const r = new Game(data, { seed: 4, startLevel: 1, savedGame: saved });
  runUntil(r, (x) => x.phase === 'play', () => input(), 400);
  clearRoster(r);
  runUntil(r, (x) => x.level.lvNumber === 4, () => input(), 600);
  assert.equal(r.level.lvNumber - 1, 3);
  assert.equal(JSON.stringify(saved), copy, 'the saved game record is not changed by playing it');
});

test('5: progress written at a level survives a reload before game over; reset is isolated; stale copies never lower it', () => {
  const store = new MemoryStore();
  const records = '{"kept":true}';
  store.setItem(RECORDS_KEY, records);
  let tab = new Storage(store, data);
  let { progress, stored } = tab.updateProgress((p) => checkpointArcade(p, 4), tab.loadProgress());
  assert.ok(stored);
  // The page closes before game over; a new page reads it back.
  tab = new Storage(store, data);
  const reloaded = tab.loadProgress();
  assert.equal(reloaded.arcadeHighest, 4, 'level 4 kept');
  assert.deepEqual(reloaded.stats, defaultProgress().stats, 'no game counted yet: statistics only at the end of a game');
  assert.equal(arcadeLimit(reloaded, 9, 'saved'), 9, 'starts still at least to 9');
  // A second tab with an old copy (nothing completed) ends a game: the stored 4 stays.
  const old = new Storage(store, data);
  ({ progress } = old.updateProgress((p) => recordGame(p, { restart: 0, startLevel: 1, lastLevel: 1, completed: 0, steps: 10 }), defaultProgress()));
  assert.deepEqual([progress.arcadeHighest, progress.stats.games.arcade], [4, 1]);
  // Reset lowers it, and a later checkpoint in a tab that still remembers 4 does not bring 4 back.
  ({ progress } = tab.updateProgress(resetProgress, reloaded));
  assert.equal(JSON.parse(store.getItem(PROGRESS_KEY)).arcadeHighest, null);
  ({ progress } = tab.updateProgress((p) => checkpointArcade(p, 2), reloaded));
  assert.equal(JSON.parse(store.getItem(PROGRESS_KEY)).arcadeHighest, 2);
  assert.equal(JSON.parse(store.getItem(PROGRESS_KEY)).stats.games.arcade, 1, 'reset leaves the statistics');
  assert.equal(store.getItem(RECORDS_KEY), records, 'scores and saved games are another key, untouched');
  // A store that refuses writes: the change is kept in memory and the next one builds on it.
  const full = new Storage({ getItem: () => null, setItem: () => { throw Error('full'); }, removeItem() {} }, data);
  let r = full.updateProgress((p) => checkpointArcade(p, 6), defaultProgress());
  assert.deepEqual([r.stored, r.progress.arcadeHighest], [false, 6]);
  r = full.updateProgress((p) => checkpointArcade(p, 5), r.progress, r.stored);
  assert.equal(r.progress.arcadeHighest, 6, 'not lost after a failed write');
});
