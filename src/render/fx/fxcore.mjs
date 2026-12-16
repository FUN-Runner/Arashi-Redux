// SPDX-License-Identifier: GPL-2.0-only
// M6A design lab (issue #22), shared parts of the reactive vector prototypes: the renderer clock,
// the effects' own random generator, field-space projection, and the observer that turns what a
// game step left behind into visual events.
//
// Everything here only READS the game. The observer compares the game's state after a step with what
// it saw after the previous one (new explosions, new debris and new shots are recognised by object
// identity; hero state and phase by value; the step's sound names by reading game.events). It never
// calls a game method that changes anything, never uses the game's random generators, and adds no
// events to the game. tests/m6a.test.mjs runs it on a read-only proxy of the game to prove that.
import { DEPTH, STARTDEPTH } from '../../core/grid.mjs';
import { STEP_MS, HeroPlaying, HeroFlying, HeroDropping, HeroDisintegrating, HeroPostMortem } from '../../core/game.mjs';

// The renderer clock: three effect ticks per game step, i.e. the Macintosh tick rate the original
// ran on (60.15 a second; one game step = 3 ticks). Effects move every tick, so they are smooth
// between the game's 20.05 steps a second, while game objects stay exactly where the step put them.
export const FX_TICKS_PER_STEP = 3;
export const FX_TICK_MS = STEP_MS / FX_TICKS_PER_STEP;

// mulberry32: the effects' own generator. Seeded, so a lab replay is identical every time; never the
// game's VARandomGenerator or FastRandom.
export function fxRandom(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (a, b) => a + (b - a) * next();
  next.state = () => s;
  return next;
}

export const fxClamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const fxLerp = (a, b, t) => a + (b - a) * t;

// 16-bit palette entry to 0..255 channels.
export function fxRgb(c) { return c ? [c[0] >> 8, c[1] >> 8, c[2] >> 8] : [0, 0, 0]; }
// sRGB relative luminance of 0..255 channels.
export function fxLuminance(rgb) {
  const f = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
// Towards white ("neutral-hot" core), t 0..1.
export function fxHot(rgb, t) { return [rgb[0] + (255 - rgb[0]) * t, rgb[1] + (255 - rgb[1]) * t, rgb[2] + (255 - rgb[2]) * t]; }
export function fxCss(rgb, a = 1) { return `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${a.toFixed(3)})`; }

// ---- field space ------------------------------------------------------------------------------
// The field's outline (grid.outline) is the near rim in screen pixels; a point (X, Y) of that plane
// seen at depth d is drawn where the game's own depth tables put it (createGrid, MakeSpots), but
// without their integer truncation, so effects can sit between depths and lanes.
export function fxProject(g, X, Y, d) {
  const o = g.outline, k = STARTDEPTH / (STARTDEPTH + d);
  return [(X - o.xoff) * k + g.xcen + o.xoff, (Y - o.yoff) * k + g.ycen + o.yoff];
}
// From a screen point and its depth back to the outline plane.
export function fxUnproject(g, x, y, d) {
  const o = g.outline, k = (STARTDEPTH + d) / STARTDEPTH;
  return [(x - g.xcen - o.xoff) * k + o.xoff, (y - g.ycen - o.yoff) * k + o.yoff];
}
// Outline-plane point of a lane border position u (0..numsegs; fractions lie on the rim segment).
export function fxRimPoint(g, u) {
  const o = g.outline, n = g.numsegs;
  if (g.wraps) u = ((u % n) + n) % n; else u = fxClamp(u, 0, n);
  const i = Math.min(Math.floor(u), n - 1), t = u - i;
  return [fxLerp(o.x[i], o.x[i + 1], t), fxLerp(o.y[i], o.y[i + 1], t)];
}
// Screen point of lane border position u at depth d.
export function fxFieldPoint(g, u, d) { const p = fxRimPoint(g, u); return fxProject(g, p[0], p[1], d); }
// The vanishing point: where every lane border meets at infinite depth.
export function fxCentre(g) { return [g.xcen + g.outline.xoff, g.ycen + g.outline.yoff]; }

// Where on the field an explosion is: the game puts them on lane centres (grid.xc/yc), so the lane
// and depth can be looked up exactly; anything else gets the nearest lane centre.
const FX_SPOTS = new WeakMap();
export function fxLocate(g, x, y) {
  let map = FX_SPOTS.get(g);
  if (!map) {
    map = new Map();
    for (let d = 0; d <= DEPTH; d++) for (let i = 0; i < g.numsegs; i++) {
      const k = g.xc[i][d] * 8192 + g.yc[i][d];
      if (!map.has(k)) map.set(k, [i, d]);
    }
    FX_SPOTS.set(g, map);
  }
  const hit = map.get(x * 8192 + y);
  if (hit) return { lane: hit[0], d: hit[1] };
  let best = null, bd = Infinity;
  for (let d = 0; d <= DEPTH; d += 2) for (let i = 0; i < g.numsegs; i++) {
    const dx = g.xc[i][d] - x, dy = g.yc[i][d] - y, e = dx * dx + dy * dy;
    if (e < bd) { bd = e; best = { lane: i, d }; }
  }
  return best || { lane: 0, d: 0 };
}

// ---- observation ------------------------------------------------------------------------------
// The hero's screen position (centre of its lane segment at its depth).
export function fxHeroPoint(game) {
  const g = game.grid, H = game.hero, d = H.state === HeroDropping || H.state === HeroPostMortem || H.state === HeroDisintegrating ? H.dropdepth : 0;
  const l = Math.max(0, Math.min(g.numsegs - 1, H.lane));
  return { x: (g.x[l][d] + g.x[l + 1][d]) / 2, y: (g.y[l][d] + g.y[l + 1][d]) / 2, lane: l, d, u: l + 0.5 };
}

// What kind of enemy an explosion most likely belongs to, from its colour and the step's sounds.
// Only used to choose an effect's signature; a wrong guess changes a decoration, nothing else.
function killKind(game, color, sounds) {
  const L = game.level;
  if (sounds.has('Blow')) return 'fuse';
  if (L.spColor && L.spColor.includes(color) && !(L.shColor || []).includes(color)) return 'spike';
  if (color === L.puColor) return 'pulsar';
  if (color === L.flColor) return 'flipper';
  if (L.fuColor && L.fuColor.includes(color)) return 'fuse';
  return 'enemy';
}

export class FxObserver {
  constructor() { this.game = null; }

  // A different game object (a new scene, a restart, a resumed suspended run) starts from scratch:
  // whatever is on screen at that moment is taken as already seen, so nothing stale or replayed
  // appears.
  attach(game) {
    this.game = game;
    this.seen = new WeakSet();
    for (const e of game.explosions || []) this.seen.add(e);
    for (const c of game.cracks || []) this.seen.add(c);
    for (const s of game.shots || []) this.seen.add(s);
    this.frame = game.frameCounter;
    this.phase = game.phase;
    this.heroState = game.hero ? game.hero.state : HeroPlaying;
    this.heroLane = game.hero ? game.hero.lane : 0;
    this.heroRaw = game.hero ? game.hero.rawpos : 0;
  }

  // Call after every game step. Returns this step's visual events (an empty list when the game has
  // not moved on). Never changes the game.
  observe(game) {
    if (game !== this.game) { this.attach(game); return [{ type: 'reset' }]; }
    if (game.frameCounter === this.frame) return [];
    this.frame = game.frameCounter;
    const out = [], g = game.grid, H = game.hero, sounds = new Set(game.events || []);
    const playing = g && game.fieldVisible !== undefined;
    if (playing) {
      for (const s of game.shots) if (!this.seen.has(s)) { this.seen.add(s); out.push({ type: 'fire', lane: s.lane }); }
      for (const e of game.explosions) {
        if (this.seen.has(e)) continue;
        this.seen.add(e);
        const at = fxLocate(g, e.x, e.y);
        out.push({ type: 'kill', x: e.x, y: e.y, lane: at.lane, d: at.d, size: e.size, color: e.color, kind: killKind(game, e.color, sounds) });
      }
      let debris = 0;
      for (const c of game.cracks) if (!this.seen.has(c)) { this.seen.add(c); debris++; }
      if (sounds.has('ZZSuperZap')) out.push({ type: 'zap' });
      const was = this.heroState, now = H.state;
      if (was !== now) {
        if (now === HeroDropping) out.push({ type: 'capture', ...fxHeroPoint(game) });
        else if ((now === HeroPostMortem || now === HeroDisintegrating) && (was === HeroPlaying || was === HeroDropping || was === HeroFlying)) {
          out.push({ type: 'death', cause: sounds.has('PhazerOut') ? 'plasma' : sounds.has('Blow') ? 'fall' : 'zap', debris, ...fxHeroPoint(game) });
        }
      }
      if (now === HeroPlaying && H.lane !== this.heroLane && game.phase === 'play') out.push({ type: 'move', from: this.heroLane, to: H.lane, fromRaw: this.heroRaw, toRaw: H.rawpos });
      if (sounds.has('ZZFreeLife')) out.push({ type: 'freelife' });
      this.heroState = now;
      this.heroLane = H.lane;
      this.heroRaw = H.rawpos;
    }
    if (game.phase !== this.phase) {
      const from = this.phase, to = game.phase;
      if (to === 'fly' || to === 'spikemsg') out.push({ type: 'launch' });
      else if (from === 'fly' && to === 'intro') out.push({ type: 'warp' });
      else if (from === 'intro' && to === 'play') out.push({ type: 'arrive' });
      else if (to === 'flyout' || to === 'over') out.push({ type: 'end' });
      this.phase = to;
    }
    return out;
  }
}

export const FX_HERO_STATES = { HeroPlaying, HeroFlying, HeroDropping, HeroDisintegrating, HeroPostMortem };
