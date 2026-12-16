import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { InputState, StepClock, packInput, unpackInput, MOUSE_MODES } from '../src/app/input.mjs';
import { STEP_MS } from '../src/core/game.mjs';
import { render } from '../src/render/canvas.mjs';
import { viewport } from '../src/render/scene.mjs';
import { numberLines, textLines, digitLines, DIGITS_7, CHARACTERS_14 } from '../src/render/segments.mjs';
import { build } from '../tools/build.mjs';
import { playing, input, placeFlipper } from './helpers.mjs';

test('input: whole pixels go to the step, fractions are kept, presses are delivered once', () => {
  const s = new InputState();
  s.mouseMove(2.6, -0.4); s.mouseMove(1.0, -0.4);
  s.keyDown('KeyD'); s.keyDown('Space'); s.mouseDown(0); s.mouseDown(2); s.wheelNotches(1.5);
  const a = s.take();
  assert.deepEqual(a, { mx: 3, my: 0, wheel: 12, left: false, right: true, fire: true, button: true, buttonDown: true, zap: true });
  const b = s.take();
  assert.deepEqual(b, { mx: 0, my: 0, wheel: 0, left: false, right: true, fire: true, button: true, buttonDown: false, zap: false });
  s.mouseMove(0.5, -0.3);
  assert.deepEqual([s.take().mx, s.take().my], [1, 0], 'the 0.6 + 0.5 left over becomes a pixel');
  s.keyUp('KeyD'); s.mouseUp(0);
  assert.deepEqual([s.take().right, s.take().button], [false, false]);
});

test('input: the zap key fires once per press, and clear() drops everything held or pending', () => {
  const s = new InputState();
  s.keyDown('KeyE');
  assert.equal(s.take().zap, true);
  s.keyDown('KeyE');                                       // auto-repeat while held
  assert.equal(s.take().zap, false);
  s.keyUp('KeyE'); s.keyDown('KeyE');
  assert.equal(s.take().zap, true);
  s.keyDown('ArrowLeft'); s.keyDown('Space'); s.mouseDown(0); s.mouseDown(2); s.mouseMove(40, 9); s.wheelNotches(2);
  s.clear();
  assert.deepEqual(s.take(), input(), 'nothing survives a pause');
});

test('input: the five mouse settings of the original, and reversed keys and wheel', () => {
  assert.deepEqual(MOUSE_MODES['right-clockwise'], { absMove: true, rotationType: 0 });
  assert.deepEqual(Object.values(MOUSE_MODES).filter((m) => m.absMove).map((m) => m.rotationType), [0, 1, 2, 3]);
  assert.equal(MOUSE_MODES.directional.absMove, false);
  const s = new InputState();
  s.keyDown('ArrowRight'); s.wheelNotches(1); s.mouseMove(10, 0);
  assert.deepEqual([s.take().right, s.take().left], [true, false]);
  s.reverseKeys = true;
  s.wheelNotches(1); s.mouseMove(10, 0);
  const r = s.take();
  assert.deepEqual([r.right, r.left, r.wheel, r.mx], [false, true, 8, 10], 'keys swap; the wheel has its own option since M4A');
  s.reverseWheel = true;
  s.wheelNotches(1);
  assert.equal(s.take().wheel, -8, 'wheel reversed');
  s.keyUp('ArrowRight'); s.keyDown('KeyA');
  assert.deepEqual([s.take().right, s.take().left], [true, false]);
});

test('clock: steps at the original rate, never simulates paused time, drops a backlog', () => {
  const c = new StepClock(STEP_MS);
  assert.equal(c.advance(1000), 0, 'the first call only sets the reference');
  assert.equal(c.advance(1000 + 16), 0);
  assert.equal(c.advance(1000 + 50), 1);
  let steps = 0;
  for (let t = 1050; t <= 11000; t += 16) steps += c.advance(t);
  assert.ok(Math.abs(steps - 9950 / STEP_MS) <= 1, steps + ' steps in 9.95 s');
  c.reset();                                               // pause
  assert.equal(c.advance(500000), 0, 'time away is not simulated on return');
  assert.equal(c.advance(500000 + 2000), 4, 'a two-second stall runs 4 steps, not 40');
  assert.equal(c.advance(500000 + 2000 + 50), 1, 'and the rest is discarded');
});

test('replay records round-trip', () => {
  const rec = { mx: -12, my: 3, wheel: 8, left: true, right: false, fire: true, button: false, buttonDown: true, zap: true };
  assert.deepEqual(unpackInput(packInput(rec)), rec);
});

test('segment characters use the original metrics', () => {
  assert.equal(DIGITS_7.length, 10);
  assert.equal(digitLines(8, 100, 50, 15).length / 4, 7);
  assert.equal(digitLines(1, 100, 50, 15).length / 4, 2);
  const eight = digitLines(8, 100, 50, 15), xs = eight.filter((_, i) => i % 2 === 0), ys = eight.filter((_, i) => i % 2 === 1);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [100, 117, 16, 50], 'scale + 2 wide, 2 * scale + 4 tall');
  const n = numberLines(8230, 186, 34, 15), nx = n.filter((_, i) => i % 2 === 0);
  assert.equal(Math.min(...nx), 186 - 3 * 22, 'digits step left by scale + 7');
  assert.equal(numberLines(0, 10, 10, 5).length / 4, 6);
  assert.ok(textLines('SUPERZAPPER RECHARGE', 200, 478, 3).length > 100);
  assert.equal(textLines('a', 0, 20, 3).length, textLines('A', 0, 20, 3).length, 'upper case only');
  assert.ok(Object.keys(CHARACTERS_14).length >= 50);
});

// A stand-in 2D context that records what the renderer asks for.
function fakeContext(width, height) {
  const calls = [];
  const ctx = new Proxy({ canvas: { width, height }, calls }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return (...args) => { calls.push([prop, ...args]); };
    },
    set(target, prop, value) { target[prop] = value; calls.push(['set ' + String(prop), value]); return true; },
  });
  return ctx;
}

test('renderer: black background, field in the level colour, ship in yellow, hard lines only', () => {
  const g = playing();
  placeFlipper(g, { vertex: 5, depth: 50 });
  g.step(input({ button: true }));
  g.step(input({ button: true }));
  const ctx = fakeContext(1280, 960);
  render(ctx, g);
  const styles = ctx.calls.filter((c) => c[0] === 'set strokeStyle').map((c) => c[1]);
  assert.ok(styles.includes('rgb(0,0,255)'), 'blue field');
  assert.ok(styles.includes('rgb(255,255,0)'), 'yellow ship');
  assert.ok(styles.includes('rgb(255,0,0)'), 'red Flipper');
  assert.ok(styles.includes('rgb(0,255,0)'), 'green score and spare ships');
  assert.deepEqual(ctx.calls.find((c) => c[0] === 'fillRect'), ['fillRect', 0, 0, 1280, 960]);
  assert.equal(ctx.calls.find((c) => c[0] === 'set fillStyle')[1], '#000');
  const names = new Set(ctx.calls.map((c) => c[0]));
  for (const banned of ['set shadowBlur', 'set shadowColor', 'set globalAlpha', 'set globalCompositeOperation', 'set filter']) assert.ok(!names.has(banned), banned + ' is not used');
  assert.deepEqual(viewport(1280, 960, g.grid.frame), { scale: 2, ox: 0, oy: 0, w: 640, h: 480 });
  assert.deepEqual(viewport(1000, 480, g.grid.frame), { scale: 1, ox: 180, oy: 0, w: 640, h: 480 }, 'centred, never stretched');
});

test('standalone build: dist/index.html is exactly what the sources produce', () => {
  const html = build();
  assert.equal(readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8'), html, 'run node tools/build.mjs');
  assert.ok(!/<script[^>]+src=|<link[^>]+href=(?!"data:)|@import|import\s*\(/.test(html), 'no external scripts, styles or imports (the empty icon is a data: URL, M5)');
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  assert.ok(!/^\s*(import|export)\b/m.test(script), 'modules are flattened');
  for (const part of ['src/core/script.mjs', 'src/core/rng.mjs', 'src/core/grid.mjs', 'src/core/level.mjs', 'src/core/game.mjs', 'src/render/segments.mjs', 'src/render/canvas.mjs', 'src/app/input.mjs', 'src/app/main.mjs']) {
    assert.ok(script.includes(`// ---- ${part} ----`), part + ' is in the bundle');
  }
  assert.ok(html.includes('Copyright (c) 1992-1993, Juri Munkki'), 'original MIT notice');
  assert.ok(html.includes('GNU GENERAL PUBLIC LICENSE') && html.includes('Version 2, June 1991'), 'GPL text');
  assert.ok(html.includes('Stéphan Kochen') && html.includes('cb8c908591e8c73cd23508d177c9803325b7d12b'), 'ArashiJS credit');
  assert.ok(html.includes('9478ac6a1786c46b23c122a8f414b0e552576f41'), 'pinned original revision');
});
