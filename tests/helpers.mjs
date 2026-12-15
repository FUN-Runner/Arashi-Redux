import { readFileSync } from 'node:fs';
import { Game, emptyInput } from '../src/core/game.mjs';

export const data = JSON.parse(readFileSync(new URL('../src/data/arashi-data.json', import.meta.url), 'utf8'));
export const ACTIVE = 2, INACTIVE = 1;

export function input(fields = {}) { return { ...emptyInput(), ...fields }; }

// A game stepped through the level intro until play begins.
export function playing(opts = {}) {
  const game = new Game(data, { seed: 1, ...opts });
  let guard = 0;
  while (game.phase !== 'play') { game.step(); if (++guard > 400) throw Error('intro did not end'); }
  return game;
}

// Remove every enemy still owed on the level (Flippers and Tankers) and stop new Spikers.
export function clearRoster(game) {
  game.level.flCount = 0;
  game.level.fuCount = 0;
  game.level.puCount = 0;
  for (const t of game.level.tk) t.count = 0;
  game.level.spProb = 0;
  game.level.totalCount = 0;
}

// Put a Fuseball on the field. level is depth << 4; sublane 0..255 across the lane.
export function placeFuseball(game, { lane, depth = 60, sublane = 128, mode = 1, slot = 0, lanespeed = 0, levelspeed = 0 }) {
  const b = game.fuseballs[slot];
  Object.assign(b, { activeflag: 1, mode, lane, sublane, level: depth << 4, warplevel: 0, lanespeed, levelspeed, rotation: 0 });
  game.numBalls = game.fuseballs.filter((x) => x.activeflag).length;
  return b;
}

// Put a Pulsar on the field hanging from a vertex.
export function placePulsar(game, { vertex, depth = 60, direction = game.level.puRot, slot = 0, pulscounter = 0 }) {
  const p = game.pulsars[slot];
  Object.assign(p, { state: ACTIVE, vertex, levelF: depth << 16, mirror: 0, direction, pulscounter });
  p.rotation = direction < 0 ? game.grid.nextSeg[vertex] : game.grid.prevSeg[vertex];
  p.lane = game.grid.laneSel[vertex][p.rotation];
  game.activePulsars = game.pulsars.filter((x) => x.state !== INACTIVE).length;
  return p;
}

// A game in play with no enemies owed, for testing the player alone.
export function quiet(opts = {}) {
  const game = playing(opts);
  clearRoster(game);
  game.level.totalCount = 99;       // never equals edgeCount, so the level does not end
  return game;
}

// Put a Tanker on the field in a lane.
export function placeTanker(game, { lane, depth = 60, type = 0, slot = 0 }) {
  const t = game.tankers[slot];
  Object.assign(t, { state: ACTIVE, tanktype: type, lane, levelF: depth << 16 });
  game.activeTankers = game.tankers.filter((x) => x.state !== INACTIVE).length;
  game.activeTypes[type] = game.tankers.filter((x) => x.state !== INACTIVE && x.tanktype === type).length;
  return t;
}

// Test pilot for whole levels: in play it follows the Flipper or Tanker nearest the rim; in the
// ride (and the spike warning before it) it goes to the lane with the shortest spike. Always fires.
export function pilotInput(game) {
  const inp = input({ button: true }), n = game.grid.numsegs, H = game.hero;
  let target = null;
  if (game.phase === 'play') {
    let best = Infinity;
    for (const f of game.flippers) if (f.state === ACTIVE && f.levelF < best) { best = f.levelF; target = f.lane; }
    for (const t of game.tankers) if (t.state === ACTIVE && t.levelF < best) { best = t.levelF; target = t.lane; }
    for (const p of game.pulsars) if (p.state === ACTIVE && p.levelF < best) { best = p.levelF; target = p.lane; }
    for (const b of game.fuseballs) if (b.activeflag && b.mode > 0 && (b.level << 12) < best && b.sublane > 64 && b.sublane < 192) { best = b.level << 12; target = b.lane; }
  } else if (game.phase === 'fly' || game.phase === 'spikemsg') {
    let best = -1, bestDistance = Infinity;
    for (let i = 0; i < n; i++) {
      let d = Math.abs(i - H.lane);
      if (game.grid.wraps) d = Math.min(d, n - d);
      const top = Math.min(game.spikers[i].top, 121);
      if (top > best || (top === best && d < bestDistance)) { best = top; bestDistance = d; target = i; }
    }
  }
  if (target !== null) {
    let d = target - H.lane;
    if (game.grid.wraps) { if (d > n / 2) d -= n; if (d < -n / 2) d += n; }
    if (d > 0) inp.right = true; else if (d < 0) inp.left = true;
  }
  return inp;
}

// Put a Flipper on the field. depth 0 is the near rim.
export function placeFlipper(game, { vertex, depth = 60, direction = game.level.flRot, slot = 0 }) {
  const f = game.flippers[slot];
  Object.assign(f, { state: ACTIVE, vertex, levelF: depth << 16, mirror: 0, direction });
  f.rotation = direction < 0 ? game.grid.nextSeg[vertex] : game.grid.prevSeg[vertex];
  f.lane = game.grid.laneSel[vertex][f.rotation];
  game.activeFlippers = game.flippers.filter((x) => x.state !== INACTIVE).length;
  return f;
}

// Simple test pilot: go to the lane of the Flipper nearest the rim and hold fire.
export function botInput(game) {
  const inp = input({ button: true });
  if (game.phase !== 'play') return inp;
  let best = null;
  for (const f of game.flippers) if (f.state === ACTIVE && (!best || f.levelF < best.levelF)) best = f;
  if (best) {
    const n = game.grid.numsegs;
    let d = best.lane - game.hero.lane;
    if (game.grid.wraps) { if (d > n / 2) d -= n; if (d < -n / 2) d += n; }
    if (d > 0) inp.right = true; else if (d < 0) inp.left = true;
  }
  return inp;
}

export function runUntil(game, predicate, makeInput = () => input(), limit = 20000) {
  let steps = 0;
  while (!predicate(game)) {
    game.step(makeInput(game));
    if (++steps > limit) throw Error('condition not reached in ' + limit + ' steps');
  }
  return steps;
}
