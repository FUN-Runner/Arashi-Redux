import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { extractGameData, extractSounds, serialize, PROVENANCE } from '../tools/extract-game-data.mjs';
import { data } from './helpers.mjs';

const inventory = JSON.parse(readFileSync(new URL('../research/arashi-resource-inventory.json', import.meta.url), 'utf8'));

test('game data agrees with the M0 resource inventory', () => {
  assert.equal(data.provenance.revision, inventory.provenance.revision);
  assert.equal(data.provenance.blob, inventory.provenance.blob);
  assert.equal(Object.keys(data.shapes).length, 35);
  for (const s of inventory.shapes) {
    const d = data.shapes[s.id];
    assert.deepEqual(d.ang, s.angleDeltas, 'angles of shape ' + s.id);
    assert.deepEqual([d.wraps, d.xoff, d.yoff, d.seglen], [s.wrapFlag, s.xOffset, s.yOffset, s.segmentLength], 'header of shape ' + s.id);
  }
  for (const p of inventory.palettes) assert.deepEqual(data.palettes[p.id], p.entries.map((e) => e.rgb16), 'palette ' + p.id);
});

test('explosion tables and script text have the original structure', () => {
  // Explosion.c: (level + 1) * 10 fragments, shrinking by one per frame to a quarter.
  assert.deepEqual(data.explosions.map((f) => f.length), [8, 15, 23, 30]);
  data.explosions.forEach((frames, lvl) => frames.forEach((frame, i) => assert.equal(frame.length / 2, (lvl + 1) * 10 - i)));
  assert.equal(data.prescript.length, 3650);
  assert.equal(data.script.length, 2406);
  assert.ok(data.prescript.includes('\r') && !data.prescript.includes('\n'), 'original CR line ends kept');
});

// Byte-for-byte re-extraction needs the pinned upstream clone:
//   ARASHI_UPSTREAM=/path/to/pulkomandy-Arashi node --test tests/
test('re-extraction from the pinned upstream is byte-identical', { skip: !process.env.ARASHI_UPSTREAM && 'set ARASHI_UPSTREAM to the pinned upstream clone to run this' }, () => {
  const file = process.env.ARASHI_UPSTREAM + '/' + PROVENANCE.path;
  assert.ok(existsSync(file), 'missing ' + file);
  const fresh = serialize(extractGameData(readFileSync(file)));
  assert.equal(fresh, readFileSync(new URL('../src/data/arashi-data.json', import.meta.url), 'utf8'));
});

test('re-extraction of the original sounds (SKIT 1001/1002) is byte-identical', { skip: !process.env.ARASHI_UPSTREAM && 'set ARASHI_UPSTREAM to the pinned upstream clone to run this' }, () => {
  const fresh = serialize(extractSounds(readFileSync(process.env.ARASHI_UPSTREAM + '/' + PROVENANCE.path)));
  assert.equal(fresh, readFileSync(new URL('../src/data/arashi-sounds.json', import.meta.url), 'utf8'));
});
