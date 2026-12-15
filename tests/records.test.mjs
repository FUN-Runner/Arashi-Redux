import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultRecords, checkRecords, checkSettings, defaultSettings } from '../src/shell/records.mjs';
import { Storage, MemoryStore, SETTINGS_KEY, PREVIOUS_SETTINGS_KEYS, LEGACY_SETTINGS_KEY, RECORDS_KEY } from '../src/app/storage.mjs';
const [V3_KEY, V2_KEY] = PREVIOUS_SETTINGS_KEYS;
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
const VISUAL_DEFAULTS = { look: 'classic', background: 'black', glow: 50, thickness: 150, particles: 40, trails: 0, reduceFlashing: 'auto', titleTreatment: 'classic' };

test('settings: versions 1, 2 and 3 migrate to 4 (sound on, the original look); unknown values fall back', () => {
  const v1 = { mouseMode: 'left-clockwise', sensitivity: 7, reverseKeys: true };
  const m = checkSettings(v1);
  assert.equal(m.migrated, true);
  assert.deepEqual(m.settings, { version: 4, mouseMode: 'left-clockwise', sensitivity: 7, reverseKeys: true, restart: 0, showFuseScores: true, ...AUDIO_DEFAULTS, ...VISUAL_DEFAULTS });
  const v2 = { version: 2, mouseMode: 'directional', sensitivity: 4, reverseKeys: false, restart: 1, showFuseScores: false };
  const m2 = checkSettings(v2);
  assert.equal(m2.migrated, true);
  assert.deepEqual(m2.settings, { ...v2, version: 4, ...AUDIO_DEFAULTS, ...VISUAL_DEFAULTS });
  assert.deepEqual(m2.problems, []);
  const v3 = { version: 3, mouseMode: 'up-clockwise', sensitivity: 2, reverseKeys: false, restart: 1, showFuseScores: false, masterVolume: 35, sfxVolume: 0, muted: true, loudSounds: false, audioMixing: 'layered', soundSet: 'authored' };
  const m3 = checkSettings(v3);
  assert.equal(m3.migrated, true);
  assert.deepEqual(m3.settings, { ...v3, version: 4, ...VISUAL_DEFAULTS }, 'sound settings kept, display defaults added');
  const v4 = { ...v3, version: 4, look: 'redux', background: 'dynamic', glow: 0, thickness: 300, particles: 100, trails: 60, reduceFlashing: 'on', titleTreatment: 'outline' };
  assert.deepEqual(checkSettings(v4).settings, v4);
  const bad = checkSettings({ version: 4, mouseMode: 'sideways', sensitivity: 5, restart: 3, showFuseScores: 'yes', masterVolume: 101, sfxVolume: 2.5, muted: 'no', loudSounds: 1, audioMixing: 'stereo', soundSet: 'mp3',
    look: 'neon', background: 'stars', glow: 101, thickness: 40, particles: -1, trails: 61, reduceFlashing: 'sometimes', titleTreatment: 'comic' });
  assert.deepEqual(bad.settings, defaultSettings());
  assert.equal(bad.problems.length, 18);
  assert.deepEqual(checkSettings({ version: 9 }).settings, defaultSettings());
  assert.deepEqual(defaultSettings(), { version: 4, mouseMode: 'right-clockwise', sensitivity: 4, reverseKeys: false, restart: 0, showFuseScores: true, ...AUDIO_DEFAULTS, ...VISUAL_DEFAULTS });
});

test('storage: round trip, legacy key migrated and removed, corrupt text kept aside', () => {
  const store = new MemoryStore(), s = new Storage(store, data);
  store.setItem(LEGACY_SETTINGS_KEY, JSON.stringify({ mouseMode: 'directional', sensitivity: 3, reverseKeys: false }));
  const settings = s.loadSettings();
  assert.equal(settings.mouseMode, 'directional');
  assert.equal(store.getItem(LEGACY_SETTINGS_KEY), null);
  assert.equal(JSON.parse(store.getItem(SETTINGS_KEY)).version, 4);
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

test('storage: M3B (v3 key) and M3A (v2 key) settings carry over to v4 and stay for older builds', () => {
  const store = new MemoryStore();
  const v2 = { version: 2, mouseMode: 'up-clockwise', sensitivity: 2, reverseKeys: true, restart: 1, showFuseScores: false };
  store.setItem(V2_KEY, JSON.stringify(v2));
  const settings = new Storage(store, data).loadSettings();
  assert.deepEqual(settings, { ...v2, version: 4, ...AUDIO_DEFAULTS, ...VISUAL_DEFAULTS });
  assert.deepEqual(JSON.parse(store.getItem(SETTINGS_KEY)), settings);
  assert.deepEqual(JSON.parse(store.getItem(V2_KEY)), v2, 'left untouched');
  const fresh = new MemoryStore();
  const v3 = { ...v2, version: 3, ...AUDIO_DEFAULTS, masterVolume: 20 };
  fresh.setItem(V3_KEY, JSON.stringify(v3));
  fresh.setItem(V2_KEY, JSON.stringify(v2));
  assert.equal(new Storage(fresh, data).loadSettings().masterVolume, 20, 'the newest older record is used');
  assert.deepEqual(JSON.parse(fresh.getItem(V3_KEY)), v3, 'the preview build keeps its own v3 record');
  fresh.setItem(SETTINGS_KEY, JSON.stringify({ ...JSON.parse(fresh.getItem(SETTINGS_KEY)), look: 'redux' }));
  assert.equal(new Storage(fresh, data).loadSettings().look, 'redux', 'the v4 record wins once it exists');
  fresh.setItem(SETTINGS_KEY, '{broken');
  const s = new Storage(fresh, data);
  assert.equal(s.loadSettings().masterVolume, 20, 'unreadable v4: falls back to the v3 record');
  assert.equal(fresh.getItem(SETTINGS_KEY + '.corrupt'), '{broken');
});

test('storage: a store that refuses writes does not break anything', () => {
  const store = { getItem: () => null, setItem: () => { throw Error('quota'); }, removeItem: () => {} };
  const s = new Storage(store, data);
  assert.deepEqual(s.loadSettings(), defaultSettings());
  assert.equal(s.saveRecords(s.loadRecords()), false);
});
