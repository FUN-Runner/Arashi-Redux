// SPDX-License-Identifier: GPL-2.0-only
// Gamepad support (M4A), through the browser's Gamepad API only. Pure: it reads the snapshots that
// navigator.getGamepads() returns, so it can be tested with plain objects.
//
// Movement is digital, like the keyboard: past the dead zone the stick (or the D-pad) counts as
// holding "left" or "right", which the game turns into the same fixed step as a key (STPlayer.c,
// delta = SENSITIVITY). An analogue speed would be a new movement rule, so there is none.
// Buttons follow the "standard" mapping; fire, zap and pause can be rebound. A / B also accept and
// go back on the screens around the game. After a pause or a lost focus, anything still held is
// ignored until it is released, so nothing stale reaches the game. The same holds when the controller
// in use changes (another one takes over after it is unplugged, or a different one appears at its
// index): that is reported as 'replaced', so the page can pause as for a disconnect.
import { DEFAULT_PAD } from './bindings.mjs';

const CONTROLS = ['left', 'right', 'up', 'down', 'fire', 'zap', 'pause', 'accept', 'back'];

const pressed = (b) => !!b && (b.pressed || b.value > 0.5);

export class GamepadInput {
  constructor(config = DEFAULT_PAD) {
    this.configure(config);
    this.id = null;
    this.index = null;
    this.standard = true;
    this.prev = Object.fromEntries(CONTROLS.map((c) => [c, false]));
    this.blocked = new Set();
  }

  configure(config) {
    this.config = { ...DEFAULT_PAD, ...config, buttons: { ...DEFAULT_PAD.buttons, ...(config && config.buttons) } };
  }

  // Anything held now is ignored until it has been let go (pause, focus loss, resume).
  clear() {
    for (const c of CONTROLS) if (this.prev[c]) this.blocked.add(c);
  }

  // The pad to use: the one already in use if still there, else the first with the standard mapping,
  // else the first connected.
  pick(pads) {
    const list = Array.from(pads || []).filter((p) => p && p.connected !== false);
    return list.find((p) => p.index === this.index) || list.find((p) => p.mapping === 'standard') || list[0] || null;
  }

  // pads: navigator.getGamepads(). Returns { connected, event: 'connected' | 'disconnected' |
  // 'replaced' | null, held: { control: bool }, pressed: { control: bool } }; nothing is held while
  // disabled. A new controller (first, or replacing the one in use) has every control blocked until
  // released, and its earlier state is not compared with the old controller's.
  read(pads) {
    const pad = this.config.enabled ? this.pick(pads) : null;
    let event = null;
    if (pad && this.index === null) event = 'connected';
    else if (pad && (pad.index !== this.index || pad.id !== this.id)) event = 'replaced';
    else if (!pad && this.index !== null) event = 'disconnected';
    if (event === 'connected' || event === 'replaced') this.blocked = new Set(CONTROLS);
    this.index = pad ? pad.index : null;
    this.id = pad ? pad.id : null;
    this.standard = pad ? pad.mapping === 'standard' : true;
    const raw = Object.fromEntries(CONTROLS.map((c) => [c, false]));
    if (pad) {
      const b = pad.buttons || [], ax = pad.axes || [], dz = this.config.deadZone, k = this.config.buttons;
      raw.left = pressed(b[14]) || (ax[0] ?? 0) < -dz;
      raw.right = pressed(b[15]) || (ax[0] ?? 0) > dz;
      raw.up = pressed(b[12]) || (ax[1] ?? 0) < -dz;
      raw.down = pressed(b[13]) || (ax[1] ?? 0) > dz;
      raw.fire = pressed(b[k.fire]);
      raw.zap = pressed(b[k.zap]);
      raw.pause = pressed(b[k.pause]);
      raw.accept = pressed(b[0]);
      raw.back = pressed(b[1]);
    }
    const held = {}, edge = {};
    for (const c of CONTROLS) {
      if (this.blocked.has(c) && !raw[c]) this.blocked.delete(c);
      held[c] = raw[c] && !this.blocked.has(c);
      edge[c] = held[c] && !this.prev[c];
      this.prev[c] = raw[c];
    }
    return { connected: !!pad, event, held, pressed: edge };
  }
}
