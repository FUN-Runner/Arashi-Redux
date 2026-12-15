import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultRecords, checkRecords, checkSettings, defaultSettings, controlDefaults } from '../src/shell/records.mjs';
import { Storage, MemoryStore, SETTINGS_KEY, PREVIOUS_SETTINGS_KEYS, LEGACY_SETTINGS_KEY, RECORDS_KEY } from '../src/app/storage.mjs';
const [V5_KEY, V4_KEY, V3_KEY, V2_KEY] = PREVIOUS_SETTINGS_KEYS;
import { data } from './helpers.mjs';

test('defaults are the shipped tables and saved games', () => {
  const d = defaultRecords(data);
  assert.equal(d.scores.arcade.length, 51);
  assert.deepEqual(d.scores.arcade[1], { score: 30000, name: '------' });
  assert.deepEqual(d.saved.practice, data.savedGames.practice);
});

test('records: valid ones pass; each bad part falls back on its own and is reported', () => {
  const good = defaultRecords(data);
  assert.deepEqual(checkRecords(good, data), { records: good, problems: [] });
  const bad = JSON.parse(JSON.stringify(good));
  bad.scores.arcade[3].score = -5;
  bad.saved.practice.restart = 0;
  const r = checkRecords(bad, data);
  assert.deepEqual(r.records.scores.arcade, good.scores.arcade);
  assert.deepEqual(r.records.scores.practice, good.scores.practice);
  assert.deepEqual(r.records.saved.practice, data.savedGames.practice);
  assert.deepEqual(r.problems, ['scores.arcade: invalid, defaults used', 'saved.practice: invalid, default used']);
  for (const junk of [null, undefined, 42, 'x', { version: 99 }, { version: 1, scores: [] }]) {
    const c = checkRecords(junk, data);
    assert.deepEqual(c.records.scores, good.scores, JSON.stringify(junk));
  }
  const short = JSON.parse(JSON.stringify(good));
  short.scores.arcade[4].name = 'AB';
  assert.equal(checkRecords(short, data).records.scores.arcade[4].name, 'AB    ', 'short names are padded');
});

const AUDIO_DEFAULTS = { masterVolume: 70, sfxVolume: 100, muted: false, loudSounds: true, audioMixing: 'classic', soundSet: 'original' };
const VISUAL_DEFAULTS = { look: 'classic', background: 'dynamic', glow: 40, thickness: 125, particles: 40, trails: 0, reduceFlashing: 'auto', titleTreatment: 'outline', explicit: [] };
const CONTROLS = controlDefaults();

test('settings: versions 1 to 5 migrate to 6 (display defaults, control defaults; old reverse box sets both reversals); unknown values fall back', () => {
  const v1 = { mouseMode: 'left-clockwise', sensitivity: 7, reverseKeys: true };
  const m = checkSettings(v1);
  assert.equal(m.migrated, true);
  assert.deepEqual(m.settings, { version: 6, mouseMode: 'left-clockwise', sensitivity: 7, reverseKeys: true, restart: 0, showFuseScores: true, ...AUDIO_DEFAULTS, ...VISUAL_DEFAULTS, ...CONTROLS, reverseWheel: true });
  const v2 = { version: 2, mouseMode: 'directional', sensitivity: 4, reverseKeys: false, restart: 1, showFuseScores: false };
  const m2 = checkSettings(v2);
  assert.deepEqual(m2.settings, { ...v2, version: 6, ...AUDIO_DEFAULTS, ...VISUAL_DEFAULTS, ...CONTROLS });
  assert.deepEqual(m2.problems, []);
  const v3 = { version: 3, mouseMode: 'up-clockwise', sensitivity: 2, reverseKeys: false, restart: 1, showFuseScores: false, masterVolume: 35, sfxVolume: 0, muted: true, loudSounds: false, audioMixing: 'layered', soundSet: 'authored' };
  assert.deepEqual(checkSettings(v3).settings, { ...v3, version: 6, ...VISUAL_DEFAULTS, ...CONTROLS }, 'sound settings kept, display and control defaults added');
  const v5 = { ...v3, version: 5, ...VISUAL_DEFAULTS, background: 'black', explicit: ['background'], reverseKeys: true };
  assert.deepEqual(checkSettings(v5).settings, { ...v5, version: 6, ...CONTROLS, reverseWheel: true }, 'v5: display choices kept, controls added');
  const bad = checkSettings({ version: 6, mouseMode: 'sideways', sensitivity: 5, restart: 3, showFuseScores: 'yes', masterVolume: 101, sfxVolume: 2.5, muted: 'no', loudSounds: 1, audioMixing: 'stereo', soundSet: 'mp3',
    look: 'neon', background: 'stars', glow: 101, thickness: 40, particles: -1, trails: 61, reduceFlashing: 'sometimes', titleTreatment: 'comic',
    explicit: ['look', 'background', 'glow', 'thickness', 'particles', 'trails', 'reduceFlashing', 'titleTreatment', 'nonsense', 'look'],
    controlPreset: 'qwerty', keys: { right: ['Escape'], left: [], fire: [], zap: [], pause: [] }, mouseButtons: { 0: 'jump', 1: 'fire', 2: 'zap' },
    pad: { enabled: true, deadZone: 2, buttons: { fire: 0, zap: 0, pause: 9 } }, wheel: 'yes', reverseWheel: 0, autoResume: null, hudInfo: 1, autofire: 'turbo', progression: 'forever' });
  assert.deepEqual(bad.settings, defaultSettings());
  assert.equal(bad.problems.length, 28);
  assert.deepEqual(checkSettings({ version: 9 }).settings, defaultSettings());
  assert.deepEqual(defaultSettings(), { version: 6, mouseMode: 'right-clockwise', sensitivity: 4, reverseKeys: false, restart: 0, showFuseScores: true, ...AUDIO_DEFAULTS, ...VISUAL_DEFAULTS, ...CONTROLS });
  assert.deepEqual([CONTROLS.controlPreset, CONTROLS.autofire, CONTROLS.progression, CONTROLS.autoResume, CONTROLS.hudInfo, CONTROLS.wheel], ['modern', 'off', 'saved', false, false, true]);
});

test('settings: display choices the player made are kept; everything else follows the current defaults', () => {
  // M3C review candidate (v4) saved every value: only values differing from its defaults count as chosen.
  const v4 = { version: 4, mouseMode: 'right-clockwise', sensitivity: 4, reverseKeys: false, restart: 0, showFuseScores: true, ...AUDIO_DEFAULTS,
    look: 'redux', background: 'black', glow: 50, thickness: 200, particles: 40, trails: 0, reduceFlashing: 'on', titleTreatment: 'classic' };
  delete v4.explicit;
  const m = checkSettings(v4).settings;
  assert.deepEqual(m.explicit, ['look', 'thickness', 'reduceFlashing']);
  assert.deepEqual([m.look, m.thickness, m.reduceFlashing], ['redux', 200, 'on'], 'chosen values kept');
  assert.deepEqual([m.background, m.glow, m.titleTreatment], ['dynamic', 40, 'outline'], 'values equal to the old defaults take the new defaults');
  // v5: a stored value that was not chosen is replaced by the current default.
  const v5 = { ...defaultSettings(), background: 'black', titleTreatment: 'classic', glow: 90, explicit: ['background', 'titleTreatment'] };
  const k = checkSettings(v5).settings;
  assert.deepEqual([k.background, k.titleTreatment, k.glow], ['black', 'classic', 40]);
  assert.deepEqual(k.explicit, ['background', 'titleTreatment']);
  assert.deepEqual(checkSettings(k).settings, k, 'stable once loaded');
});

test('storage: round trip, legacy key migrated and removed, corrupt text kept aside', () => {
  const store = new MemoryStore(), s = new Storage(store, data);
  store.setItem(LEGACY_SETTINGS_KEY, JSON.stringify({ mouseMode: 'directional', sensitivity: 3, reverseKeys: false }));
  const settings = s.loadSettings();
  assert.equal(settings.mouseMode, 'directional');
  assert.equal(store.getItem(LEGACY_SETTINGS_KEY), null);
  assert.equal(JSON.parse(store.getItem(SETTINGS_KEY)).version, 6);
  const rec = s.loadRecords();
  rec.scores.arcade[1] = { score: 99999, name: 'ABCDE ' };
  assert.ok(s.saveRecords(rec));
  assert.deepEqual(new Storage(store, data).loadRecords().scores.arcade[1], { score: 99999, name: 'ABCDE ' });
  store.setItem(RECORDS_KEY, '{not json');
  const t = new Storage(store, data), again = t.loadRecords();
  assert.deepEqual(again, defaultRecords(data));
  assert.equal(store.getItem(RECORDS_KEY + '.corrupt'), '{not json');
  assert.ok(t.problems.some((p) => /unreadable/.test(p)));
});

test('storage: v5, v4, v3 and v2 settings carry over to v6, newest first, and stay for older builds', () => {
  const store = new MemoryStore();
  const v2 = { version: 2, mouseMode: 'up-clockwise', sensitivity: 2, reverseKeys: true, restart: 1, showFuseScores: false };
  store.setItem(V2_KEY, JSON.stringify(v2));
  const settings = new Storage(store, data).loadSettings();
  assert.deepEqual(settings, { ...v2, version: 6, ...AUDIO_DEFAULTS, ...VISUAL_DEFAULTS, ...CONTROLS, reverseWheel: true });
  assert.deepEqual(JSON.parse(store.getItem(SETTINGS_KEY)), settings);
  assert.deepEqual(JSON.parse(store.getItem(V2_KEY)), v2, 'left untouched');
  const fresh = new MemoryStore();
  const v3 = { ...v2, version: 3, ...AUDIO_DEFAULTS, masterVolume: 20 };
  delete v3.explicit;
  const v4 = { ...v3, version: 4, look: 'redux', background: 'black', glow: 50, thickness: 150, particles: 40, trails: 0, reduceFlashing: 'auto', titleTreatment: 'classic' };
  fresh.setItem(V4_KEY, JSON.stringify(v4));
  fresh.setItem(V3_KEY, JSON.stringify(v3));
  const loaded = new Storage(fresh, data).loadSettings();
  assert.deepEqual([loaded.masterVolume, loaded.look, loaded.background], [20, 'redux', 'dynamic'], 'the v4 record is used: its choice kept, its defaults renewed');
  assert.deepEqual(JSON.parse(fresh.getItem(V4_KEY)), v4, 'the candidate build keeps its own v4 record');
  assert.deepEqual(JSON.parse(fresh.getItem(V3_KEY)), v3, 'the preview build keeps its own v3 record');
  fresh.setItem(SETTINGS_KEY, '{broken');
  const s = new Storage(fresh, data);
  assert.equal(s.loadSettings().look, 'redux', 'unreadable v6: falls back to the v4 record');
  assert.equal(fresh.getItem(SETTINGS_KEY + '.corrupt'), '{broken');
});

test('storage: a store that refuses writes does not break anything', () => {
  const store = { getItem: () => null, setItem: () => { throw Error('quota'); }, removeItem: () => {} };
  const s = new Storage(store, data);
  assert.deepEqual(s.loadSettings(), defaultSettings());
  assert.equal(s.saveRecords(s.loadRecords()), false);
});
