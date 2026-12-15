import test from 'node:test';
import assert from 'node:assert/strict';
import { render as frozenRender } from './fixtures/classic-canvas-m3b.mjs';
import { render } from '../src/render/canvas.mjs';
import { Display } from '../src/render/display.mjs';
import { ReduxRenderer } from '../src/render/redux.mjs';
import { FlashLimiter, largestJump } from '../src/render/flash.mjs';
import { backgroundPainter } from '../src/render/backgrounds.mjs';
import { screenPalette } from '../src/render/scene.mjs';
import { TitleBrand, brandSegments, TITLE_TREATMENTS } from '../src/shell/brand.mjs';
import { TitleSequence } from '../src/shell/title.mjs';
import { Game } from '../src/core/game.mjs';
import { SCENES, stepScene } from '../src/lab/scenes.mjs';
import { labSettings, panelSettings, makePanel, advance } from '../src/lab/lab.mjs';
import { data } from './helpers.mjs';
import { recordingContext } from './render-helpers.mjs';

const lines = (log) => log.filter((c) => c[0] === 'moveTo' || c[0] === 'lineTo').map((c) => c.slice(1).join(','));
const fakeCanvas = (w, h) => { const ctx = recordingContext(w, h); return { width: w, height: h, getContext: () => ctx, ctx }; };

test('display: the default settings draw exactly the original Classic picture', () => {
  for (const name of ['level-8', 'title-lightning', 'game-over']) {
    const a = recordingContext(), b = recordingContext();
    new Display().draw(a, SCENES[name].make(data));
    frozenRender(b, SCENES[name].make(data));
    assert.deepEqual(a.log, b.log, name);
  }
  const d = new Display();
  d.configure({ look: 'classic', background: 'black', reduceFlashing: 'auto', titleTreatment: 'classic' });
  const a = recordingContext(), b = recordingContext();
  d.draw(a, SCENES['level-40'].make(data), { overlay: [] });
  frozenRender(b, SCENES['level-40'].make(data));
  assert.deepEqual(a.log, b.log, 'an empty overlay and auto flashing (no system preference) change nothing');
});

test('Redux draws the same lines from the same display lists, in the same order', () => {
  for (const name of ['level-1', 'level-17', 'level-40', 'title-logo']) {
    const a = recordingContext(), b = recordingContext(), screen = SCENES[name].make(data);
    render(a, screen);
    new ReduxRenderer().render(b, screen, { palette: screenPalette(screen), glow: 0, particles: 0, thickness: 100 });
    assert.deepEqual(lines(b.log), lines(a.log), name);
    const c = recordingContext();
    new ReduxRenderer().render(c, screen, { palette: screenPalette(screen), glow: 100, particles: 50, thickness: 200 });
    const glowLines = lines(c.log), plain = lines(a.log);
    assert.equal(glowLines.length, plain.length * 3, name + ': each line drawn as two halos and a core, nothing new');
  }
});

test('renderers never change a screen: state and snapshot are the same after any drawing', () => {
  const g = SCENES['level-40'].make(data), before = JSON.stringify(g.snapshot()), colors = JSON.stringify(g.colors);
  const d = new Display({ createCanvas: fakeCanvas });
  for (const look of ['classic', 'redux']) for (const background of ['black', 'subtle', 'dynamic']) for (const reduceFlashing of ['on', 'off']) {
    d.configure({ look, background, reduceFlashing, glow: 100, trails: 60, particles: 100 });
    d.draw(recordingContext(), g, { overlay: [10, 10, 50, 50, 1] });
  }
  assert.equal(JSON.stringify(g.snapshot()), before);
  assert.equal(JSON.stringify(g.colors), colors);
  const plain = new Game(data, { seed: 140, startLevel: 40 }), drawn = new Game(data, { seed: 140, startLevel: 40 });
  d.configure({ look: 'redux', background: 'dynamic', reduceFlashing: 'on', trails: 40 });
  for (let i = 0; i < 300; i++) { plain.step(); drawn.step(); d.draw(recordingContext(), drawn); }
  assert.equal(JSON.stringify(drawn.snapshot()), JSON.stringify(plain.snapshot()), 'a game drawn every step plays exactly like one never drawn');
});

test('Redux and backgrounds are deterministic: the same step always gives the same canvas calls', () => {
  const run = () => { const d = new Display(); d.configure({ look: 'redux', background: 'dynamic', glow: 70, particles: 60 }); const c = recordingContext(); d.draw(c, SCENES['level-17'].make(data)); return c.log; };
  assert.deepEqual(run(), run());
});

test('backgrounds: black adds nothing; subtle is still; dynamic follows the step counter, and stands still with reduced motion', () => {
  assert.equal(backgroundPainter('black'), null);
  const g = SCENES['level-8'].make(data), draw = (kind, opts, frameCounter) => {
    const c = recordingContext(), v = { scale: 2, ox: 0, oy: 0, w: 640, h: 480 };
    const saved = g.frameCounter; g.frameCounter = frameCounter;
    backgroundPainter(kind, opts)(c, v, g);
    g.frameCounter = saved;
    return c.log;
  };
  assert.deepEqual(draw('subtle', {}, 10), draw('subtle', {}, 90));
  assert.notDeepEqual(draw('dynamic', {}, 10), draw('dynamic', {}, 90));
  assert.deepEqual(draw('dynamic', { reduceMotion: true }, 10), draw('dynamic', { reduceMotion: true }, 90));
  // Dim: every background colour stays at or below about 12 % of white once its alpha is applied.
  for (const kind of ['subtle', 'dynamic']) {
    for (const c of draw(kind, {}, 40)) {
      const m = typeof c[2] === 'string' && /rgba\((\d+),(\d+),(\d+),([\d.]+)\)/.exec(c[2]) || (c[0] === 'stop' && /rgba\((\d+),(\d+),(\d+),([\d.]+)\)/.exec(c[3]));
      if (!m) continue;
      const light = (Math.max(+m[1], +m[2], +m[3]) / 255) * +m[4];
      assert.ok(light <= 0.12, `${kind}: ${m[0]} is ${light.toFixed(3)}`);
    }
  }
});

test('reduced flashing: no colour moves more than 18 % per step, the background stays dark; off changes nothing', () => {
  for (const name of ['superzap', 'title-lightning']) {
    const p = makePanel(data, labSettings('?scene=' + name + '&view=flash'), 'flash', 1, null);
    assert.ok(p.display.reducingFlashes);
    assert.ok(p.jump <= 0.181, `${name}: ${p.jump}`);
    const raw = makePanel(data, labSettings('?scene=' + name + '&view=flash'), 'flash', 0, null);
    assert.ok(raw.jump > 0.5, `${name} flashes without it: ${raw.jump}`);
    const shown = p.display.flash.shown;
    assert.ok(Math.max(...shown[9]) <= 0.25 * 65535 + 1, 'background capped');
  }
  const f = new FlashLimiter(), screen = {}, a = [[0, 0, 0], [65535, 65535, 65535]], b = [[65535, 65535, 65535], [0, 0, 0]];
  f.apply(a, screen);
  const paused = f.apply(b, screen, false);
  assert.deepEqual(paused, a, 'a redraw while paused does not move the colours on');
  assert.ok(largestJump(a, f.apply(b, screen, true)) <= 0.181);
  const auto = new Display({ prefersReducedMotion: true });
  assert.equal(auto.reducingFlashes, true, 'auto follows the system reduced-motion setting');
  auto.configure({ reduceFlashing: 'off' });
  assert.equal(auto.reducingFlashes, false);
});

test('trails: an after-image under the moving vectors, never over them; off with reduced motion or in Node', () => {
  const canvases = [];
  const d = new Display({ createCanvas: (w, h) => { const c = fakeCanvas(w, h); canvases.push(c); return c; } });
  d.configure({ look: 'redux', trails: 50, glow: 0, particles: 0 });
  const g = SCENES['level-17'].make(data), c = recordingContext();
  d.draw(c, g);
  assert.equal(canvases.length, 1);
  const i = c.log.findIndex((x) => x[0] === 'drawImage');
  const lastStroke = c.log.map((x) => x[0]).lastIndexOf('stroke');
  assert.ok(i > 0 && i < lastStroke, 'the trail layer is drawn before this step\'s vectors');
  assert.ok(canvases[0].ctx.log.some((x) => x[0] === 'set' && x[1] === 'globalCompositeOperation' && x[2] === 'destination-out'), 'it fades');
  const still = new Display({ createCanvas: fakeCanvas, prefersReducedMotion: true });
  still.configure({ look: 'redux', trails: 50 });
  const s = recordingContext();
  still.draw(s, g);
  assert.ok(!s.log.some((x) => x[0] === 'drawImage'), 'no trails with reduced motion');
});

test('title candidates: nothing for Classic; a mark under the logo once lit; the title itself is untouched', () => {
  const run = (kind) => {
    const t = new TitleSequence(data, { rngSeed: 7 }), b = new TitleBrand(kind), seen = [];
    for (let i = 0; i < 700; i++) { t.step(); b.step(t.demo ? null : t); seen.push(b.lines.length); }
    return { t, seen };
  };
  const plain = new TitleSequence(data, { rngSeed: 7 });
  for (let i = 0; i < 700; i++) plain.step();
  for (const kind of TITLE_TREATMENTS) {
    const { t, seen } = run(kind);
    assert.equal(t.rng.seed, plain.rng.seed, kind + ': the title\'s random numbers are untouched');
    assert.deepEqual([t.mainStage, t.specialEvent, t.stepCount], [plain.mainStage, plain.specialEvent, plain.stepCount], kind);
    if (kind === 'classic') assert.ok(seen.every((n) => n === 0));
    else {
      const first = seen.findIndex((n) => n > 0), last = seen.length - 1 - [...seen].reverse().findIndex((n) => n > 0);
      assert.ok(first > 30, kind + ': appears after the sweep has lit the logo, at step ' + first);
      assert.ok(last - first > 40 && last - first < 130, kind + ': stays while the logo is solid, then goes with it (' + (last - first) + ' steps)');
    }
  }
  assert.deepEqual(run('outline').seen, run('outline').seen, 'deterministic');
  const box = { left: 80, right: 560, top: 180, bottom: 300, width: 480, height: 120 };
  for (const kind of ['rule', 'outline', 'segment']) {
    const segs = brandSegments(kind, box);
    assert.ok(segs.length >= 14, kind);
    for (const s of segs) {
      assert.ok(Math.min(s.y, s.y2) > box.bottom, kind + ': below the logo');
      assert.ok(Math.max(s.y, s.y2) < 480 && Math.min(s.x, s.x2) >= 0 && Math.max(s.x, s.x2) <= 640, kind + ': on screen');
    }
  }
});

test('lab: settings from the address, the views, and reproducible panels', () => {
  const s = labSettings('?scene=level-40&look=classic&bg=dynamic&glow=80&view=looks&size=640&title=segment');
  assert.deepEqual([s.scene, s.look, s.bg, s.glow, s.view, s.size, s.title], ['level-40', 'classic', 'dynamic', 80, 'looks', 640, 'segment']);
  assert.equal(labSettings('?scene=nope&view=odd&size=7').scene, 'level-8');
  assert.equal(panelSettings(s, 'looks', 0).look, 'classic');
  assert.equal(panelSettings(s, 'flash', 1).reduceFlashing, 'on');
  const a = makePanel(data, s, 'single', 0, null), b = makePanel(data, s, 'single', 0, null);
  for (let i = 0; i < 20; i++) { advance(a); advance(b); }
  assert.equal(JSON.stringify(a.scene.snapshot()), JSON.stringify(b.scene.snapshot()));
  for (const name of Object.keys(SCENES)) { const sc = SCENES[name].make(data); stepScene(sc); assert.ok(sc.dl, name); }
});
