import test from 'node:test';
import assert from 'node:assert/strict';
import { VARandomGenerator } from '../src/core/rng.mjs';
import { createGrid, fieldLines, fieldRideLines, ANGLES, DEPTH, ZOOMDEPTH, SINS, COSINS } from '../src/core/grid.mjs';
import { fitShape, project } from '../research/geometry-core.mjs';
import { data } from './helpers.mjs';

test('VARandom is the 16807 Lehmer generator', () => {
  const r = new VARandomGenerator(1);
  assert.deepEqual([r.advance(), r.advance(), r.advance(), r.advance()], [16807, 282475249, 1622650073, 984943658]);
  for (let i = 4; i < 10000; i++) r.advance();
  assert.equal(r.seed, 1043618065, 'the standard check value after 10000 steps');
  const s = new VARandomGenerator(1);
  assert.equal(s.random(), (16807 << 16) >> 16);
  assert.equal(s.posRandom(), 282475249 & 0xffff);
  assert.equal(new VARandomGenerator(0).seed, 1, 'seed 0 would lock the generator');
});

test('trig tables are the truncated originals', () => {
  assert.equal(SINS.length, ANGLES);
  assert.deepEqual([SINS[0], SINS[30], COSINS[0], COSINS[60], SINS[90]], [0, 256, 256, -256, -256]);
  assert.deepEqual([SINS[10], COSINS[10]], [Math.trunc(Math.sin(Math.PI / 6) * 256), Math.trunc(Math.cos(Math.PI / 6) * 256)]);
});

test('every shape projects exactly like the validated M0 geometry core', () => {
  let points = 0;
  for (const [id, s] of Object.entries(data.shapes)) {
    const g = createGrid(s);
    const w = fitShape({ angleDeltas: s.ang, xOffset: s.xoff, yOffset: s.yoff, wrapFlag: s.wraps, segments: s.ang.length }, 640, 480);
    for (let i = 0; i <= g.numsegs; i++) for (const d of [0, 1, 60, 119, 120]) {
      assert.deepEqual([g.x[i][d], g.y[i][d]], project(w, i, d), `shape ${id} vertex ${i} depth ${d}`);
      points++;
    }
  }
  assert.equal(points, 3190);
});

test('closed and open rims', () => {
  for (let id = 1; id <= 16; id++) {
    const s = data.shapes[id], g = createGrid(s), n = g.numsegs;
    if (s.wraps) {
      assert.deepEqual([g.x[n][0], g.y[n][0]], [g.x[0][0], g.y[0][0]], 'closed shape ' + id + ' ends where it starts');
      assert.equal(fieldLines(g).length / 4, n * 3);
      assert.ok(g.prevSeg[0] >= 0 && g.nextSeg[n] >= 0);
    } else {
      assert.notDeepEqual([g.x[n][0], g.y[n][0]], [g.x[0][0], g.y[0][0]], 'open shape ' + id);
      assert.equal(fieldLines(g).length / 4, n * 3 + 1, 'one more lane border on an open field');
      assert.deepEqual([g.prevSeg[0], g.nextSeg[n]], [-999, -999], 'no neighbour beyond the ends');
      assert.ok(g.laneSel[0].every((l) => l === 0) && g.laneSel[n].every((l) => l === n - 1));
    }
    for (let i = 0; i <= n; i++) for (let a = 0; a < ANGLES; a++) assert.ok(g.laneSel[i][a] >= 0 && g.laneSel[i][a] < n, `lane table ${id}/${i}/${a}`);
    assert.equal(fieldRideLines(g, 0).length / 4, n + 1 + 2 * n);
    for (let i = 0; i < n; i++) for (const d of [ZOOMDEPTH + 1, 0, DEPTH]) assert.ok(Number.isInteger(g.xc[i][d]) && Number.isInteger(g.yc[i][d]));
    for (let i = 0; i <= g.starsegs; i++) assert.ok(Number.isInteger(g.starx[i][0]) && Number.isInteger(g.stary[i][1]));
  }
  assert.deepEqual(Object.keys(data.shapes).filter((id) => id <= 16 && !data.shapes[id].wraps).map(Number), [8, 9, 10, 11, 14, 15]);
});
