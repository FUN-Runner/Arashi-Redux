// SPDX-License-Identifier: GPL-2.0-only
// Which sound plays where: the channel rules of the STORM Sound Kit (SoundKit.c PlayA, PlayB),
// Copyright (c) 1990-1991 Juri Munkki (MIT). Pure and deterministic: time is passed in, in seconds of
// game time, so the same calls always give the same result. The Web Audio side only carries it out.
//
// Classic (the original): two channels, A and B. A call takes its channel when its priority is at
// least the channel's priority, or the channel is idle; it then cuts whatever was playing there.
// Otherwise it borrows the other channel if that one is idle, at priority 0; otherwise it is dropped.
// Both channels are mixed at half level each, so a sound on both channels at once is twice as loud
// ("loud sounds"; the option "No Loud Sounds" leaves out the second call).
//
// Layered (not in the original; an option): every call gets its own voice, up to eight; priorities
// are ignored and the oldest voice gives way.

import { originalSeconds } from './sounds.mjs';

export const MIXING_MODES = ['classic', 'layered'];
const LAYERED_VOICES = 8;
const TRACE_LENGTH = 400;

export class SoundKit {
  constructor({ mode = 'classic', duration = originalSeconds } = {}) {
    this.mode = MIXING_MODES.includes(mode) ? mode : 'classic';
    this.duration = duration;
    this.trace = [];
    this.reset();
  }

  // Silence: every channel idle (used on pause, resume and when a screen ends).
  reset() {
    this.channels = { A: { id: null, priority: 0, end: 0 }, B: { id: null, priority: 0, end: 0 } };
    this.voices = [];
    this.serial = 0;
  }

  busy(name, now) { const c = this.channels[name]; return c.id !== null && c.end > now; }

  // call: { channel, id, priority, loud }. Returns what to do: { voice, id, start, end } or null.
  play(call, now, { loudSounds = true } = {}) {
    let action = null, result;
    if (call.loud && !loudSounds) result = 'skipped (No Loud Sounds)';
    else if (this.mode === 'layered') {
      if (this.voices.length >= LAYERED_VOICES) this.voices.shift();
      const voice = 'L' + (this.serial++ % LAYERED_VOICES);
      this.voices = this.voices.filter((v) => v !== voice);
      this.voices.push(voice);
      action = { voice, id: call.id, start: now, end: now + this.duration(call.id) };
      result = voice;
    } else {
      const own = call.channel, other = own === 'A' ? 'B' : 'A';
      let use = null, priority = call.priority;
      if (call.priority >= this.channels[own].priority || !this.busy(own, now)) use = own;
      else if (!this.busy(other, now)) { use = other; priority = 0; }
      if (use) {
        const end = now + this.duration(call.id);
        this.channels[use] = { id: call.id, priority, end };
        action = { voice: use, id: call.id, start: now, end };
        result = use === own ? use : use + ' (borrowed, priority 0)';
      } else result = 'dropped';
    }
    this.trace.push({ t: Math.round(now * 1000) / 1000, call: call.channel + call.priority + (call.loud ? '!' : '') + ' ' + call.id, result });
    if (this.trace.length > TRACE_LENGTH) this.trace.shift();
    return action;
  }
}
