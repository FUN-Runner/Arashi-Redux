// SPDX-License-Identifier: GPL-2.0-only
// M6A design lab (issue #22): "Reactive Vector Field", three prototype art directions for a future
// Redux. A prototype for owner review only: the game, its settings and its default renderer do not
// use this file (tests/m6a.test.mjs checks that dist/index.html does not contain it).
//
// One engine, three treatments that put the light in different places:
//   A  Vector Current   light runs IN THE LINES: current pulses travel along the field's own lane
//                       borders and rims after real events; disciplined straight sparks; black space.
//   B  Deep Field       light lives IN SPACE: a dark echo lattice of the field's own cross-sections
//                       recedes into depth and lights up locally; debris is simulated in field space,
//                       so it recedes or flies at the viewer with the field's perspective;
//                       implosion and expansion fronts follow the field's shape.
//   C  Pulse / Impact   light lives IN EVENTS: a near-black, restrained field between peaks;
//                       directional micro-fragments whose shape depends on what was hit; segmented
//                       shockfronts for the big moments; the field dims after a loss.
//
// The layer order is the contract, for every treatment:
//   black, (palette entry 9 if lit), underlay, field, field energy, fronts, sparks, ribbons,
//   then the authoritative game drawing on top: spikes and every display-list line with a dark
//   keyline under it and its own palette colour at full strength, shots and explosion pixels,
//   and the score, lives and texts last. No effect is ever drawn over a hazard.
// Every line, spot and pixel the game asked for is drawn, in its own colour, at its own position, at
// the latest step: nothing authoritative is interpolated, moved, bent, blurred or ghosted. Effects
// use their own seeded generator and the renderer clock (3 ticks per step) and are capped.
import { DEPTH, ZOOMDEPTH } from '../../core/grid.mjs';
import { COLOR_BG1, COLOR_BG2 } from '../../core/game.mjs';
import { css, viewport, collectScene, screenPalette } from '../scene.mjs';
import { FlashLimiter } from '../flash.mjs';
import {
  FX_TICKS_PER_STEP, fxRandom, fxClamp, fxLerp, fxRgb, fxLuminance, fxHot, fxCss, fxProject, fxUnproject,
  fxFieldPoint, fxCentre, fxHeroPoint, FxObserver, FX_HERO_STATES,
} from './fxcore.mjs';

export const FX_TREATMENTS = {
  A: { label: 'A · Vector Current', short: 'A', caps: { particles: 240, pulses: 140, fronts: 10, glows: 0, lattice: 0 } },
  B: { label: 'B · Deep Field', short: 'B', caps: { particles: 420, pulses: 24, fronts: 14, glows: 0, lattice: 24 } },
  C: { label: 'C · Pulse / Impact', short: 'C', caps: { particles: 560, pulses: 40, fronts: 12, glows: 8, lattice: 0 } },
  // The recommended combination: C's event choreography and restrained field, plus A's near-rim
  // rail and its hit registration on the rim. Nothing else from A (no border currents) or B.
  CA: { label: 'C+A · recommended', short: 'C+A', caps: { particles: 560, pulses: 40, fronts: 12, glows: 8, lattice: 0 } },
};
// Reduced flashing: the most any effect may add, as a share of full strength.
export const FX_FLASH_CAPS = { off: 1, gentle: 0.7, strict: 0.5 };

const FX_TAU = Math.PI * 2;

export class VectorFieldRenderer {
  constructor({ treatment = 'A', seed = 0x6a22 } = {}) {
    this.seed = seed;
    this.observer = new FxObserver();
    this.flash = new FlashLimiter();
    this.opts = { intensity: 1, reducedMotion: false, flashMode: 'off', lowFx: false };
    this.treatment = FX_TREATMENTS[treatment] ? treatment : 'A';
    this.stats = { particles: 0, pulses: 0, fronts: 0, glows: 0, lattice: 0, peakParticles: 0, events: 0 };
    this.reset();
  }

  configure(o) {
    if (o.treatment && o.treatment !== this.treatment && FX_TREATMENTS[o.treatment]) { this.treatment = o.treatment; this.reset(); }
    for (const k of ['intensity', 'reducedMotion', 'flashMode', 'lowFx']) if (o[k] !== undefined) this.opts[k] = o[k];
    if (!FX_FLASH_CAPS[this.opts.flashMode]) this.opts.flashMode = 'off';
  }

  // Drops every decoration (scene switch, restart, pause and resume in the game, a restored run).
  reset() {
    this.rng = fxRandom(this.seed);
    this.particles = [];
    this.pulses = [];
    this.fronts = [];
    this.glows = [];
    this.lattice = [];
    this.rimE = [];
    this.borderE = [];
    this.trails = [];
    this.E = 0;            // C: activity energy, 0..1
    this.dim = 0;          // A and C: field dimming after a loss, 0..1
    this.boost = 0;        // B: lattice brightness after a big moment
    this.drift = 0;        // B: lattice drift, in rings
    this.surge = 0;        // B: lattice rushing into the depth after a superzap
    this.ticks = 0;
    this.sinceStep = 0;
    this.flySteps = 0;
    this.window = { lo: -15, hi: DEPTH * 3 };
    this.game = null;
    this.stats && (this.stats.peakParticles = 0);
  }

  // How the treatment behaves (C+A behaves as C), and whether it has A's rim rail.
  get style() { return this.treatment === 'CA' ? 'C' : this.treatment; }
  get rail() { return this.treatment === 'A' || this.treatment === 'CA'; }

  get caps() {
    const c = FX_TREATMENTS[this.treatment].caps, k = this.opts.lowFx ? 0.5 : 1;
    return { particles: Math.round(c.particles * k), pulses: Math.round(c.pulses * k), fronts: c.fronts, glows: this.opts.lowFx ? 0 : c.glows, lattice: c.lattice };
  }

  // ---- after every game step ------------------------------------------------------------------
  step(game) {
    // Reduced flashing moves the field and background colours once per game step, as in the game.
    if (this.opts.flashMode !== 'off') { this.flash.setMode(this.opts.flashMode); this.flash.apply(screenPalette(game), game, true); this.flashStep = game.frameCounter; }
    const events = this.observer.observe(game);
    if (events.length && events[0].type === 'reset') { this.reset(); this.game = game; this.observer.attach(game); return events; }
    this.game = game;
    this.sinceStep = 0;
    const g = game.grid;
    if (!g) return events;
    if (this.rimE.length !== g.numsegs) { this.rimE = new Array(g.numsegs).fill(0); this.borderE = new Array(g.numsegs + 1).fill(0); }
    this.stats.events += events.length;
    for (const ev of events) {
      this.spawn(ev, game);
      // C+A: every shot and every hit also registers on the player's rim (A's rail).
      if (this.treatment === 'CA' && ev.type === 'fire') this.rimE[ev.lane] = Math.min(1, this.rimE[ev.lane] + 0.35);
      if (this.treatment === 'CA' && ev.type === 'kill') this.rimE[ev.lane] = Math.min(1, this.rimE[ev.lane] + 0.7);
    }
    this.continuous(game);
    return events;
  }

  // ---- one renderer tick (3 per step) ---------------------------------------------------------
  tick() {
    this.ticks++;
    this.sinceStep++;
    const rm = this.opts.reducedMotion;
    let w = 0;
    for (const p of this.particles) {
      if (--p.life <= 0) continue;
      if (p.field) { p.X += p.vx; p.Y += p.vy; p.Z += p.vz; p.vz *= p.drag; if (p.Z < -14 || p.Z > DEPTH * 2) continue; } else { p.x += p.vx; p.y += p.vy; }
      p.vx *= p.drag; p.vy *= p.drag;
      if (p.vr) p.rot += p.vr;
      this.particles[w++] = p;
    }
    this.particles.length = w;
    // Delayed items wait in place, then move.
    const live = (list) => {
      let n = 0;
      for (const o of list) {
        if (--o.life <= 0) continue;
        if (!o.delay || o.max - o.life > o.delay) { if (o.v) o.a += o.v; if (o.vd) o.d += o.vd; if (o.vr) o.r += o.vr; }
        list[n++] = o;
      }
      list.length = n;
    };
    live(this.pulses); live(this.fronts); live(this.glows); live(this.lattice); live(this.trails);
    const decay = rm ? 0.8 : 0.86;
    for (let i = 0; i < this.rimE.length; i++) this.rimE[i] *= decay;
    for (let i = 0; i < this.borderE.length; i++) this.borderE[i] *= decay;
    this.E *= 0.955;
    this.dim *= 0.965;
    this.boost *= 0.94;
    this.surge *= 0.9;
    // B's lattice drifts slowly into the depth; during the fly-through it streams towards the viewer.
    if (!rm) this.drift += this.game && this.game.phase === 'fly' ? -0.07 : 0.0035 + 0.12 * this.surge;
    this.stats.particles = this.particles.length;
    this.stats.pulses = this.pulses.length;
    this.stats.fronts = this.fronts.length;
    this.stats.glows = this.glows.length;
    this.stats.lattice = this.lattice.length;
    if (this.particles.length > this.stats.peakParticles) this.stats.peakParticles = this.particles.length;
  }

  // ---- spawning ---------------------------------------------------------------------------------
  get countScale() { const o = this.opts; return (o.reducedMotion ? 0.35 : 1) * (o.lowFx ? 0.5 : 1) * fxClamp(o.intensity, 0.25, 1.5); }
  get speedScale() { return this.opts.reducedMotion ? 0.25 : 1; }
  n(base) { return Math.max(0, Math.round(base * this.countScale)); }

  addParticle(p) {
    const cap = this.caps.particles;
    if (cap <= 0) return;
    if (this.particles.length >= cap) this.particles.splice(0, this.particles.length - cap + 1);   // oldest go first
    this.particles.push(p);
  }
  addTo(list, cap, o) { if (cap <= 0) return; if (list.length >= cap) list.shift(); list.push(o); }
  pulse(o) { if (this.opts.reducedMotion) { o.v = 0; o.life = Math.min(o.life, 8); o.max = o.life; } this.addTo(this.pulses, this.caps.pulses, o); }
  front(o) { if (this.opts.reducedMotion) { o.vd = 0; o.vr = 0; o.life = Math.min(o.life, 9); o.max = o.life; } this.addTo(this.fronts, this.caps.fronts, o); }
  glow(o) { if (this.opts.flashMode === 'strict') return; this.addTo(this.glows, this.caps.glows, o); }
  latt(o) { this.addTo(this.lattice, this.caps.lattice, o); }

  colorOf(game, index) { return fxRgb((game.colors || screenPalette(game))[index]); }

  // Screen-space sparks: a burst around (x, y) in direction dir (radians; null = all round) with a
  // spread (radians). kind: streak (a fine line along the motion), shard (a small rotating chevron),
  // zig (a three-stroke zigzag), ember (a slow dot that lingers).
  burst(x, y, count, o) {
    const r = this.rng, sp = this.speedScale;
    for (let i = 0; i < count; i++) {
      const a = o.dir == null ? r() * FX_TAU : o.dir + (r() - 0.5) * (o.spread ?? 1);
      const s = r.range(o.speed[0], o.speed[1]) * sp, life = Math.round(r.range(o.life[0], o.life[1]) * (this.opts.reducedMotion ? 0.7 : 1));
      this.addParticle({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, rgb: o.rgb, hot: o.hot ?? 0.7, w: o.w ?? 1, len: o.len ?? 1.6, drag: o.drag ?? 0.86, kind: o.kind || 'streak', rot: r() * FX_TAU, vr: o.kind === 'shard' || o.kind === 'zig' ? r.range(-0.4, 0.4) : 0, size: o.size ?? 3 });
    }
  }

  // Field-space sparks (B): positions on the outline plane at depth Z, moving in X, Y and depth.
  burst3(g, x, y, d, count, o) {
    const r = this.rng, sp = this.speedScale, [X, Y] = fxUnproject(g, x, y, d);
    for (let i = 0; i < count; i++) {
      // Sideways speed in outline units, scaled with depth so debris reads the same far or near.
      const a = r() * FX_TAU, s = r.range(o.speed[0], o.speed[1]) * sp * (20 + Math.max(0, d)) / 20 * 0.5, life = Math.round(r.range(o.life[0], o.life[1]));
      this.addParticle({ field: true, X, Y, Z: d, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: r.range(o.vz[0], o.vz[1]) * sp, life, max: life, rgb: o.rgb, hot: o.hot ?? 0.7, w: o.w ?? 1, len: o.len ?? 1.5, drag: o.drag ?? 0.9, kind: 'streak', rot: 0, vr: 0 });
    }
  }

  laneDir(g, lane) {
    const x0 = g.xc[lane][0], y0 = g.yc[lane][0], x1 = g.xc[lane][DEPTH], y1 = g.yc[lane][DEPTH];
    return Math.atan2(y1 - y0, x1 - x0);
  }

  spawn(ev, game) {
    const g = game.grid, T = this.style, r = this.rng, n = g.numsegs;
    const shot = this.colorOf(game, game.level.shColor[0]), field = this.colorOf(game, COLOR_BG2);
    switch (ev.type) {
      case 'fire': {
        if (T === 'A') {
          this.rimE[ev.lane] = Math.min(1, this.rimE[ev.lane] + 0.35);
          for (const b of [ev.lane, ev.lane + 1]) this.pulse({ kind: 'border', i: b, a: 2, v: 5, len: 12, lo: 0, hi: 40, life: 8, max: 8, rgb: fxHot(shot, 0.35), w: 1.1 });
        } else if (T === 'B') {
          this.latt({ u: ev.lane + 0.5, d: 6, amp: 0.35, life: 8, max: 8, vd: 2 });
        } else {
          const x = g.xc[ev.lane][0], y = g.yc[ev.lane][0];
          this.burst(x, y, this.n(2), { dir: this.laneDir(g, ev.lane), spread: 0.5, speed: [3, 5], life: [3, 5], rgb: shot, hot: 0.8, len: 1.2 });
          this.E = Math.min(1, this.E + 0.025);
        }
        break;
      }
      case 'kill': {
        const rgb = this.colorOf(game, ev.color), big = 0.6 + 0.2 * ev.size, u = ev.lane + 0.5;
        if (T === 'A') {
          // A segmented current front along the cross-section where it died, both ways, and current
          // down the lane's borders into the depth (away from the player: never an incoming bolt).
          // The hit registers on the player's rim, runs down the lane's borders to where the enemy
          // died (away from the player), then spreads as a segmented front along that cross-section.
          const span = ev.kind === 'fuse' ? 0.55 : 0.42, reach = 3;
          this.rimE[ev.lane] = Math.min(1, this.rimE[ev.lane] + 0.7);
          for (const b of [ev.lane, ev.lane + 1]) {
            this.pulse({ kind: 'border', i: b, a: 0, v: Math.max(4, ev.d / reach), len: Math.max(8, ev.d * 0.6), lo: 0, hi: ev.d, life: reach + 3, max: reach + 3, rgb: fxHot(field, 0.45), w: 1.1 });
            this.pulse({ kind: 'border', i: b, a: ev.d, v: 4, len: 12, lo: ev.d, hi: DEPTH, life: 14, max: 14, rgb: field, w: 0.9, delay: reach });
          }
          for (const dir of [-1, 1]) this.pulse({ kind: 'ring', d: ev.d, a: u, v: dir * span, len: 1.1, lo: u - 3.5, hi: u + 3.5, life: 12, max: 12, rgb: fxHot(rgb, 0.3), w: 1.5, delay: reach - 1 });
          this.borderE[ev.lane] = Math.min(1, this.borderE[ev.lane] + 0.45);
          this.borderE[ev.lane + 1] = Math.min(1, this.borderE[ev.lane + 1] + 0.45);
          this.burst(ev.x, ev.y, this.n(8 * big), { speed: [2, 4.8], life: [6, 11], rgb, hot: 0.8, len: 2.2, drag: 0.84, w: 1 });
        } else if (T === 'B') {
          // Implosion: a piece of the cross-section falls into the depth; field-space debris.
          this.front({ kind: 'ring', d: ev.d, vd: 2.6, u0: u - 1.6, u1: u + 1.6, life: 14, max: 14, rgb: fxHot(rgb, 0.3), w: 1.4, gap: 0.12 });
          this.burst3(g, ev.x, ev.y, ev.d, this.n(ev.kind === 'fuse' ? 16 : 12), { speed: [1.2, 3.2], vz: [-3.6, 1.2], life: [12, 20], rgb, hot: 0.75, len: 2.4, drag: 0.9 });
          this.latt({ u, d: ev.d, amp: 1, life: 22, max: 22, vd: 0.6 });
        } else {
          this.impact(game, ev, rgb, big);
        }
        break;
      }
      case 'zap': {
        if (T === 'A') {
          for (let b = 0; b <= n; b++) this.pulse({ kind: 'border', i: b, a: 0, v: 8, len: 26, lo: 0, hi: DEPTH, life: 17, max: 17, rgb: fxHot(field, 0.35), w: 1.1 });
          for (let i = 0; i < n; i++) this.rimE[i] = 1;
          for (let b = 0; b <= n; b++) this.borderE[b] = Math.max(this.borderE[b], 0.6);
        } else if (T === 'B') {
          // The space itself surges: the whole echo lattice lights and rushes into the depth, and one
          // soft cross-section rises out of the far end to the rim.
          this.front({ kind: 'ring', d: DEPTH, vd: -8, u0: null, u1: null, life: 16, max: 16, rgb: fxHot(field, 0.3), w: 1.2, gap: 0.06, alpha: 0.6, floor: 0 });
          this.boost = 1;
          this.surge = 1;
        } else {
          this.front({ kind: 'ring', d: 70, vd: -5.4, u0: null, u1: null, life: 15, max: 15, rgb: fxHot(field, 0.7), w: 2.4, gap: 0.22, floor: -8 });
          if (this.opts.flashMode !== 'strict') this.front({ kind: 'ring', d: 90, vd: -6.4, u0: null, u1: null, life: 18, max: 18, rgb: field, w: 1.2, gap: 0.35, floor: -8, delay: 4 });
          this.E = 1;
        }
        break;
      }
      case 'capture': {
        if (T === 'A') { this.borderE[ev.lane] = 1; this.borderE[ev.lane + 1] = 1; }
        else if (T === 'B') this.latt({ u: ev.u, d: 0, amp: 1.2, life: 12, max: 12, vd: 0 });
        else this.burst(ev.x, ev.y, this.n(10), { speed: [2, 5], life: [5, 9], rgb: shot, hot: 0.9, len: 1.6 });
        break;
      }
      case 'death': this.death(game, ev, shot, field); break;
      case 'warp': {
        // A new field is coming: nothing tied to the old one may stay on screen.
        this.particles.length = this.pulses.length = this.fronts.length = this.glows.length = this.lattice.length = this.trails.length = 0;
        this.rimE.fill(0); this.borderE.fill(0); this.dim = 0;
        break;
      }
      case 'launch': {
        if (T === 'A') for (let b = 0; b <= n; b++) this.pulse({ kind: 'border', i: b, a: 0, v: 6, len: 26, lo: 0, hi: DEPTH, life: 20, max: 20, rgb: fxHot(field, 0.4), w: 1.2 });
        else if (T === 'B') this.boost = Math.max(this.boost, 0.6);
        else this.E = Math.max(this.E, 0.7);
        break;
      }
      case 'arrive': {
        if (T === 'A') {
          for (const dir of [-1, 1]) this.pulse({ kind: 'ring', d: 0, a: 0, v: dir * 0.9, len: 3, lo: -n, hi: n, life: Math.ceil(n / 1.8) + 6, max: Math.ceil(n / 1.8) + 6, rgb: fxHot(field, 0.5), w: 1.6 });
        } else if (T === 'B') {
          this.front({ kind: 'ring', d: DEPTH, vd: -8, u0: null, u1: null, life: 15, max: 15, rgb: fxHot(field, 0.35), w: 1.3, gap: 0.1, alpha: 0.7, floor: 0 });
          this.boost = Math.max(this.boost, 0.5);
        } else {
          this.front({ kind: 'ring', d: 60, vd: -5, u0: null, u1: null, life: 12, max: 12, rgb: fxHot(field, 0.45), w: 1.6, gap: 0.25, floor: 0 });
        }
        break;
      }
      case 'move': {
        if (T === 'A' && !this.opts.reducedMotion) {
          let du = ev.toRaw / 8 - ev.fromRaw / 8;
          if (g.wraps) { if (du > n / 2) du -= n; if (du < -n / 2) du += n; }
          if (Math.abs(du) <= 4) this.trails.push({ a0: ev.fromRaw / 8, a1: ev.fromRaw / 8 + du, life: 6, max: 6, rgb: shot });
          if (this.trails.length > 6) this.trails.shift();
        }
        break;
      }
      default: break;
    }
  }

  // C: event-specific impact choreography.
  impact(game, ev, rgb, big) {
    const g = game.grid, dir = this.laneDir(g, ev.lane), kind = ev.kind;
    this.E = Math.min(1, this.E + 0.14);
    this.glow({ x: ev.x, y: ev.y, r: 7 + 2 * ev.size, life: 4, max: 4, rgb: fxHot(rgb, 0.8), a: 0.6 });
    // The lane's cross-section flashes where it was hit: a short local impulse, then gone.
    this.front({ kind: 'ring', d: ev.d, vd: 0, u0: ev.lane, u1: ev.lane + 1, life: 5, max: 5, rgb: fxHot(rgb, 0.6), w: 2, gap: 0.05 });
    if (kind === 'fuse') {
      const cols = (game.level.fuColor || [ev.color]).map((c) => this.colorOf(game, c));
      for (let i = 0; i < cols.length; i++) this.burst(ev.x, ev.y, this.n(4 * big), { speed: [3, 6.5], life: [6, 12], rgb: cols[i], hot: 0.5, len: 1.8, drag: 0.85 });
    } else if (kind === 'pulsar') {
      this.burst(ev.x, ev.y, this.n(7 * big), { dir, spread: 1.6, speed: [2, 4.5], life: [7, 12], rgb, kind: 'zig', size: 3.2 * big, drag: 0.85 });
      this.burst(ev.x, ev.y, this.n(6 * big), { speed: [3, 6], life: [4, 7], rgb, hot: 0.85, len: 1.4 });
    } else if (kind === 'spike') {
      for (const s of [dir, dir + Math.PI]) this.burst(ev.x, ev.y, this.n(4), { dir: s, spread: 0.25, speed: [2.5, 5], life: [4, 8], rgb, hot: 0.8, len: 2 });
    } else {
      // Flippers and the rest: chevron shards thrown on along the shot's direction, plus fine streaks.
      this.burst(ev.x, ev.y, this.n(6 * big), { dir, spread: 1.3, speed: [2, 4.8], life: [7, 13], rgb, kind: 'shard', size: 3.4 * big, drag: 0.86, hot: 0.6 });
      this.burst(ev.x, ev.y, this.n(7 * big), { dir, spread: 2.2, speed: [3.5, 7], life: [3, 7], rgb, hot: 0.9, len: 1.6, drag: 0.82 });
    }
    // Second stage: a few slow embers that linger and fade.
    this.burst(ev.x, ev.y, this.n(3 * big), { speed: [0.3, 1.2], life: [16, 26], rgb, hot: 0.2, kind: 'ember', drag: 0.93 });
  }

  death(game, ev, shot, field) {
    const g = game.grid, T = this.style, n = g.numsegs, strict = this.opts.flashMode === 'strict', calm = this.opts.flashMode !== 'off' || this.opts.reducedMotion;
    if (T === 'A') {
      for (const dir of [-1, 1]) this.pulse({ kind: 'ring', d: ev.d, a: ev.u, v: dir * 0.65, len: 3.2, lo: ev.u - n, hi: ev.u + n, life: Math.ceil(n / 1.3) + 8, max: Math.ceil(n / 1.3) + 8, rgb: fxHot(shot, 0.5), w: 1.8 });
      for (const b of [ev.lane, ev.lane + 1]) this.pulse({ kind: 'border', i: b, a: ev.d, v: 6, len: 30, lo: ev.d, hi: DEPTH, life: 18, max: 18, rgb: fxHot(shot, 0.4), w: 1.6 });
      this.burst(ev.x, ev.y, this.n(22), { speed: [2.5, 7], life: [8, 16], rgb: shot, hot: 0.85, len: 2.2, drag: 0.86, w: 1.1 });
      if (!calm) this.dim = 0.55;
    } else if (T === 'B') {
      // The field inhales (four rings collapse into the depth), then the ship's debris flies out at
      // the viewer.
      for (let k = 0; k < 4; k++) this.front({ kind: 'ring', d: ev.d - k * 10, vd: 6, u0: null, u1: null, life: 20, max: 20, rgb: fxHot(shot, 0.3), w: 1.5, gap: 0.1, alpha: 0.75 - k * 0.12, floor: 0 });
      this.burst3(g, ev.x, ev.y, ev.d, this.n(36), { speed: [2, 6], vz: [-3.2, -0.4], life: [14, 24], rgb: shot, hot: 0.8, len: 2.4, drag: 0.92 });
      this.latt({ u: ev.u, d: ev.d, amp: 1.6, life: 30, max: 30, vd: 1.2 });
      this.boost = Math.max(this.boost, 0.8);
    } else {
      // Tier 3: a bounded local core, two segmented shockfronts, heavy fragments, then quiet.
      const a = strict ? 0 : this.opts.flashMode === 'gentle' ? 0.22 : 0.5;
      if (a) this.glow({ x: ev.x, y: ev.y, r: 70, life: 10, max: 10, rgb: fxHot(shot, 0.7), a });
      this.front({ kind: 'circle', x: ev.x, y: ev.y, r: 6, vr: 8.5, life: 15, max: 15, rgb: fxHot(shot, 0.6), w: 2.2, gap: 0.3 });
      if (!strict) this.front({ kind: 'circle', x: ev.x, y: ev.y, r: 2, vr: 5, life: 14, max: 14, rgb: shot, w: 1.2, gap: 0.45, delay: 3 });
      const dir = this.laneDir(g, ev.lane);
      this.burst(ev.x, ev.y, this.n(12), { dir: dir + Math.PI, spread: 3.4, speed: [2, 5.5], life: [10, 18], rgb: shot, kind: 'shard', size: 5, drag: 0.88, hot: 0.7 });
      this.burst(ev.x, ev.y, this.n(30), { speed: [3, 9], life: [5, 11], rgb: shot, hot: 0.9, len: 1.8, drag: 0.84 });
      this.burst(ev.x, ev.y, this.n(8), { speed: [0.4, 1.6], life: [20, 34], rgb: shot, hot: 0.3, kind: 'ember', drag: 0.94 });
      this.E = 1;
      if (!calm) this.dim = 1;
    }
  }

  // State that lasts while something goes on (not a single event): the fly-through and a ship
  // being dragged down its lane.
  continuous(game) {
    const g = game.grid, T = this.style, H = game.hero, n = g.numsegs;
    if (game.phase === 'fly' && !this.opts.reducedMotion) {
      // The fly-through, in the tube the game is drawing (its far end is DEPTH - flydepth).
      this.flySteps = (this.flySteps || 0) + 1;
      const field = this.colorOf(game, COLOR_BG2), far = DEPTH - H.flydepth;
      if (T === 'A' && this.flySteps % 2 === 0) {
        // Current streams along every other border towards the viewer: the ship's speed.
        for (let b = (this.flySteps >> 1) & 1; b <= n; b += 2) this.pulse({ kind: 'border', i: b, a: far, v: -9, len: 22, lo: ZOOMDEPTH, hi: DEPTH, life: 14, max: 14, rgb: fxHot(field, 0.35), w: 1.1 });
      } else if (T === 'B') {
        this.boost = Math.max(this.boost, 0.85);   // the lattice streams past, clearly lit
      } else if (T === 'C' && this.flySteps % 7 === 1) {
        // Sparse bright gates: a segmented cross-section at the far end rushes past.
        this.front({ kind: 'ring', d: far, vd: -6, u0: null, u1: null, life: 16, max: 16, rgb: fxHot(field, 0.6), w: 2.2, gap: 0.3, floor: -12 });
        this.E = Math.max(this.E, 0.6);
      }
    } else this.flySteps = 0;
    if (H.state === FX_HERO_STATES.HeroDropping) {
      const p = fxHeroPoint(game), shot = this.colorOf(game, game.level.shColor[0]);
      if (T === 'A') { this.borderE[p.lane] = 1; this.borderE[p.lane + 1] = 1; }
      else if (T === 'B') this.latt({ u: p.u, d: p.d, amp: 0.8, life: 8, max: 8, vd: 0 });
      else this.burst(p.x, p.y, this.n(3), { dir: this.laneDir(g, p.lane) + Math.PI, spread: 1, speed: [1.5, 3.5], life: [4, 8], rgb: shot, hot: 0.8, len: 1.6 });
    }
  }

  // ---- drawing ----------------------------------------------------------------------------------
  // opts: { sub: 0..1 of the current tick (for smooth effects between ticks) }
  render(ctx, game, { sub = 0 } = {}) {
    const o = this.opts, canvas = ctx.canvas, T = this.style;
    // Reduced flashing: the same limiter as the game's display, on the field and background only.
    let palette = screenPalette(game);
    if (o.flashMode !== 'off') { this.flash.setMode(o.flashMode); palette = this.flash.apply(palette, game, this.flashStep !== game.frameCounter); this.flashStep = game.frameCounter; }
    const s = collectScene(game), v = viewport(canvas.width, canvas.height, s.frame), colors = palette.map(css), rgbs = palette.map(fxRgb);
    // fxA: the strength of every decoration. Intensity above 100 % adds more sparks, never more
    // brightness; reduced flashing is a ceiling that intensity cannot lift.
    const px = 1 / v.scale, fxA = Math.min(FX_FLASH_CAPS[o.flashMode], fxClamp(o.intensity, 0, 1.5));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (palette[9] && (palette[9][0] || palette[9][1] || palette[9][2])) { ctx.fillStyle = colors[9]; ctx.fillRect(v.ox, v.oy, v.w * v.scale, v.h * v.scale); }
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.ox, v.oy, v.w * v.scale, v.h * v.scale);
    ctx.clip();
    ctx.setTransform(v.scale, 0, 0, v.scale, v.ox + 0.5 * v.scale, v.oy + 0.5 * v.scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const g = game.grid, parts = this.split(game, s);
    // The depths on screen: during the fly-through only the tube the game draws (flyGrid).
    const flying = game.phase === 'fly' && game.hero;
    const far = flying ? DEPTH - game.hero.flydepth : DEPTH;
    this.window = flying ? { lo: Math.max(ZOOMDEPTH, Math.trunc((far - DEPTH) / 3), -15), hi: far } : { lo: -15, hi: DEPTH * 3 };
    const fieldRgb = rgbs[COLOR_BG2];
    // How far the field is held back: bright field colours more, dark ones (deep blue) hardly at all,
    // so lanes always stay readable.
    const restraint = (base) => { const l = fxClamp(fxLuminance(fieldRgb) / 0.35, 0, 1); return base + (1 - base) * (1 - l) * 0.85; };

    if (g && T === 'B' && (game.fieldVisible || flying)) this.drawLattice(ctx, g, fieldRgb, px, fxA);
    if (g && game.fieldVisible) {
      this.drawField(ctx, g, parts, fieldRgb, restraint, px, fxA);
    } else if (parts.field.length) this.strokeList(ctx, parts.field, colors[COLOR_BG2], 1, px);
    if (g) {
      ctx.globalCompositeOperation = 'lighter';
      this.drawPulses(ctx, g, px, fxA, sub);
      this.drawFronts(ctx, g, px, fxA, sub);
      this.drawGlows(ctx, fxA, sub);
      this.drawParticles(ctx, g, px, fxA, sub);
      this.drawRibbons(ctx, game, rgbs, px, fxA);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    // ---- the authoritative drawing, on top, crisp ----
    const lw = 1.15, key = lw + 2.6 * px, heroColor = game.level ? game.level.shColor[0] : -1;
    this.keyed(ctx, parts.spikes, colors[COLOR_BG1], lw, key);
    for (const [color, l] of s.lines) {
      if (color === COLOR_BG2) { this.strokeList(ctx, l, colors[color], 1, px); continue; }   // the field flying in or out
      if (flying && color === game.flyField) {
        // The field during the fly-through: the treatment's field style, not a hazard's keyline.
        ctx.globalAlpha = T === 'C' ? restraint(0.5 + 0.3 * this.E) : restraint(0.62);
        this.strokeList(ctx, l, colors[color], 1, px);
        ctx.globalAlpha = 1;
        continue;
      }
      if (color === heroColor && fxA > 0) {
        // The player's ship and lane: the one energetic object with a tight emissive halo.
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (T === 'B' ? 0.18 : 0.26) * fxA;
        this.strokeList(ctx, l, colors[color], lw + 3.2, px);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      this.keyed(ctx, l, colors[color], lw, key);
    }
    if (s.extra.size) for (const [color, l] of s.extra) this.keyed(ctx, l, colors[color], lw, key);
    // Shots (spots): a tight emissive halo under each, the original plus on top, a hot centre.
    const shotColors = new Set(game.level ? game.level.shColor : []);
    if (s.spots.length && fxA > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < s.spots.length; i += 3) {
        if (!shotColors.has(s.spots[i + 2])) continue;
        ctx.globalAlpha = 0.28 * fxA;
        ctx.fillStyle = colors[s.spots[i + 2]];
        ctx.beginPath(); ctx.arc(s.spots[i], s.spots[i + 1], 3.2, 0, FX_TAU); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < s.spots.length; i += 3) {
      const x = s.spots[i], y = s.spots[i + 1], k = s.spots[i + 2];
      ctx.fillStyle = '#000';
      ctx.fillRect(x - 2.2, y - 1.2, 4.4, 2.4); ctx.fillRect(x - 1.2, y - 2.2, 2.4, 4.4);
      ctx.fillStyle = colors[k];
      ctx.fillRect(x - 1.5, y - 0.5, 3, 1); ctx.fillRect(x - 0.5, y - 1.5, 1, 3);
      if (shotColors.has(k)) { ctx.fillStyle = fxCss(fxHot(rgbs[k], 0.75)); ctx.fillRect(x - 0.5, y - 0.5, 1, 1); }
    }
    for (let i = 0; i < s.pixels.length; i += 3) { ctx.fillStyle = colors[s.pixels[i + 2]]; ctx.fillRect(s.pixels[i] - 0.6, s.pixels[i + 1] - 0.6, 1.2, 1.2); }
    for (const [color, l] of parts.hud) this.strokeList(ctx, l, colors[color], 1, px, 'square');
    ctx.restore();
  }

  // The static layer split into field lines (with their kind), spikes and everything else (score,
  // lives, level number, texts), from the same lists collectScene gives every renderer.
  split(game, s) {
    // staticScene lists the field (palette entry 8) first, then the spikes (entry 7, one line per lane
    // whose spike is up), then the spare ships; collectScene keeps that order within each colour.
    const g = game.grid, out = { field: [], spikes: [], hud: new Map() }, st = s.staticLines;
    let fieldCount = 0, spikeCount = 0;
    if (g && game.fieldVisible) {
      const raw = game.staticScene().lines;
      for (let i = 4; i < raw.length; i += 5) if (raw[i] === COLOR_BG2) fieldCount++;
      for (let i = 0; i < g.numsegs; i++) if (game.spikers && game.spikers[i].top < DEPTH) spikeCount++;
    }
    for (const [color, l] of st) {
      let from = 0;
      if (color === COLOR_BG2 && fieldCount) { out.field = l.slice(0, fieldCount * 4); from = fieldCount * 4; }
      if (color === COLOR_BG1 && spikeCount) { out.spikes = l.slice(0, spikeCount * 4); from = spikeCount * 4; }
      if (from < l.length) out.hud.set(color, from ? l.slice(from) : l);
    }
    return out;
  }

  strokeList(ctx, l, style, width, px, cap = 'round') {
    if (!l.length) return;
    ctx.lineCap = cap;
    ctx.strokeStyle = style;
    ctx.lineWidth = Math.max(px, width);
    ctx.beginPath();
    for (let i = 0; i < l.length; i += 4) { ctx.moveTo(l[i], l[i + 1]); ctx.lineTo(l[i + 2], l[i + 3]); }
    ctx.stroke();
    ctx.lineCap = 'round';
  }

  // A hazard or game object: a dark keyline, then the line itself in its own colour, full strength.
  keyed(ctx, l, style, width, key) {
    if (!l.length) return;
    ctx.globalAlpha = 0.9;
    this.strokeList(ctx, l, '#000', key, 0);
    ctx.globalAlpha = 1;
    this.strokeList(ctx, l, style, width, 0);
  }

  // The field: the same lines as the original, held back to a share of their colour, each treatment
  // its own way; then the field energy of A (rim and borders lit by events).
  drawField(ctx, g, parts, rgb, restraint, px, fxA) {
    const T = this.style, f = parts.field, n = g.numsegs, borders = n + (g.wraps ? 0 : 1);
    const missing = f.length / 4 < borders + 2 * n ? borders + 2 * n - f.length / 4 : 0;
    const nearEnd = borders + n - missing;
    const dimK = 1 - (this.opts.flashMode === 'off' ? 0.55 : 0.2) * this.dim;
    let base, near, far;
    if (T === 'A') { base = restraint(0.5); near = 1; far = restraint(0.62); }
    else if (T === 'B') { base = restraint(0.55); near = 1; far = restraint(0.4); }
    else {
      const e = this.opts.flashMode === 'strict' || this.opts.reducedMotion ? 0.35 * this.E : this.E;
      base = restraint(0.45 + 0.3 * e); near = restraint(0.72 + 0.28 * e); far = restraint(0.4 + 0.25 * e);
    }
    base *= dimK; near *= Math.max(0.55, dimK); far *= dimK;
    const line = (i, a, w) => { ctx.globalAlpha = a; ctx.beginPath(); ctx.moveTo(f[i], f[i + 1]); ctx.lineTo(f[i + 2], f[i + 3]); ctx.lineWidth = w; ctx.stroke(); };
    ctx.strokeStyle = fxCss(rgb);
    for (let k = 0; k < f.length / 4; k++) {
      const i = k * 4;
      if (k < borders) {
        if (T === 'B') {
          // Atmospheric depth: each border fades from full at the rim to dim at the far end, along
          // its own exact line.
          const x0 = f[i], y0 = f[i + 1], x1 = f[i + 2], y1 = f[i + 3], marks = [0, 6, 16, 34, 64, DEPTH];
          const kk = (d) => 20 / (20 + d), t = (d) => (1 - kk(d)) / (1 - kk(DEPTH));
          for (let m = 0; m < marks.length - 1; m++) {
            const t0 = t(marks[m]), t1 = t(marks[m + 1]);
            ctx.globalAlpha = fxLerp(near * 0.95, far, (t0 + t1) / 2);
            ctx.lineWidth = Math.max(px, 1);
            ctx.beginPath(); ctx.moveTo(fxLerp(x0, x1, t0), fxLerp(y0, y1, t0)); ctx.lineTo(fxLerp(x0, x1, t1), fxLerp(y0, y1, t1)); ctx.stroke();
          }
        } else line(i, base, Math.max(px, 1));
      } else if (k < nearEnd) line(i, near, Math.max(px, this.rail ? 1.45 : 1.2));
      else line(i, far, Math.max(px, 1));
    }
    ctx.globalAlpha = 1;
    if (this.rail) {
      // The near rim is the player's rail: a faint underglow along it, and a small bright node with a
      // short tick where each border meets it (segmented rim accents).
      const rail = Math.max(0.55, dimK) * fxA;
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = fxCss(rgb);
      ctx.globalAlpha = 0.2 * rail;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const [x, y] = fxFieldPoint(g, i, 0); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = ctx.fillStyle = fxCss(fxHot(rgb, 0.45));
      ctx.lineWidth = Math.max(px, 1.6);
      ctx.globalAlpha = 0.9 * Math.max(0.55, dimK);
      ctx.beginPath();
      for (let b = 0; b <= n; b++) {
        if (g.wraps && b === n) break;
        const [x0, y0] = fxFieldPoint(g, b, 0), [x1, y1] = fxFieldPoint(g, b, 2.6);
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.fillRect(x0 - 1.3, y0 - 1.3, 2.6, 2.6);
      }
      ctx.stroke();
      // Field energy: borders and rim segments lit by recent events, additive, bounded.
      ctx.globalCompositeOperation = 'lighter';
      const hot = fxCss(fxHot(rgb, 0.55));
      for (let b = 0; b < this.borderE.length; b++) {
        const e = this.borderE[b] * fxA;
        if (e < 0.02) continue;
        const [x0, y0] = fxFieldPoint(g, b, 0), [x1, y1] = fxFieldPoint(g, b, DEPTH);
        ctx.strokeStyle = hot; ctx.globalAlpha = 0.5 * e; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      for (let i = 0; i < this.rimE.length; i++) {
        const e = this.rimE[i] * fxA;
        if (e < 0.02) continue;
        const [x0, y0] = fxFieldPoint(g, i + 0.06, 0), [x1, y1] = fxFieldPoint(g, i + 0.94, 0);
        ctx.strokeStyle = hot; ctx.globalAlpha = 0.7 * e; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
  }

  // B: the echo lattice. A few cross-sections of the field's own shape, drawn very dark, drifting
  // slowly into the depth (faster during the fly-through), lit locally where things happen. Three
  // fixed deeper echoes continue the tunnel past the far end. Never brighter than about 16 % of the
  // field colour except where lit by an event.
  drawLattice(ctx, g, rgb, px, fxA) {
    const n = g.numsegs, rings = this.opts.lowFx ? 3 : 6, muted = [rgb[0] * 0.55 + 30, rgb[1] * 0.55 + 30, rgb[2] * 0.55 + 40];
    const W = this.window, lo = Math.max(2, W.lo), hi = Math.min(DEPTH - 2, W.hi);
    const depthOf = (k) => { const t = ((((k + this.drift) % rings) + rings) % rings) / rings; return lo + Math.pow(t, 1.7) * (hi - lo); };
    ctx.lineWidth = Math.max(px, 0.9);
    ctx.strokeStyle = fxCss(muted);
    const segE = (u, d) => {
      let e = 0;
      for (const L of this.lattice) {
        const du = Math.min(Math.abs(u - L.u), g.wraps ? n - Math.abs(u - L.u) : Infinity), dd = (d - L.d) / 22;
        e += L.amp * (L.life / L.max) * Math.exp(-(du * du) / 2.2 - dd * dd);
      }
      return e;
    };
    for (let k = 0; k < rings; k++) {
      const d = depthOf(k), t = (d - lo) / Math.max(1, hi - lo), fade = Math.min(1, t * 6) * Math.min(1, (1 - t) * 5);
      const baseA = (0.13 + 0.2 * this.boost) * fade;
      for (let i = 0; i < n; i++) {
        const e = Math.min(1.2, segE(i + 0.5, d)) * fxA;
        const a = baseA + 0.55 * e * fade;
        if (a < 0.01) continue;
        const [x0, y0] = fxFieldPoint(g, i + 0.04, d), [x1, y1] = fxFieldPoint(g, i + 0.96, d);
        ctx.globalAlpha = Math.min(0.75, a);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
    for (const [d, a] of W.hi > DEPTH ? [[150, 0.085], [200, 0.06], [290, 0.04]] : []) {
      ctx.globalAlpha = a * (1 + this.boost);
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const [x, y] = fxFieldPoint(g, i, d); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // A track segment from a to b (border: depths; ring: lane positions at depth d) as a polyline.
  trackPoints(g, P, a, b) {
    const pts = [];
    if (P.kind === 'border') {
      for (let k = 0; k <= 3; k++) { const d = fxLerp(a, b, k / 3); pts.push(fxFieldPoint(g, P.i, d)); }
    } else {
      const lo = Math.min(a, b), hi = Math.max(a, b);
      pts.push(fxFieldPoint(g, lo, P.d));
      for (let u = Math.floor(lo) + 1; u < hi; u++) pts.push(fxFieldPoint(g, u, P.d));
      pts.push(fxFieldPoint(g, hi, P.d));
    }
    return pts;
  }

  drawPulses(ctx, g, px, fxA, sub) {
    const n = g.numsegs, W = this.window;
    for (const P of this.pulses) {
      if (P.delay && P.max - P.life < P.delay) continue;
      const head = P.a + (P.v || 0) * sub, t = P.life / P.max;
      let a = head - Math.sign(P.v || 1) * P.len, b = head;
      if (P.kind === 'border') {
        a = fxClamp(fxClamp(a, P.lo, P.hi), W.lo, W.hi); b = fxClamp(fxClamp(b, P.lo, P.hi), W.lo, W.hi);
        if (P.i > n || P.i < 0) continue;
      } else if (P.d < W.lo || P.d > W.hi) continue;
      else {
        a = fxClamp(a, P.lo, P.hi); b = fxClamp(b, P.lo, P.hi);
        if (!g.wraps) { a = fxClamp(a, 0, n); b = fxClamp(b, 0, n); }
      }
      if (Math.abs(b - a) < 0.01) continue;
      const pts = this.trackPoints(g, P, a, b), fade = Math.min(1, t * 2.2) * fxA;
      for (const [w, al, hot] of [[P.w * 3.2, 0.16, 0], [P.w, 0.85, 0.4]]) {
        ctx.globalAlpha = al * fade;
        ctx.strokeStyle = fxCss(hot ? fxHot(P.rgb, hot) : P.rgb);
        ctx.lineWidth = Math.max(px, w);
        ctx.beginPath();
        pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
    }
  }

  drawFronts(ctx, g, px, fxA, sub) {
    const n = g.numsegs;
    for (const F of this.fronts) {
      if (F.delay && F.max - F.life < F.delay) continue;
      const t = F.life / F.max, fade = Math.min(1, t * 1.8) * (F.alpha ?? 1) * fxA;
      ctx.strokeStyle = fxCss(F.rgb);
      if (F.kind === 'circle') {
        const r = F.r + (F.vr || 0) * sub, segs = 24, gap = F.gap || 0;
        ctx.lineWidth = Math.max(px, F.w * (0.5 + 0.5 * t));
        ctx.globalAlpha = 0.85 * fade;
        ctx.beginPath();
        for (let k = 0; k < segs; k++) { const a0 = (k / segs) * FX_TAU, a1 = ((k + 1 - gap) / segs) * FX_TAU; ctx.moveTo(F.x + Math.cos(a0) * r, F.y + Math.sin(a0) * r); ctx.arc(F.x, F.y, r, a0, a1); }
        ctx.stroke();
        continue;
      }
      const d = Math.max(F.floor ?? -10, F.d + (F.vd || 0) * sub);
      if (d > DEPTH * 2.6 || d < this.window.lo || d > this.window.hi) continue;
      const u0 = F.u0 == null ? 0 : F.u0, u1 = F.u1 == null ? n : F.u1, gap = F.gap || 0;
      ctx.lineWidth = Math.max(px, F.w);
      ctx.globalAlpha = 0.9 * fade;
      ctx.beginPath();
      for (let u = Math.floor(u0); u < Math.ceil(u1); u++) {
        if (!g.wraps && (u < 0 || u >= n)) continue;
        const a = Math.max(u, u0) + gap / 2, b = Math.min(u + 1, u1) - gap / 2;
        if (b <= a) continue;
        const [x0, y0] = fxFieldPoint(g, a, d), [x1, y1] = fxFieldPoint(g, b, d);
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawGlows(ctx, fxA, sub) {
    for (const G of this.glows) {
      const t = (G.life - sub) / G.max, a = G.a * t * t * fxA;
      if (a <= 0.005) continue;
      const gr = ctx.createRadialGradient(G.x, G.y, 0, G.x, G.y, G.r);
      gr.addColorStop(0, fxCss(G.rgb, 1));
      gr.addColorStop(0.35, fxCss(G.rgb, 0.35));
      gr.addColorStop(1, fxCss(G.rgb, 0));
      ctx.globalAlpha = Math.min(1, a);
      ctx.fillStyle = gr;
      ctx.fillRect(G.x - G.r, G.y - G.r, G.r * 2, G.r * 2);
    }
  }

  drawParticles(ctx, g, px, fxA, sub) {
    for (const p of this.particles) {
      const t = (p.life - sub) / p.max;
      if (t <= 0) continue;
      // Two stages: a hot, bright first third, then the object's own colour fading out.
      const hot = t > 0.66 ? p.hot : p.hot * (t / 0.66) * 0.5;
      const a = (t > 0.66 ? 1 : t / 0.66) * fxA * (p.kind === 'ember' ? 0.6 : 1);
      if (a < 0.01) continue;
      ctx.globalAlpha = Math.min(1, a);
      ctx.strokeStyle = ctx.fillStyle = fxCss(hot > 0.02 ? fxHot(p.rgb, hot) : p.rgb);
      let x, y, x0, y0;
      if (p.field) {
        const Z = p.Z + p.vz * sub;
        if (Z <= -14) continue;
        [x, y] = fxProject(g, p.X + p.vx * sub, p.Y + p.vy * sub, Z);
        [x0, y0] = fxProject(g, p.X - p.vx * p.len, p.Y - p.vy * p.len, Z - p.vz * p.len);
      } else {
        x = p.x + p.vx * sub; y = p.y + p.vy * sub;
        x0 = x - p.vx * p.len; y0 = y - p.vy * p.len;
      }
      if (p.kind === 'ember') { ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4); continue; }
      ctx.lineWidth = Math.max(px, p.w);
      ctx.beginPath();
      if (p.kind === 'shard') {
        const s = p.size * (0.6 + 0.4 * t), c = Math.cos(p.rot), si = Math.sin(p.rot);
        ctx.moveTo(x - c * s, y - si * s); ctx.lineTo(x + si * s * 0.45, y - c * s * 0.45); ctx.lineTo(x + c * s * 0.7, y + si * s * 0.7);
      } else if (p.kind === 'zig') {
        const s = p.size * (0.6 + 0.4 * t), c = Math.cos(p.rot), si = Math.sin(p.rot);
        ctx.moveTo(x - c * s, y - si * s); ctx.lineTo(x - c * s * 0.3 + si * s * 0.4, y - si * s * 0.3 - c * s * 0.4);
        ctx.lineTo(x + c * s * 0.3 - si * s * 0.4, y + si * s * 0.3 + c * s * 0.4); ctx.lineTo(x + c * s, y + si * s);
      } else { ctx.moveTo(x0, y0); ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Ribbons: short energy tails behind the player's own shots (A and C) and the ship's lane change
  // afterimage along the rim (A). Never on enemies or hazards. Off with reduced motion.
  drawRibbons(ctx, game, rgbs, px, fxA) {
    if (this.opts.reducedMotion || this.style === 'B' || !game.shots || game.phase === 'intro') return;
    const g = game.grid, L = game.level, speed = L.shSpeed || 4, rgb = rgbs[L.shColor[0]], tail = this.style === 'C' ? 2.4 : 1.6;
    ctx.lineWidth = Math.max(px, this.style === 'C' ? 1.4 : 1);
    for (const sh of game.shots) {
      if (!sh.level) continue;
      const head = sh.level, from = Math.max(0, head - tail * speed);
      const [x1, y1] = [g.xc[sh.lane][head], g.yc[sh.lane][head]];
      const [x0, y0] = fxFieldPoint(g, sh.lane + 0.5, from);
      const gr = ctx.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, fxCss(rgb, 0));
      gr.addColorStop(1, fxCss(fxHot(rgb, 0.4), 1));
      ctx.strokeStyle = gr;
      ctx.globalAlpha = 0.55 * fxA;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    if (this.treatment === 'A') {
      for (const tr of this.trails) {
        const t = tr.life / tr.max;
        ctx.globalAlpha = 0.5 * t * fxA;
        ctx.strokeStyle = fxCss(fxHot(tr.rgb, 0.3));
        ctx.lineWidth = Math.max(px, 2);
        const pts = this.trackPoints(g, { kind: 'ring', d: 0 }, tr.a0 + 0.5, tr.a1 + 0.5);
        ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}

// Convenience for the lab and tests: the centre of the field (where B's deep echoes converge).
export function fxFieldCentre(game) { return game.grid ? fxCentre(game.grid) : [320, 240]; }
