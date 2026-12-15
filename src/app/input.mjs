// SPDX-License-Identifier: GPL-2.0-only
// Collects browser input between simulation steps. No DOM access here, so it can be tested in Node.
import { emptyInput } from '../core/game.mjs';

export const WHEEL_SUBSTEPS_PER_NOTCH = 8;   // one lane per wheel notch (browser addition)

export const DEFAULT_KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], fire: ['Space'], zap: ['KeyE'],
};

export class InputState {
  constructor(keys = DEFAULT_KEYS) { this.keys = keys; this.clear(); }

  // Drop everything held or pending. Called on pause, focus loss and resume.
  clear() {
    this.mx = 0; this.my = 0; this.wheel = 0;
    this.held = new Set();
    this.button = false; this.buttonDown = false; this.zap = false;
  }

  mouseMove(dx, dy) { this.mx += dx; this.my += dy; }
  wheelNotches(notches) { this.wheel += notches * WHEEL_SUBSTEPS_PER_NOTCH; }
  keyDown(code) {
    if (this.keys.zap.includes(code) && !this.held.has(code)) this.zap = true;
    this.held.add(code);
  }
  keyUp(code) { this.held.delete(code); }
  mouseDown(button) {
    if (button === 0) { this.button = true; this.buttonDown = true; }
    if (button === 2) this.zap = true;
  }
  mouseUp(button) { if (button === 0) this.button = false; }

  // The input record for one simulation step. Whole pixels and substeps go to the game; the
  // fractions stay here. Press events are delivered once.
  take() {
    const input = emptyInput(), any = (list) => list.some((code) => this.held.has(code));
    input.mx = Math.trunc(this.mx) + 0; this.mx -= input.mx;   // "+ 0" turns -0 into 0
    input.my = Math.trunc(this.my) + 0; this.my -= input.my;
    input.wheel = Math.trunc(this.wheel) + 0; this.wheel -= input.wheel;
    input.left = any(this.keys.left);
    input.right = any(this.keys.right);
    input.fire = any(this.keys.fire);
    input.button = this.button;
    input.buttonDown = this.buttonDown; this.buttonDown = false;
    input.zap = this.zap; this.zap = false;
    return input;
  }
}

// Turns wall-clock time into whole simulation steps. Time spent paused is never simulated,
// and a long stall is not replayed as a burst.
export class StepClock {
  constructor(stepMs, maxBacklogSteps = 4) {
    this.stepMs = stepMs;
    this.maxBacklogSteps = maxBacklogSteps;
    this.reset();
  }
  reset() { this.last = null; this.acc = 0; }
  advance(nowMs) {
    if (this.last === null) { this.last = nowMs; return 0; }
    this.acc += nowMs - this.last;
    this.last = nowMs;
    let steps = Math.floor(this.acc / this.stepMs);
    this.acc -= steps * this.stepMs;
    if (steps > this.maxBacklogSteps) steps = this.maxBacklogSteps;   // discard the rest
    return steps;
  }
}

// Compact input log for replays: one array per step.
export function packInput(i) {
  return [i.mx, i.my, i.wheel, (i.left ? 1 : 0) | (i.right ? 2 : 0) | (i.fire ? 4 : 0) | (i.button ? 8 : 0) | (i.buttonDown ? 16 : 0) | (i.zap ? 32 : 0)];
}
export function unpackInput(p) {
  const b = p[3];
  return { mx: p[0], my: p[1], wheel: p[2], left: !!(b & 1), right: !!(b & 2), fire: !!(b & 4), button: !!(b & 8), buttonDown: !!(b & 16), zap: !!(b & 32) };
}
