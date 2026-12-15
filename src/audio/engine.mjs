// SPDX-License-Identifier: GPL-2.0-only
// The browser side of sound: Web Audio, volume, mute, unlock on a user gesture, pause and resume.
// It only receives the sound calls each step produced and never touches the game: the simulation,
// its random numbers and its replays are the same with sound on, off or unavailable.
//
// Graph: one source per voice -> voice gain (0.5: the original pre-halves each channel) -> effects
// gain (effects volume) -> master gain (master volume, mute) -> speakers.
// A browser without Web Audio, or one that refuses to start it, simply stays silent.

import { SoundKit } from './channels.mjs';
import { SYNTH_RATE, renderSound } from './synth.mjs';

const VOICE_LEVEL = 0.5;

function defaultContext() {
  const Ctx = typeof globalThis.AudioContext === 'function' ? globalThis.AudioContext
    : typeof globalThis.webkitAudioContext === 'function' ? globalThis.webkitAudioContext : null;
  return Ctx ? () => new Ctx() : null;
}

export class AudioEngine {
  // createContext: () => AudioContext, or null when there is none (tests pass a fake).
  // sounds: id -> Float32Array at SYNTH_RATE, 11127.27 Hz: the original recordings
  // (originals.mjs) or the authored effects (synth.mjs, the default here).
  constructor({ createContext = defaultContext(), sounds = renderSound, settings = {} } = {}) {
    this.createContext = createContext;
    this.sounds = sounds;
    this.ctx = null;
    this.state = createContext ? 'locked' : 'unavailable';   // locked until a user gesture starts it
    this.kit = new SoundKit();
    this.sources = {};
    this.buffers = new Map();
    this.played = 0;
    this.apply(settings);
  }

  apply(settings) {
    this.settings = {
      masterVolume: settings.masterVolume ?? 70, sfxVolume: settings.sfxVolume ?? 100, muted: !!settings.muted,
      loudSounds: settings.loudSounds ?? true, audioMixing: settings.audioMixing || 'classic',
    };
    if (this.kit.mode !== this.settings.audioMixing) { this.stopAll(); this.kit = new SoundKit({ mode: this.settings.audioMixing }); }
    this.setGains();
  }

  setGains() {
    if (!this.master) return;
    const s = this.settings, t = this.ctx.currentTime;
    this.master.gain.setValueAtTime(s.muted ? 0 : s.masterVolume / 100, t);
    this.effects.gain.setValueAtTime(s.sfxVolume / 100, t);
  }

  // Call from a user gesture (click, key). Creates the context the first time and starts it.
  unlock() {
    if (this.state === 'unavailable' || this.state === 'failed') return;
    if (this.ctx && this.state === 'running' && this.ctx.state === 'running') return;
    try {
      if (!this.ctx) {
        this.ctx = this.createContext();
        this.master = this.ctx.createGain();
        this.effects = this.ctx.createGain();
        this.effects.connect(this.master);
        this.master.connect(this.ctx.destination);
        this.setGains();
      }
      const p = this.ctx.resume && this.ctx.resume();
      this.state = this.ctx.state === 'running' ? 'running' : 'starting';
      if (p && p.then) p.then(() => { if (this.state === 'starting') this.state = 'running'; }, () => { this.state = 'locked'; });
    } catch (e) {
      this.state = 'failed';
      this.ctx = null;
    }
  }

  // Pause, hidden tab, lost focus: stop every sound now and suspend the context. Nothing is queued
  // meanwhile, so nothing plays late when the game resumes.
  suspend() {
    this.stopAll();
    this.kit.reset();
    if (this.ctx && this.ctx.state === 'running') {
      try { const p = this.ctx.suspend(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }   // rejects if the page is leaving
    }
    if (this.state === 'running' || this.state === 'starting') this.state = 'suspended';
  }

  resume() {
    this.stopAll();
    this.kit.reset();
    if (this.ctx) this.unlock();
  }

  stopAll() {
    for (const k of Object.keys(this.sources)) this.stopVoice(k);
  }

  stopVoice(voice) {
    const src = this.sources[voice];
    if (!src) return;
    try { src.stop(); } catch { /* already ended */ }
    try { src.disconnect(); } catch { /* ignore */ }
    delete this.sources[voice];
  }

  buffer(id) {
    if (this.buffers.has(id)) return this.buffers.get(id);
    const data = this.sounds(id);
    let buf = null;
    if (data && data.length) {
      buf = this.ctx.createBuffer(1, data.length, SYNTH_RATE);
      if (buf.copyToChannel) buf.copyToChannel(data, 0); else buf.getChannelData(0).set(data);
    }
    this.buffers.set(id, buf);
    return buf;
  }

  // calls: the sound calls of one step; now: game time in seconds (from the step clock).
  // The channel decisions are made even while silent, so they never depend on the browser.
  handle(calls, now) {
    if (!calls || !calls.length) return;
    for (const call of calls) {
      const action = this.kit.play(call, now, { loudSounds: this.settings.loudSounds });
      if (!action || !this.ctx || (this.state !== 'running' && this.state !== 'starting')) continue;
      if (this.settings.muted || this.settings.masterVolume === 0 || this.settings.sfxVolume === 0) continue;
      try {
        const buf = this.buffer(action.id);
        if (!buf) continue;
        this.stopVoice(action.voice);
        const src = this.ctx.createBufferSource(), level = this.ctx.createGain();
        src.buffer = buf;
        level.gain.value = VOICE_LEVEL;
        src.connect(level);
        level.connect(this.effects);
        src.onended = () => { if (this.sources[action.voice] === src) delete this.sources[action.voice]; try { level.disconnect(); } catch { /* ignore */ } };
        src.start();
        this.sources[action.voice] = src;
        this.played++;
      } catch (e) {
        this.state = 'failed';
      }
    }
  }

  // For the sound check on the page: play one effect on its own, ignoring the channel rules.
  preview(id) {
    this.unlock();
    if (!this.ctx) return false;
    this.stopVoice('preview');
    const buf = this.buffer(id);
    if (!buf) return false;
    const src = this.ctx.createBufferSource(), level = this.ctx.createGain();
    src.buffer = buf;
    level.gain.value = VOICE_LEVEL;
    src.connect(level);
    level.connect(this.effects);
    src.start();
    this.sources.preview = src;
    return true;
  }

  // Switch sound sets (original recordings or authored effects): what is playing stops.
  useSounds(sounds) {
    if (sounds === this.sounds) return;
    this.stopAll();
    this.sounds = sounds;
    this.buffers.clear();
  }

  get trace() { return this.kit.trace; }
}
