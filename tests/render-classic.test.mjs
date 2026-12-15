import test from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../src/render/canvas.mjs';
import { render as frozenRender } from './fixtures/classic-canvas-m3b.mjs';
import { SCENES } from '../src/lab/scenes.mjs';
import { data } from './helpers.mjs';
import { recordingContext } from './render-helpers.mjs';

// Every canvas call of the live Classic renderer, for every lab scene at two sizes, must equal the
// calls of the M3B renderer (a frozen copy in tests/fixtures).
test('Classic rendering is unchanged: identical canvas calls to the M3B renderer for every scene', () => {
  for (const [name, scene] of Object.entries(SCENES)) {
    for (const [w, h] of [[640, 480], [1280, 960], [1100, 700]]) {
      const a = recordingContext(w, h), b = recordingContext(w, h);
      render(a, scene.make(data));
      frozenRender(b, scene.make(data));
      assert.ok(a.log.length > 20, name);
      assert.deepEqual(a.log, b.log, `${name} at ${w}x${h}`);
    }
  }
});
