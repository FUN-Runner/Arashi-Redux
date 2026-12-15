import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { Game, HeroFlying } from '../src/core/game.mjs';
import { TitleSequence } from '../src/shell/title.mjs';
import { LevelSelect } from '../src/shell/levelselect.mjs';
import { GameOver } from '../src/shell/gameover.mjs';
import { SOUND_IDS, LENGTHS, ORIGINAL_RATE, CALLS, UNREACHED, parseCall, originalSeconds } from '../src/audio/sounds.mjs';
import { SoundKit } from '../src/audio/channels.mjs';
import { RECIPES, SYNTH_RATE, renderSound, wavBytes } from '../src/audio/synth.mjs';
import { AudioEngine } from '../src/audio/engine.mjs';
import { originalSounds } from '../src/audio/originals.mjs';
import { data, input, playing } from './helpers.mjs';

const spec = (c) => c.channel + c.priority + (c.loud ? '!' : '');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// ---- a stand-in for Web Audio --------------------------------------------------------------------
class FakeParam { constructor() { this.value = 1; } setValueAtTime(v) { this.value = v; } }
class FakeNode {
  constructor(ctx) { this.ctx = ctx; this.gain = new FakeParam(); this.to = []; }
  connect(n) { this.to.push(n); return n; }
  disconnect() { this.to = []; }
}
class FakeSource extends FakeNode {
  start() { this.started = true; this.ctx.started.push(this); }
  stop() { this.stopped = true; }
}
class FakeContext {
  constructor({ resume = 'ok' } = {}) { this.state = 'suspended'; this.currentTime = 0; this.destination = new FakeNode(this); this.started = []; this.suspends = 0; this.mode = resume; }
  createGain() { return new FakeNode(this); }
  createBufferSource() { return new FakeSource(this); }
  createBuffer(channels, length, rate) { return { channels, length, rate, copyToChannel(d) { this.data = d; } }; }
  resume() { if (this.mode === 'reject') return Promise.reject(Error('no gesture')); this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; this.suspends++; return Promise.resolve(); }
}
function engine(settings = {}, ctxOptions) {
  const contexts = [];
  const e = new AudioEngine({ createContext: () => { const c = new FakeContext(ctxOptions); contexts.push(c); return c; }, settings });
  return { e, contexts };
}
const calls = (id, ...specs) => specs.map((s) => parseCall(id, s));

// ---- inventory ------------------------------------------------------------------------------------
test('inventory: 18 sounds in the original order, lengths of SKIT 1001, timing in whole 256-sample blocks', () => {
  assert.equal(SOUND_IDS.length, 18);
  assert.deepEqual(Object.keys(LENGTHS).sort(), [...SOUND_IDS].sort());
  assert.ok(Math.abs(originalSeconds('PhazerIn') - 3072 / ORIGINAL_RATE) < 1e-9);
  assert.ok(Math.abs(originalSeconds('FlyThru') - 4.371) < 0.01);
  assert.deepEqual(UNREACHED, ['Swish']);
});

test('inventory against the pinned upstream: enum order (STORM.h) and lengths (SKIT 1001)', { skip: !process.env.ARASHI_UPSTREAM && 'set ARASHI_UPSTREAM to run' }, async () => {
  const up = process.env.ARASHI_UPSTREAM;
  const storm = readFileSync(up + '/Arashi/Game Source/jam src/STORM.h', 'latin1').replace(/\r/g, '\n');
  const block = /enum\s*\{\s*Blast[\s\S]*?\};/.exec(storm)[0].replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(block.slice(block.indexOf('{') + 1, block.indexOf('}')).split(',').map((s) => s.trim()).filter(Boolean), SOUND_IDS);
  const { readResources, PROVENANCE } = await import('../tools/extract-game-data.mjs');
  const res = readResources(readFileSync(up + '/' + PROVENANCE.path));
  const skit = res.get('SKIT 1001');
  const counts = [];
  for (let i = 0; i < skit.length; i += 4) counts.push(new DataView(skit.buffer, skit.byteOffset + i, 4).getUint32(0));
  assert.deepEqual(counts, SOUND_IDS.map((id) => LENGTHS[id]));
});

test('coverage: every sound call in the code is in the inventory with the original channels and priorities, and back', () => {
  const found = [];
  for (const file of ['src/core/game.mjs', 'src/shell/title.mjs', 'src/shell/levelselect.mjs', 'src/shell/gameover.mjs']) {
    const src = read(file);
    for (const m of src.matchAll(/this\.sound\('(\w+)', ([^;]*?)\);/g)) {
      const specs = [...m[2].matchAll(/'([AB]\d+!?)'/g)].map((x) => x[1]);
      found.push(m[1] + ' ' + specs.join(','));
    }
    for (const m of src.matchAll(/this\.sounds\.push\(((?:parseCall\('\w+', '[AB]\d+!?'\)(?:, )?)+)\)/g)) {
      const parts = [...m[1].matchAll(/parseCall\('(\w+)', '([AB]\d+!?)'\)/g)];
      found.push(parts[0][1] + ' ' + parts.map((p) => p[2]).join(','));
    }
  }
  const listed = CALLS.map((c) => c.id + ' ' + c.calls.join(','));
  // The two Dziung calls (KillSpiker, BlowPlasma) are one inventory line; the extra-ship call adds its
  // A call only when not flying, which the code writes as a spread.
  const norm = (list) => [...new Set(list)].sort();
  assert.deepEqual(norm(found), norm(listed));
  for (const c of CALLS) for (const s of c.calls) assert.ok(SOUND_IDS.includes(c.id) && parseCall(c.id, s));
  for (const id of SOUND_IDS) assert.equal(CALLS.some((c) => c.id === id), !UNREACHED.includes(id), id);
});

// ---- event order -----------------------------------------------------------------------------------
function demoTrace(id) {
  const g = new Game(data, { playback: data.demos[id] }), out = [];
  for (let step = 0; g.phase !== 'over' && step < 5000; step++) {
    g.step();
    for (const c of g.sounds) out.push(step + ' ' + c.id + ' ' + spec(c));
  }
  return out;
}

test('event order: the level 18 demo makes the same calls every time, in the order of the game', () => {
  const a = demoTrace(129), b = demoTrace(129);
  assert.deepEqual(a, b);
  const fly = a.filter((l) => / FlyThru /.test(l));
  assert.deepEqual(fly.map((l) => l.split(' ').slice(2).join(' ')), ['A999', 'B999!'], 'fly-through on both channels, the B call loud');
  assert.equal(Number(fly[0].split(' ')[0]), 404, 'on the step the fly-through starts (step 405 counted from 1)');
  const first = a.slice(0, 3).map((l) => l.split(' ').slice(1).join(' '));
  assert.ok(first.every((l) => /^(Bonk A1|PhazerIn A2)$/.test(l)), first.join('; '));
  const counts = {};
  for (const l of a) { const id = l.split(' ')[1]; counts[id] = (counts[id] || 0) + 1; }
  assert.deepEqual(counts, { PhazerIn: 72, Bonk: 71, Phazer2: 9, Swoosh: 4, Splitter: 6, ZZSuperZap: 2, FlyThru: 2, ZZFreeLife: 1 });
});

test('event order in play: shot, lane change, superzapper, Flipper capture', () => {
  const g = playing();
  g.step(input({ button: true }));
  assert.deepEqual(g.sounds.map((c) => c.id + ' ' + spec(c)), ['PhazerIn A2']);
  let guard = 0;
  do { g.step(input({ right: true })); } while (!g.sounds.some((c) => c.id === 'Bonk') && ++guard < 40);
  assert.deepEqual(g.sounds.filter((c) => c.id === 'Bonk').map(spec), ['A1']);
  g.step(input({ zap: true }));
  assert.deepEqual(g.sounds.filter((c) => c.id === 'ZZSuperZap').map(spec), ['B998', 'A998!']);
  const h = playing();
  h.playerCapture(1);                                // FlipMask
  assert.deepEqual(h.sounds.map((c) => c.id + ' ' + spec(c)), ['FallYell B999', 'FallYell A999!']);
  for (const [mask, want] of [[8, ['B999', 'B999!']], [4, ['B999', 'B999!']], [2, ['B999', 'A999']], [16, ['B999', 'A999!']]]) {
    const k = playing();
    k.sounds = [];
    k.playerCapture(mask);
    assert.deepEqual(k.sounds.map(spec), want, 'capture mask ' + mask);
  }
});

test('the extra ship chimes on both channels, but only on B while flying (STPlayer.c)', () => {
  const g = playing();
  g.hero.flags |= 0x0010;
  g.hero.freeLives = 10;
  g.sounds = [];
  g.increaseScore(150);
  assert.deepEqual(g.sounds.map(spec), ['B999', 'A999!']);
  const f = playing();
  f.hero.flags |= 0x0010;
  f.hero.freeLives = 10;
  f.hero.state = HeroFlying;
  f.sounds = [];
  f.increaseScore(150);
  assert.deepEqual(f.sounds.map(spec), ['B999']);
});

test('the screens around the game: lightning, zoom box, level chosen, table scroll, initials', () => {
  const t = new TitleSequence(data, { rngSeed: 5 }), title = [];
  for (let i = 0; i < 400 && title.length < 4; i++) { t.step(); for (const c of t.sounds) title.push(c.id + ' ' + spec(c)); }
  assert.deepEqual(title.slice(0, 2), ['Blast A999', 'Blast B999!']);
  const ls = new LevelSelect(data, { saved: data.savedGames.arcade, memory: { thelevel: 0 } });
  ls.step({});
  assert.deepEqual(ls.sounds, []);
  ls.step({ choose: true });
  assert.deepEqual(ls.sounds.map((c) => c.id + ' ' + spec(c)), ['PhazerIn A0', 'PhazerIn B0'], 'both channels, not a loud-sounds call');
  const go = new GameOver(data, { score: 25000, table: data.scoreTables.arcade.map((e) => ({ ...e })), rngSeed: 2 });
  const seen = new Set();
  while (go.stage !== 'initials') { go.step({}); for (const c of go.sounds) seen.add(c.id + ' ' + spec(c)); }
  assert.deepEqual([...seen], ['Bonk A1'], 'each scroll step knocks');
  const after = (inp) => { go.step(inp); return go.sounds.map((c) => c.id + ' ' + spec(c)); };
  assert.deepEqual(after({ key: 'a' }), ['Bonk A1']);
  assert.deepEqual(after({ backspace: true }), ['Whiz B1']);
  assert.deepEqual(after({ click: true }), ['Springy A1']);
});

// ---- channels ---------------------------------------------------------------------------------------
test('channels: equal or higher priority cuts in; lower borrows the idle channel at priority 0, else is dropped', () => {
  const k = new SoundKit();
  const [shot] = calls('PhazerIn', 'A2'), [bonk] = calls('Bonk', 'A1'), [swoosh] = calls('Swoosh', 'B10');
  assert.equal(k.play(shot, 0).voice, 'A');
  assert.equal(k.play(bonk, 0.05).voice, 'B', 'lower priority: borrows idle B');
  assert.equal(k.channels.B.priority, 0);
  assert.equal(k.play(swoosh, 0.06).voice, 'B', 'priority 10 beats the borrowed 0');
  assert.equal(k.play(bonk, 0.07), null, 'A busy with priority 2, B busy: dropped');
  assert.equal(k.play(calls('PhazerIn', 'A2')[0], 0.08).voice, 'A', 'equal priority cuts in');
  assert.equal(k.play(bonk, 0.08 + originalSeconds('PhazerIn') + 0.001).voice, 'A', 'an ended sound leaves its channel free whatever its priority');
  assert.deepEqual(k.trace.map((t) => t.result), ['A', 'B (borrowed, priority 0)', 'B', 'dropped', 'A', 'A']);
});

test('channels: loud sounds use both channels; FallZap\'s two B calls never do; the option leaves out the loud call', () => {
  const k = new SoundKit();
  const fly = calls('FlyThru', 'A999', 'B999!').map((c) => k.play(c, 0));
  assert.deepEqual(fly.map((a) => a.voice), ['A', 'B']);
  const z = new SoundKit();
  const zap = calls('FallZap', 'B999', 'B999!').map((c) => z.play(c, 0));
  assert.deepEqual(zap.map((a) => a.voice), ['B', 'B'], 'the second call restarts B');
  const q = new SoundKit();
  const quiet = calls('FlyThru', 'A999', 'B999!').map((c) => q.play(c, 0, { loudSounds: false }));
  assert.equal(quiet[1], null);
  assert.equal(q.busy('B', 0.1), false);
  const lv = calls('PhazerIn', 'A0', 'B0').map((c) => new SoundKit().play(c, 0, { loudSounds: false }));
  assert.deepEqual(lv.map((a) => a.voice), ['A', 'B'], 'the level-select pair is not a loud-sounds call');
  const busy = calls('PhazerIn', 'A0', 'B0').map((c) => q.play(c, 1));
  assert.deepEqual(busy.map((a) => a.voice), ['B', 'B'], 'A still busy with FlyThru at 999: A0 borrows B at 0, then B0 cuts in there');
});

test('channels: the layered option plays everything, up to eight voices', () => {
  const k = new SoundKit({ mode: 'layered' });
  const voices = [];
  for (let i = 0; i < 10; i++) voices.push(k.play(calls('Bonk', 'A1')[0], i * 0.01).voice);
  assert.equal(new Set(voices).size, 8);
  assert.equal(voices[8], voices[0], 'the oldest gives way');
  assert.equal(new SoundKit({ mode: 'surround' }).mode, 'classic');
});

// ---- the authored effects -------------------------------------------------------------------------------
test('effects: one recipe per reachable sound, the original length, 7-bit steps, not silent, reproducible', () => {
  for (const id of SOUND_IDS) {
    if (UNREACHED.includes(id)) { assert.equal(RECIPES[id], undefined); assert.equal(renderSound(id), null); continue; }
    const a = renderSound(id), b = renderSound(id);
    assert.equal(a.length, LENGTHS[id], id);
    assert.deepEqual(a, b, id + ' renders the same every time');
    let peak = 0;
    for (const v of a) { peak = Math.max(peak, Math.abs(v)); assert.equal(Number.isInteger(v * 64), true); }
    assert.ok(peak > 0.15 && peak <= 1, id + ' peak ' + peak);
  }
  assert.ok(Math.abs(renderSound('Bonk', 48000).length - 48000 * LENGTHS.Bonk / SYNTH_RATE) < 1);
  const wav = wavBytes(renderSound('Bonk'), SYNTH_RATE);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(wav.length, 44 + 2 * LENGTHS.Bonk);
});

test('the authored effects (the alternative set) are not the original recordings: low correlation with each upstream sample', { skip: !process.env.ARASHI_UPSTREAM && 'set ARASHI_UPSTREAM to run' }, () => {
  const dir = process.env.ARASHI_UPSTREAM + '/Arashi/Game Source/(F:X)/';
  const files = { Blast: 'Blast', Blow: 'Blow', Bonk: 'Bonk 11Khz', Dziung: 'Dziuung', PhazerIn: 'FadeInPhazer', PhazerOut: 'FadeOutPhazer', FallYell: 'FallYell', FallZap: 'FallZap11khz', FlyThru: 'FlyThru', Phazer2: 'Phazer Gun 2', Splitter: 'splitter', Springy: 'Springy', Swoosh: 'Swoosh', Whiz: 'whiz', Zroom: 'Zrooming 11khz', ZZFreeLife: 'ZZFreeLife', ZZSuperZap: 'ZZSuperZap' };
  for (const [id, f] of Object.entries(files)) {
    if (!existsSync(dir + f)) continue;
    const orig = Array.from(readFileSync(dir + f), (v) => (v - 128) / 128), ours = renderSound(id);
    assert.equal(orig.length, ours.length, id + ': same length as the original');
    let best = 0;
    for (let lag = -64; lag <= 64; lag++) {
      let c = 0, x = 0, y = 0;
      for (let i = Math.max(0, lag); i < ours.length && i - lag < orig.length; i++) { c += ours[i] * orig[i - lag]; x += ours[i] ** 2; y += orig[i - lag] ** 2; }
      best = Math.max(best, Math.abs(c / Math.sqrt(x * y)));
    }
    assert.ok(best < 0.3, `${id}: correlation ${best.toFixed(3)}`);
  }
});

// ---- the original recordings (owner decision 2026-12-15) ---------------------------------------------------
const pack = JSON.parse(read('src/data/arashi-sounds.json'));

test('original sounds: the 17 sounds 1.1.1 plays, at their SKIT 1001 lengths, 7-bit, silence at 64', () => {
  assert.deepEqual(Object.keys(pack.sounds), SOUND_IDS.filter((id) => !UNREACHED.includes(id)));
  assert.ok(Math.abs(pack.rate - ORIGINAL_RATE) < 1e-6);
  const set = originalSounds(pack);
  for (const id of Object.keys(pack.sounds)) {
    const raw = Buffer.from(pack.sounds[id], 'base64');
    assert.equal(raw.length, LENGTHS[id], id);
    assert.ok(raw.every((v) => v <= 127), id + ' is 7-bit');
    const f = set(id);
    assert.equal(f.length, LENGTHS[id]);
    assert.equal(f[0], (raw[0] - 64) / 64);
    assert.equal(set(id), f, 'decoded once');
  }
  assert.equal(set('Swish'), null, 'never played in 1.1.1, so not shipped');
  assert.match(pack.provenance.decision, /Owner decision 2026-12-15/);
});

test('original sounds equal the upstream sound files with the lowest bit dropped, as the Sound Kit stores them', { skip: !process.env.ARASHI_UPSTREAM && 'set ARASHI_UPSTREAM to run' }, () => {
  const dir = process.env.ARASHI_UPSTREAM + '/Arashi/Game Source/(F:X)/';
  const files = { Blast: 'Blast', Blow: 'Blow', Bonk: 'Bonk 11Khz', Dziung: 'Dziuung', PhazerIn: 'FadeInPhazer', PhazerOut: 'FadeOutPhazer', FallYell: 'FallYell', FallZap: 'FallZap11khz', FlyThru: 'FlyThru', Phazer2: 'Phazer Gun 2', Splitter: 'splitter', Springy: 'Springy', Swoosh: 'Swoosh', Whiz: 'whiz', Zroom: 'Zrooming 11khz', ZZFreeLife: 'ZZFreeLife', ZZSuperZap: 'ZZSuperZap' };
  for (const [id, f] of Object.entries(files)) assert.deepEqual(Buffer.from(pack.sounds[id], 'base64'), Buffer.from(readFileSync(dir + f).map((v) => v >> 1)), id);
});

test('engine: the original set plays the recordings; switching sets stops what plays and reloads', () => {
  const set = originalSounds(pack);
  const contexts = [];
  const e = new AudioEngine({ createContext: () => { const c = new FakeContext(); contexts.push(c); return c; }, sounds: set });
  e.unlock();
  e.handle(calls('Blast', 'A999'), 0);
  assert.equal(contexts[0].started[0].buffer.data, set('Blast'));
  e.useSounds(renderSound);
  assert.equal(contexts[0].started[0].stopped, true);
  e.handle(calls('Bonk', 'A1'), 10);
  assert.equal(contexts[0].started[1].buffer.length, LENGTHS.Bonk);
  assert.notEqual(contexts[0].started[1].buffer.data, set('Bonk'));
});

// ---- the Web Audio adapter -------------------------------------------------------------------------------
test('engine: locked until a gesture; then volumes, half-level voices and loud sounds on two voices', () => {
  const { e, contexts } = engine();
  assert.equal(e.state, 'locked');
  e.handle(calls('Bonk', 'A1'), 0);
  assert.equal(contexts.length, 0, 'no context before a gesture');
  e.unlock();
  assert.equal(e.state, 'running');
  const ctx = contexts[0];
  assert.equal(e.master.gain.value, 0.7);
  assert.equal(e.effects.gain.value, 1);
  e.handle(calls('FlyThru', 'A999', 'B999!'), 1);
  assert.equal(ctx.started.length, 2);
  assert.deepEqual(ctx.started.map((s) => s.buffer.length), [LENGTHS.FlyThru, LENGTHS.FlyThru]);
  assert.deepEqual(ctx.started.map((s) => s.to[0].gain.value), [0.5, 0.5]);
  assert.equal(ctx.started[0].buffer.rate, SYNTH_RATE);
  e.apply({ masterVolume: 40, sfxVolume: 50, muted: false, loudSounds: false });
  assert.equal(e.master.gain.value, 0.4);
  assert.equal(e.effects.gain.value, 0.5);
  e.handle(calls('ZZSuperZap', 'B998', 'A998!'), 2);
  assert.equal(ctx.started.length, 2, 'both channels still busy with FlyThru at 999: dropped');
  e.handle(calls('ZZSuperZap', 'B998', 'A998!'), 10);
  assert.equal(ctx.started.length, 3, 'no loud second call');
  e.apply({ masterVolume: 40, sfxVolume: 50, muted: true });
  assert.equal(e.master.gain.value, 0);
  const before = e.trace.length;
  e.handle(calls('Bonk', 'A1'), 30);
  assert.equal(ctx.started.length, 3, 'muted: nothing starts');
  assert.equal(e.trace.length, before + 1, 'but the channel rules still run');
});

test('engine: a new sound on a voice stops the old one there', () => {
  const { e, contexts } = engine();
  e.unlock();
  e.handle(calls('PhazerIn', 'A2'), 0);
  e.handle(calls('PhazerIn', 'A2'), 0.05);
  const [first, second] = contexts[0].started;
  assert.equal(first.stopped, true);
  assert.equal(e.sources.A, second);
});

test('engine: no Web Audio, a context that throws, or a refused start: silent, nothing breaks', async () => {
  const none = new AudioEngine({ createContext: null });
  assert.equal(none.state, 'unavailable');
  none.unlock(); none.handle(calls('Bonk', 'A1'), 0); none.suspend(); none.resume();
  assert.equal(none.preview('Bonk'), false);
  const broken = new AudioEngine({ createContext: () => { throw Error('not allowed'); } });
  broken.unlock();
  assert.equal(broken.state, 'failed');
  broken.handle(calls('Bonk', 'A1'), 0);
  const { e, contexts } = engine({}, { resume: 'reject' });
  e.unlock();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(e.state, 'locked', 'blocked by autoplay rules: waits for the next gesture');
  e.handle(calls('Bonk', 'A1'), 0);
  assert.equal(contexts[0].started.length, 0);
});

test('engine: pause stops every sound and suspends; nothing plays late on resume', () => {
  const { e, contexts } = engine();
  e.unlock();
  const ctx = contexts[0];
  e.handle(calls('FlyThru', 'A999', 'B999!'), 0);
  e.suspend();
  assert.ok(ctx.started.every((s) => s.stopped));
  assert.equal(ctx.suspends, 1);
  assert.equal(e.state, 'suspended');
  e.handle(calls('Bonk', 'A1'), 0.5);                // made while suspended: not kept
  assert.equal(ctx.started.length, 2);
  e.resume();
  assert.equal(e.state, 'running');
  assert.equal(e.kit.busy('A', 0.6), false, 'channels free after resume');
  e.handle(calls('Bonk', 'A1'), 0.6);
  assert.equal(ctx.started.length, 3);
  assert.equal(ctx.started[2].buffer.length, LENGTHS.Bonk);
});

// ---- the game does not hear the sound ---------------------------------------------------------------------
test('gameplay and replays are the same with sound on, off or unavailable', () => {
  const run = (withAudio) => {
    const g = new Game(data, { seed: 77 }), { e } = engine();
    e.unlock();
    let t = 0;
    for (let i = 0; i < 1500 && g.phase !== 'over'; i++) {
      g.step(input({ right: i % 40 < 15, left: i % 40 > 30, button: i % 3 === 0, zap: i === 500 }));
      if (withAudio) { const copy = JSON.stringify(g.sounds); e.handle(g.sounds, t); assert.equal(JSON.stringify(g.sounds), copy); }
      t += 3 / 60.15;
    }
    return JSON.stringify(g.snapshot());
  };
  assert.equal(run(true), run(false));
  assert.equal(new Game(data, { seed: 77 }).snapshot().sounds, undefined, 'sounds are not part of the game state');
  assert.deepEqual(demoTrace(130), demoTrace(130));
});

test('no network: the page and the audio code make no requests', () => {
  const page = read('dist/index.html'), script = page.slice(page.indexOf('<script>'), page.lastIndexOf('</script>'));
  for (const api of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource', 'import(', 'new Audio(', '.src =']) assert.ok(!script.includes(api), api);
  for (const file of ['src/audio/sounds.mjs', 'src/audio/channels.mjs', 'src/audio/synth.mjs', 'src/audio/engine.mjs']) assert.ok(!/https?:\/\//.test(read(file)), file);
});
