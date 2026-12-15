import { readFileSync } from 'node:fs';
import { Game, emptyInput } from '../src/core/game.mjs';

export const data = JSON.parse(readFileSync(new URL('../src/data/arashi-data.json', import.meta.url), 'utf8'));
export const ACTIVE = 2, INACTIVE = 1;

export function input(fields = {}) { return { ...emptyInput(), ...fields }; }

// A game stepped through the level intro until play begins.
export function playing(opts = {}) {
  const game = new Game(data, { seed: 1, ...opts });
  let guard = 0;
  while (game.phase !== 'play') { game.step(); if (++guard > 200) throw Error('intro did not end'); }
  return game;
}

// A game in play with no enemies owed, for testing the player alone.
export function quiet(opts = {}) {
  const game = playing(opts);
  game.level.flCount = 0;
  game.level.totalCount = 99;       // never equals edgeCount, so the level does not end
  return game;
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
