// M4B: suspended runs (issue #18). Record format, validation, exact rebuild and continuation, storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.mjs';
import { VARandomGenerator } from '../src/core/rng.mjs';
import { packInput, unpackInput } from '../src/app/input.mjs';
import { SUSPEND_FORMAT, fingerprint, stateHash, encodeSteps, decodeSteps, suspendBlock, makeRecord, checkRecord, rebuilder, rebuild, describeRecord, sealRecord } from '../src/shell/suspend.mjs';
import { slotLock, suspendToSlot, resumeFromSlot, discardFromSlot } from '../src/app/suspendops.mjs';
import { Storage, MemoryStore, suspendKey, RECORDS_KEY, PROGRESS_KEY, SETTINGS_KEY } from '../src/app/storage.mjs';
import { data, botInput } from './helpers.mjs';

const DATA_HASH = fingerprint(JSON.stringify(data));
const roundTrip = (x) => JSON.parse(JSON.stringify(x));

// A recorded run, as the page keeps it: the game, its replay record (inputs, option changes) and run.
// The pilot is the test bot with random hand movement, zaps and fire gaps; option changes on the way.
function recordedRun({ seed = 101, startLevel = 1, restart = 0, saved = null, changes = {}, pilotSeed = seed, assisted = false } = {}) {
  const options = { absMove: true, rotationType: 0, sensitivity: 4, showFuseScores: true };
  const scoreTable = data.scoreTables[restart ? 'practice' : 'arcade'].map((e) => ({ ...e }));
  const game = new Game(data, { seed, startLevel, options: { ...options }, restart, scoreTable, savedGame: saved ? { ...saved } : null });
  const replay = { seed, startLevel, saved: saved ? { ...saved } : null, restart, options: { ...game.options }, optionChanges: [], steps: [], assists: { autofire: assisted ? 'always' : 'off' }, scoreTable };
  const run = { id: 'r-test-' + seed, startLevel: saved ? saved.lvnum : startLevel, level: startLevel, saved: !!saved, restart, steps: 0, assisted, ended: false };
  const noise = new VARandomGenerator(pilotSeed + 77);
  return {
    game, replay, run,
    step() {
      const at = replay.steps.length;
      if (changes[at]) { Object.assign(game.options, changes[at]); replay.optionChanges.push({ step: at, options: { ...game.options } }); }
      const inp = botInput(game), r = noise.posRandom();
      if (r % 7 === 0) { inp.left = inp.right = false; inp.mx = (r % 61) - 30; inp.my = (r % 23) - 11; }
      if (r % 97 === 0) inp.zap = true;
      if (r % 5 === 0) inp.button = false;
      if (r % 11 === 0) inp.wheel = (r % 3) - 1;
      if (r % 13 === 0) inp.fire = true;
      const packed = packInput(inp);
      replay.steps.push(packed); run.steps++;
      game.step(unpackInput(packed));
    },
  };
}
const record = (r, now = '2026-12-15T12:00:00.000Z') => makeRecord({ id: r.run.id, game: r.game, run: r.run, replay: r.replay, dataHash: DATA_HASH, now });

// A fresh game through the first n steps of a log (with the option changes), for comparison.
function replayTo(r, n) {
  const g = new Game(data, { seed: r.replay.seed, startLevel: r.replay.startLevel, options: { ...r.replay.options }, restart: r.replay.restart, scoreTable: r.replay.scoreTable, savedGame: r.replay.saved ? { ...r.replay.saved } : null });
  for (let i = 0; i < n; i++) {
    for (const c of r.replay.optionChanges) if (c.step === i) Object.assign(g.options, c.options);
    g.step(unpackInput(r.replay.steps[i]));
  }
  return g;
}

// ---- format --------------------------------------------------------------------------------------------
test('input log: run-length coding round-trips exactly; malformed runs are refused', () => {
  const steps = [[0, 0, 0, 8], [0, 0, 0, 8], [0, 0, 0, 8], [3, -2, 0, 12], [0, 0, -8, 0], [0, 0, -8, 0]];
  const enc = encodeSteps(steps);
  assert.deepEqual(enc, [[3, 0, 0, 0, 8], [1, 3, -2, 0, 12], [2, 0, 0, -8, 0]]);
  assert.deepEqual(decodeSteps(roundTrip(enc)), steps);
  for (const bad of [null, {}, [[0, 0, 0, 0, 0]], [[1, 0, 0, 0]], [[1, 0.5, 0, 0, 0]], [[1, 0, 0, 0, 64]], [['1', 0, 0, 0, 0]]]) assert.equal(decodeSteps(bad), null, JSON.stringify(bad));
  assert.equal(decodeSteps([[5, 0, 0, 0, 0]], 4), null, 'longer than declared');
});

// ---- representative states ---------------------------------------------------------------------------
// Suspended at the first step of each kind of moment a long bot run passes through, rebuilt from the
// stored (JSON) record, then continued with the same inputs: identical, step for step.
test('suspend and resume at representative moments: rebuilt exactly, then identical continuation', () => {
  const wanted = new Map([
    ['intro', (g) => g.phase === 'intro'], ['play', (g) => g.phase === 'play'], ['spikemsg', (g) => g.phase === 'spikemsg'],
    ['fly', (g) => g.phase === 'fly'], ['flywait', (g) => g.phase === 'flywait'],
    ['second level', (g) => g.level.lvNumber >= 2 && g.phase === 'play'], ['after a ship lost', (g, start) => g.hero.lives < start && g.phase === 'play'],
    ['superzapper used', (g) => g.level.plSuperZaps < 1 && g.phase === 'play'],
  ]);
  const seen = new Map();
  for (const [seed, startLevel] of [[11, 1], [12, 5], [13, 3], [14, 7]]) {
    const r = recordedRun({ seed, startLevel, changes: { 40: { sensitivity: 7 }, 90: { absMove: false }, 150: { absMove: true, rotationType: 1 } } });
    const lives0 = r.game.hero.lives;
    for (let n = 0; n < 6000 && r.game.phase !== 'over' && r.game.phase !== 'flyout'; n++) {
      r.step();
      for (const [name, test] of wanted) if (!seen.has(name) && test(r.game, lives0)) seen.set(name, { r, at: r.replay.steps.length, rec: roundTrip(record(r)), hash: stateHash(r.game) });
      if (seen.size === wanted.size) break;
    }
    if (seen.size === wanted.size) break;
  }
  assert.deepEqual([...wanted.keys()].filter((k) => !seen.has(k)), [], 'every kind of moment reached');
  for (const [name, { r, at, rec, hash }] of seen) {
    const chk = checkRecord(rec, 'arcade', DATA_HASH);
    assert.ok(chk.record, name + ': ' + chk.problem);
    const { game, ok } = rebuild(data, chk.record, chk.steps);
    assert.ok(ok, name + ': rebuilt state matches');
    assert.equal(stateHash(game), hash, name);
    // Continue: the rebuilt game and a game replayed straight through the whole log.
    const more = Math.min(r.replay.steps.length - at, 300), ref = replayTo(r, at);
    for (let i = 0; i < more; i++) {
      for (const c of r.replay.optionChanges) if (c.step === at + i) { Object.assign(game.options, c.options); Object.assign(ref.options, c.options); }
      const inp = unpackInput(r.replay.steps[at + i]);
      game.step(inp); ref.step(unpackInput(r.replay.steps[at + i]));
      assert.equal(stateHash(game), stateHash(ref), `${name}: step ${at + i}`);
    }
  }
});

test('saved-game starts, Practice runs and assisted runs keep how they started', () => {
  const saved = { lvnum: 5, doomsday: 0, score: 7000, lives: 2, freelives: 1, restart: 0, flags: 0, numZaps: 1 };
  const a = recordedRun({ seed: 21, saved, assisted: true });
  for (let i = 0; i < 700; i++) a.step();
  const ra = roundTrip(record(a));
  assert.deepEqual([ra.mode, ra.run.saved, ra.run.startLevel, ra.run.assisted, ra.assists.autofire, ra.start.saved.lvnum], ['arcade', true, 5, true, 'always', 5]);
  let chk = checkRecord(ra, 'arcade', DATA_HASH);
  assert.ok(rebuild(data, chk.record, chk.steps).ok);
  const p = recordedRun({ seed: 22, startLevel: 9, restart: 1 });
  for (let i = 0; i < 700; i++) p.step();
  const rp = roundTrip(record(p));
  assert.equal(rp.mode, 'practice');
  chk = checkRecord(rp, 'practice', DATA_HASH);
  assert.ok(chk.record && rebuild(data, chk.record, chk.steps).ok);
  assert.equal(checkRecord(rp, 'arcade', DATA_HASH).problem, 'The suspended run is filed under the wrong mode.');
  assert.match(describeRecord(rp), /^Practice, level \d+, score \d+, ships \d+, suspended 2026-12-15 12:00$/);
});

test('the score table a game was given travels with it (a later high score does not change the resumed game)', () => {
  const r = recordedRun({ seed: 31 });
  for (let i = 0; i < 400; i++) r.step();
  const rec = roundTrip(record(r));
  rec.start.scoreTable[50].score = 1;                    // a different table would change the score to beat
  const chk = checkRecord(sealRecord(rec), 'arcade', DATA_HASH);
  assert.equal(rebuild(data, chk.record, chk.steps).ok, false, 'a changed table is noticed');
});

// ---- what cannot be suspended --------------------------------------------------------------------------
test('suspend is refused, with a reason, for review starts, finished or ending games and incomplete records', () => {
  const r = recordedRun({ seed: 41 });
  for (let i = 0; i < 100; i++) r.step();
  const ctx = { game: r.game, run: r.run, replay: r.replay, review: null };
  assert.equal(suspendBlock(ctx), null);
  assert.match(suspendBlock({ ...ctx, review: { level: 1, seed: 1 } }), /Review starts/);
  assert.match(suspendBlock({ ...ctx, persistent: false }), /not keeping data/);
  assert.match(suspendBlock({ ...ctx, run: { ...r.run, steps: 99 } }), /no complete record/);
  assert.match(suspendBlock({ ...ctx, run: { ...r.run, ended: true } }), /no complete record/);
  assert.match(suspendBlock({ ...ctx, game: { ...r.game, playback: {} } }), /Only a game in progress/);
  assert.match(suspendBlock({ ...ctx, game: { phase: 'flyout' } }), /ending/);
  r.game.quit();
  assert.match(suspendBlock(ctx), /has ended/);
});

// ---- fingerprint and checksum -------------------------------------------------------------------------------
test('fingerprint: exact 64-bit FNV-1a over UTF-8; early differences survive long identical tails', () => {
  // Published FNV-1a 64 test values.
  for (const [t, h] of [['', 'cbf29ce484222325'], ['a', 'af63dc4c8601ec8c'], ['foobar', '85944171f73967e8']]) assert.equal(fingerprint(t), h, JSON.stringify(t));
  assert.equal(fingerprint('é'), fingerprint('é'));
  assert.notEqual(fingerprint('é'), fingerprint('Ã©'), 'UTF-8 bytes, not code units');
  const tail = 'x'.repeat(200000) + JSON.stringify(data.scoreTables);
  const seen = new Set();
  for (let c = 0; c < 256; c++) seen.add(fingerprint(String.fromCharCode(c) + tail));
  assert.equal(seen.size, 256, 'every first character gives a different value after a 200 kB identical tail');
  assert.notEqual(fingerprint('ab' + tail), fingerprint('ba' + tail));
  assert.match(fingerprint(tail), /^[0-9a-f]{16}$/);
});

test('the record checksum notices damage to any field, the run bookkeeping included', () => {
  const r = recordedRun({ seed: 52, assisted: true });
  for (let i = 0; i < 300; i++) r.step();
  const good = roundTrip(record(r));
  assert.equal(good.format, 2);
  assert.match(good.sum, /^[0-9a-f]{16}$/);
  assert.ok(checkRecord(good, 'arcade', DATA_HASH).record);
  const unsealed = (f) => { const x = roundTrip(good); f(x); return checkRecord(x, 'arcade', DATA_HASH).problem; };
  for (const [what, f] of [
    ['start level', (x) => { x.run.startLevel += 1; }], ['saved flag', (x) => { x.run.saved = true; }], ['assisted flag', (x) => { x.run.assisted = false; }],
    ['phase', (x) => { x.summary.phase = 'fly'; }], ['score', (x) => { x.summary.score += 1; }], ['time', (x) => { x.suspended = '2000-01-01'; }],
    ['one input', (x) => { x.steps[0][4] ^= 4; }], ['the sum itself', (x) => { x.sum = '0'.repeat(16); }], ['no sum', (x) => { delete x.sum; }],
  ]) assert.match(unsealed(f), /checksum/, what);
  // Re-sealed but inconsistent bookkeeping: still refused.
  const sealedBad = (f) => { const x = roundTrip(good); f(x); return checkRecord(sealRecord(x), 'arcade', DATA_HASH).problem; };
  assert.match(sealedBad((x) => { x.run.startLevel += 1; }), /run details/);
  assert.match(sealedBad((x) => { x.run.level += 1; }), /run details/);
  assert.match(sealedBad((x) => { x.run.saved = true; }), /run details/);
  assert.match(sealedBad((x) => { x.run.assisted = false; }), /run details/);
  assert.match(sealedBad((x) => { x.assists.autofire = 'sometimes'; }), /run details/);
  assert.match(sealedBad((x) => { x.summary.phase = 'over'; }), /summary/);
  // A valid but wrong phase is caught by the rebuild.
  const x = roundTrip(good);
  x.summary.phase = x.summary.phase === 'play' ? 'intro' : 'play';
  const c = checkRecord(sealRecord(x), 'arcade', DATA_HASH);
  assert.ok(c.record);
  assert.equal(rebuild(data, c.record, c.steps).ok, false);
});

// ---- bad records -----------------------------------------------------------------------------------------
test('malformed, unsupported, mismatched or damaged records are refused, never thrown on', () => {
  const r = recordedRun({ seed: 51, changes: { 30: { sensitivity: 7 }, 60: { absMove: false } } });
  for (let i = 0; i < 300; i++) r.step();
  const good = roundTrip(record(r));
  assert.ok(checkRecord(good, 'arcade', DATA_HASH).record);
  // Each change re-sealed, so the check behind the checksum is the one exercised.
  const bad = (f) => { const x = roundTrip(good); f(x); return checkRecord(sealRecord(x), 'arcade', DATA_HASH).problem; };
  assert.equal(checkRecord(null, 'arcade', DATA_HASH).problem, 'none');
  assert.match(checkRecord('text', 'arcade', DATA_HASH).problem, /unreadable/);
  assert.match(checkRecord([], 'arcade', DATA_HASH).problem, /unreadable/);
  assert.match(bad((x) => { x.format = SUSPEND_FORMAT + 1; }), /another version/);
  assert.match(bad((x) => { x.format = 1; }), /another version/, 'the first review build\'s records');
  assert.match(bad((x) => { delete x.format; }), /another version/);
  assert.match(bad((x) => { x.mode = 'practice'; }), /wrong mode/);
  assert.match(bad((x) => { x.start.restart = 1; }), /does not match its mode/);
  assert.match(bad((x) => { x.start.seed = 'a'; }), /start is invalid/);
  assert.match(bad((x) => { x.start.options.sensitivity = 5; }), /start is invalid/);
  assert.match(bad((x) => { x.start.scoreTable.pop(); }), /start is invalid/);
  assert.match(bad((x) => { x.start.saved = { lvnum: 0 }; }), /start is invalid/);
  assert.match(bad((x) => { x.id = 'Has Spaces'; }), /identity/);
  assert.match(bad((x) => { x.stepCount += 1; }), /incomplete/);
  assert.match(bad((x) => { x.steps.pop(); }), /incomplete/);
  assert.match(bad((x) => { x.optionChanges = [{ step: 10, options: { absMove: 1 } }]; }), /option changes/);
  assert.match(bad((x) => { x.optionChanges = [{ step: 10, options: good.start.options }, { step: 5, options: good.start.options }]; }), /option changes/);
  assert.match(bad((x) => { delete x.run; }), /run details/);
  assert.match(bad((x) => { x.summary.score = -1; }), /summary/);
  assert.match(bad((x) => { x.check = 'zz'; }), /state check/);
  assert.match(bad((x) => { x.dataHash = '0000000000000000'; }), /different game data/);
  // Well-formed but wrong: caught by the rebuild.
  const tamper = (f) => { const x = roundTrip(good); f(x); const c = checkRecord(sealRecord(x), 'arcade', DATA_HASH); assert.ok(c.record); return rebuild(data, c.record, c.steps).ok; };
  assert.equal(tamper((x) => { const run = x.steps.find((q) => q[4] & 3); run[4] ^= 3; }), false, 'one run of key input turned the other way');
  assert.equal(tamper((x) => { x.start.seed += 1; }), false, 'another seed');
  assert.equal(tamper((x) => { x.summary.score += 10; }), false, 'a summary that does not match the game');
  assert.equal(tamper((x) => { x.optionChanges = []; }), false, 'option changes left out');
  assert.equal(tamper(() => {}), true);
});

// ---- storage -----------------------------------------------------------------------------------------------
// A store that can fail in each way a browser's can: refuse a write, drop it, or fail to read back.
function flakyStore() {
  const map = new Map(), f = { refuseSet: false, dropSet: false, dropRemove: false, readFails: 0, readFailsAfterWrite: 0 };
  const armRead = () => { if (f.readFailsAfterWrite > 0) { f.readFailsAfterWrite--; f.readFails = 1; } };
  return {
    f, map,
    getItem(k) { if (f.readFails > 0) { f.readFails--; throw Error('read failed'); } return map.has(k) ? map.get(k) : null; },
    // readFailsAfterWrite: how many of the next writes are each followed by one failing read.
    setItem(k, v) { if (f.refuseSet) throw Error('QuotaExceededError'); if (!f.dropSet) map.set(k, String(v)); armRead(); },
    removeItem(k) { if (!f.dropRemove) map.delete(k); armRead(); },
  };
}

test('storage: own key per mode, confirmed commits, guarded removal, other keys untouched', () => {
  const store = new MemoryStore(), st = new Storage(store, data);
  const others = { [RECORDS_KEY]: '{"version":1}', [PROGRESS_KEY]: '{"version":1}', [SETTINGS_KEY]: '{"version":6}', 'arashi-redux.records.v1.corrupt': 'x' };
  for (const [k, v] of Object.entries(others)) store.setItem(k, v);
  const r = recordedRun({ seed: 61 });
  for (let i = 0; i < 200; i++) r.step();
  const rec = record(r);
  assert.equal(st.saveSuspended('arcade', rec, null).state, 'stored');
  assert.equal(suspendKey('arcade'), 'arashi-redux.suspend.v1.arcade');
  const got = st.loadSuspended('arcade');
  assert.deepEqual(got.value, roundTrip(rec));
  assert.equal(st.loadSuspended('practice').text, null, 'the other mode is separate');
  for (const [k, v] of Object.entries(others)) assert.equal(store.getItem(k), v, k + ' untouched');
  assert.equal(st.removeSuspended('arcade', 'something else').state, 'changed');
  assert.equal(st.loadSuspended('arcade').text, got.text, 'kept');
  assert.equal(st.removeSuspended('arcade', got.text).state, 'removed');
  assert.equal(st.loadSuspended('arcade').text, null);
  assert.equal(st.removeSuspended('arcade', got.text).state, 'changed', 'a second resumption finds nothing to take');
  for (const [k, v] of Object.entries(others)) assert.equal(store.getItem(k), v, k + ' still untouched');
  store.setItem(suspendKey('practice'), '{oops');
  assert.deepEqual([st.loadSuspended('practice').unreadable, store.getItem(suspendKey('practice'))], [true, '{oops']);
  assert.equal(new Storage({ getItem() { throw Error('denied'); } }, data).loadSuspended('arcade').unavailable, true);
});

test('storage commits: a refused write is told apart from one that went through but could not be confirmed', () => {
  const r = recordedRun({ seed: 62 });
  for (let i = 0; i < 150; i++) r.step();
  const oldRec = record(r);
  for (let i = 0; i < 50; i++) r.step();
  const newRec = record(r), key = suspendKey('arcade');
  const setup = () => { const s = flakyStore(); s.map.set(key, JSON.stringify(oldRec)); return { s, st: new Storage(s, data), old: JSON.stringify(oldRec) }; };
  // Refused (quota): the old record is confirmed in place.
  let { s, st, old } = setup();
  s.f.refuseSet = true;
  assert.deepEqual(st.saveSuspended('arcade', newRec, old), { state: 'refused' });
  assert.equal(s.map.get(key), old);
  // Refused, and the store cannot be read to confirm: uncertain, not "unchanged".
  ({ s, st, old } = setup());
  s.f.refuseSet = true; s.f.readFails = 1;
  assert.equal(st.saveSuspended('arcade', newRec, old).state, 'uncertain');
  // Written, but the read-back fails once: the old record is put back and that is confirmed.
  ({ s, st, old } = setup());
  s.f.readFailsAfterWrite = 1;
  assert.equal(st.saveSuspended('arcade', newRec, old).state, 'rolled-back');
  assert.equal(s.map.get(key), old, 'the previous run is back');
  // Written, and nothing can be read afterwards: uncertain (the slot may hold either).
  ({ s, st, old } = setup());
  s.f.readFailsAfterWrite = 99;
  assert.equal(st.saveSuspended('arcade', newRec, old).state, 'uncertain');
  // Silently dropped write: read-back shows the old one; put back (already there) and confirmed.
  ({ s, st, old } = setup());
  s.f.dropSet = true;
  assert.equal(st.saveSuspended('arcade', newRec, old).state, 'rolled-back');
  // Into an empty slot, unconfirmed: emptied again.
  ({ s, st } = setup());
  s.map.delete(key); s.f.readFailsAfterWrite = 1;
  assert.equal(st.saveSuspended('arcade', newRec, null).state, 'rolled-back');
  assert.equal(s.map.has(key), false);
  // Removal: confirmed, not done, or unknown.
  ({ s, st, old } = setup());
  s.f.dropRemove = true;
  assert.equal(st.removeSuspended('arcade', old).state, 'kept');
  ({ s, st, old } = setup());
  s.f.readFailsAfterWrite = 1;
  assert.equal(st.removeSuspended('arcade', old).state, 'uncertain', 'removed, but the read-back failed');
  ({ s, st, old } = setup());
  s.f.readFails = 1;
  assert.equal(st.removeSuspended('arcade', old).state, 'unavailable', 'not even read: nothing done');
  assert.equal(s.map.get(key), old);
});

// ---- slot operations: one lock, only the record shown -------------------------------------------------------
const deferred = () => { let release; const p = new Promise((r) => { release = r; }); return { p, release }; };
function slotSetup() {
  const s = flakyStore(), st = new Storage(s, data), lock = slotLock(null);
  const runs = [81, 82, 83].map((seed) => { const r = recordedRun({ seed }); for (let i = 0; i < 120; i++) r.step(); return r; });
  const recs = runs.map((r) => record(r)), texts = recs.map((x) => JSON.stringify(x));
  return { s, st, lock, runs, recs, texts, key: suspendKey('arcade'), base: { storage: st, lock, data, dataHash: DATA_HASH, mode: 'arcade' } };
}

test('resume: one lock, only the record shown; two resumptions of one run give one game', async () => {
  const { s, lock, texts, key, base } = slotSetup();
  s.map.set(key, texts[0]);
  const [a, b] = await Promise.all([resumeFromSlot({ ...base, presentedText: texts[0] }), resumeFromSlot({ ...base, presentedText: texts[0] })]);
  assert.deepEqual([a.state, b.state], ['resumed', 'none'], 'the second finds it gone');
  assert.equal(s.map.has(key), false);
  // A resume queued behind another operation, while the slot is replaced: it does not take the replacement.
  s.map.set(key, texts[0]);
  const hold = deferred();
  const holding = lock(() => hold.p);
  const queued = resumeFromSlot({ ...base, presentedText: texts[0] });
  s.map.set(key, texts[1]);                               // another tab replaced it meanwhile
  hold.release(); await holding;
  assert.equal((await queued).state, 'changed');
  assert.equal(s.map.get(key), texts[1], 'the replacement is untouched');
  // Not readable, not checkable: kept.
  s.map.set(key, '{oops');
  assert.equal((await resumeFromSlot({ ...base, presentedText: '{oops' })).state, 'invalid');
  assert.equal(s.map.get(key), '{oops');
});

test('discard: only the record shown, under the lock; with a replacement, a resume or a cancel', async () => {
  const { s, lock, texts, key, base } = slotSetup();
  s.map.set(key, texts[0]);
  // Replaced before the discard runs: nothing discarded.
  const hold = deferred(), holding = lock(() => hold.p);
  const queued = discardFromSlot({ ...base, presentedText: texts[0] });
  s.map.set(key, texts[1]);
  hold.release(); await holding;
  assert.equal((await queued).state, 'changed');
  assert.equal(s.map.get(key), texts[1]);
  // Discard and resume of the same run at once: exactly one of them acts.
  const [d, r] = await Promise.all([discardFromSlot({ ...base, presentedText: texts[1] }), resumeFromSlot({ ...base, presentedText: texts[1] })]);
  assert.deepEqual([d.state, r.state], ['removed', 'none']);
  s.map.set(key, texts[2]);
  const [r2, d2] = await Promise.all([resumeFromSlot({ ...base, presentedText: texts[2] }), discardFromSlot({ ...base, presentedText: texts[2] })]);
  assert.deepEqual([r2.state, d2.state], ['resumed', 'none']);
  // Cancel is simply not calling it: the slot is as it was (checked in the browser too).
  s.map.set(key, texts[0]);
  assert.equal(s.map.get(key), texts[0]);
  // Removal that cannot be confirmed: reported, never claimed.
  s.f.readFailsAfterWrite = 1;
  assert.equal((await discardFromSlot({ ...base, presentedText: texts[0] })).state, 'uncertain');
});

test('suspend: replaces only what the player agreed to replace; a replacement made meanwhile wins', async () => {
  const { s, lock, recs, texts, key, base } = slotSetup();
  assert.equal((await suspendToSlot({ ...base, record: recs[0], expectText: null })).state, 'stored');
  assert.equal(s.map.get(key), texts[0]);
  // The player agreed to replace run 0; another tab stored run 2 meanwhile: nothing is written.
  const hold = deferred(), holding = lock(() => hold.p);
  const queued = suspendToSlot({ ...base, record: recs[1], expectText: texts[0] });
  s.map.set(key, texts[2]);
  hold.release(); await holding;
  assert.equal((await queued).state, 'changed');
  assert.equal(s.map.get(key), texts[2]);
  // A record that would not rebuild is never written.
  const broken = sealRecord({ ...roundTrip(recs[1]), check: '0'.repeat(16) });
  assert.equal((await suspendToSlot({ ...base, record: broken, expectText: texts[2] })).state, 'unverified');
  assert.equal(s.map.get(key), texts[2]);
});

test('resume and suspend with storage that cannot confirm: never two playable copies', async () => {
  const { s, texts, recs, key, base } = slotSetup();
  // Removal not confirmed but the record could be put back: kept, not resumed.
  s.map.set(key, texts[0]);
  s.f.readFailsAfterWrite = 1;
  let r = await resumeFromSlot({ ...base, presentedText: texts[0] });
  s.f.readFailsAfterWrite = 0;
  assert.equal(r.state, 'kept');
  assert.equal(s.map.get(key), texts[0], 'still stored, so it can be resumed later');
  assert.equal(r.game, undefined, 'no game to play');
  // Neither the removal nor the put-back can be confirmed: not resumed (uncertain).
  s.f.readFailsAfterWrite = 99;
  r = await resumeFromSlot({ ...base, presentedText: texts[0] });
  s.f.readFailsAfterWrite = 0; s.f.readFails = 0;
  assert.equal(r.state, 'uncertain');
  assert.equal(r.game, undefined);
  // Suspend whose commit cannot be confirmed: reported as uncertain (the page then closes the live run).
  s.map.delete(key);
  s.f.readFailsAfterWrite = 99;
  const w = await suspendToSlot({ ...base, record: recs[1], expectText: null });
  s.f.readFailsAfterWrite = 0; s.f.readFails = 0;
  assert.equal(w.state, 'uncertain');
  // Quota: refused, and the stored run is confirmed unchanged.
  s.map.set(key, texts[0]);
  s.f.refuseSet = true;
  assert.equal((await suspendToSlot({ ...base, record: recs[1], expectText: texts[0] })).state, 'refused');
  s.f.refuseSet = false;
  assert.equal(s.map.get(key), texts[0]);
});

test('the rebuild runs in slices and reports its position; a long keyboard run stays small', () => {
  // As far as a bot run goes in 3000 steps without ending (suspend is refused once it ends).
  let n = 0;
  { const probe = recordedRun({ seed: 71 }); while (n < 3000) { probe.step(); if (probe.game.phase === 'over' || probe.game.phase === 'flyout') break; n++; } }
  const r = recordedRun({ seed: 71 });
  for (let i = 0; i < n; i++) r.step();
  const rec = roundTrip(record(r)), chk = checkRecord(rec, 'arcade', DATA_HASH), rb = rebuilder(data, chk.record, chk.steps);
  const positions = [];
  while (!rb.step(500)) positions.push(rb.position);
  assert.ok(positions.length >= Math.floor(chk.steps.length / 500) - 1 && positions.every((p, i) => p === (i + 1) * 500));
  assert.ok(rb.verify());
  // Size: a held-key run is mostly repeats.
  const held = Array.from({ length: 20000 }, (_, i) => [0, 0, 0, i % 400 < 300 ? 5 : 1]);
  assert.ok(JSON.stringify(encodeSteps(held)).length < 2000, 'twenty thousand steps of held keys in under 2 kB');
});
