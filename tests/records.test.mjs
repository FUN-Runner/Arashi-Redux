import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultRecords, checkRecords, checkSettings, defaultSettings } from '../src/shell/records.mjs';
import { Storage, MemoryStore, SETTINGS_KEY, LEGACY_SETTINGS_KEY, RECORDS_KEY } from '../src/app/storage.mjs';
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

test('settings: version 1 (M2A controls) migrates; unknown values fall back', () => {
  const v1 = { mouseMode: 'left-clockwise', sensitivity: 7, reverseKeys: true };
  const m = checkSettings(v1);
  assert.equal(m.migrated, true);
  assert.deepEqual(m.settings, { version: 2, mouseMode: 'left-clockwise', sensitivity: 7, reverseKeys: true, restart: 0, showFuseScores: true });
  const v2 = { ...defaultSettings(), restart: 1, showFuseScores: false };
  assert.deepEqual(checkSettings(v2).settings, v2);
  const bad = checkSettings({ version: 2, mouseMode: 'sideways', sensitivity: 5, restart: 3, showFuseScores: 'yes' });
  assert.deepEqual(bad.settings, defaultSettings());
  assert.equal(bad.problems.length, 4);
  assert.deepEqual(checkSettings({ version: 9 }).settings, defaultSettings());
});

test('storage: round trip, legacy key migrated and removed, corrupt text kept aside', () => {
  const store = new MemoryStore(), s = new Storage(store, data);
  store.setItem(LEGACY_SETTINGS_KEY, JSON.stringify({ mouseMode: 'directional', sensitivity: 3, reverseKeys: false }));
  const settings = s.loadSettings();
  assert.equal(settings.mouseMode, 'directional');
  assert.equal(store.getItem(LEGACY_SETTINGS_KEY), null);
  assert.equal(JSON.parse(store.getItem(SETTINGS_KEY)).version, 2);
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

test('storage: a store that refuses writes does not break anything', () => {
  const store = { getItem: () => null, setItem: () => { throw Error('quota'); }, removeItem: () => {} };
  const s = new Storage(store, data);
  assert.deepEqual(s.loadSettings(), defaultSettings());
  assert.equal(s.saveRecords(s.loadRecords()), false);
});
